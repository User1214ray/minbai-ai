const outputRate = 16000;
export const maxRecordingSeconds = 12;

export function encodeWav(samples, sourceRate) {
  const length = Math.min(outputRate*maxRecordingSeconds,Math.floor(samples.length*outputRate/sourceRate));
  const view = new DataView(new ArrayBuffer(44+length*2));
  const word = (offset,value)=>[...value].forEach((char,i)=>view.setUint8(offset+i,char.charCodeAt(0)));
  word(0,'RIFF'); view.setUint32(4,36+length*2,true); word(8,'WAVE');
  word(12,'fmt '); view.setUint32(16,16,true); view.setUint16(20,1,true);
  view.setUint16(22,1,true); view.setUint32(24,outputRate,true);
  view.setUint32(28,outputRate*2,true); view.setUint16(32,2,true); view.setUint16(34,16,true);
  word(36,'data'); view.setUint32(40,length*2,true);
  for (let i=0;i<length;i++) {
    const start = Math.floor(i*sourceRate/outputRate);
    const end = Math.max(start+1,Math.floor((i+1)*sourceRate/outputRate));
    let sum = 0;
    for (let j=start;j<end;j++) sum += samples[j];
    const sample = Math.max(-1,Math.min(1,sum/(end-start)));
    view.setInt16(44+i*2,sample*(sample<0 ? 32768 : 32767),true);
  }
  return new Uint8Array(view.buffer);
}

// AudioWorklet is preferred where the browser offers it. ScriptProcessorNode is
// deprecated but stays as the fallback; which path ran is reported for diagnostics.
const workletSource = `class PcmTap extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel) this.port.postMessage(channel.slice(0));
    return true;
  }
}
registerProcessor('pcm-tap', PcmTap);
`;

export function workletSupported(Context = globalThis.AudioContext || globalThis.webkitAudioContext) {
  return Boolean(Context) && typeof AudioWorkletNode === 'function' && 'audioWorklet' in Context.prototype;
}

async function createTap(context, onChunk) {
  if (context.audioWorklet && typeof AudioWorkletNode === 'function') {
    try {
      const url = URL.createObjectURL(new Blob([workletSource],{type:'application/javascript'}));
      try {await context.audioWorklet.addModule(url);} finally {URL.revokeObjectURL(url);}
      const node = new AudioWorkletNode(context,'pcm-tap',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1]});
      node.port.onmessage = event=>onChunk(event.data);
      return {input:node,output:node,kind:'worklet',stop(){node.port.close();node.disconnect();}};
    } catch { /* fall through to the deprecated node */ }
  }
  const processor = context.createScriptProcessor(2048,1,1);
  processor.onaudioprocess = event=>onChunk(event.inputBuffer.getChannelData(0));
  return {input:processor,output:processor,kind:'script-processor',stop(){processor.disconnect();}};
}

export function recorderAvailable(navigatorObject = globalThis.navigator,
  Context = globalThis.AudioContext || globalThis.webkitAudioContext) {
  return Boolean(navigatorObject?.mediaDevices?.getUserMedia && Context);
}

export function recorderErrorMessage(error) {
  const name = error?.name || '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return '麦克风权限被拒绝，可以在浏览器地址栏重新允许，或直接打字。';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return '没有找到麦克风，可以直接打字提问。';
  if (name === 'NotReadableError' || name === 'TrackStartError') return '麦克风正被其他程序占用，关掉后再试，或直接打字。';
  if (name === 'OverconstrainedError') return '这台设备的麦克风不支持录音设置，可以直接打字提问。';
  return '麦克风暂时不可用，请再试一次，或直接打字。';
}

export function recordWav(onReady,onComplete,onError,{onPath = () => {}} = {}) {
  const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
  let context,stream,tap,timer,closed=false,path;
  let samples,used=0;
  function stop(save = false) {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    tap?.stop();
    stream?.getTracks().forEach(track=>{track.onended = null;track.stop();});
    void context?.close().catch(()=>{});
    if (save && used) {
      const wav = encodeWav(samples.subarray(0,used),context.sampleRate);
      let binary = '';
      for (let i=0;i<wav.length;i+=8192) binary += String.fromCharCode(...wav.subarray(i,i+8192));
      onComplete(btoa(binary),path);
    } else if (save) onError('没有录到声音，请再试一次。');
  }
  async function start() {
    try {
      context = new Context();
      void context.resume().catch(()=>{});
      stream = await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:false},video:false});
      if (closed) {stream.getTracks().forEach(track=>track.stop());return;}
      stream.getTracks().forEach(track=>{track.onended = ()=>{if (!closed) {stop();onError('麦克风已断开，可以重新录制或直接打字。');}};});
      await context.resume();
      if (closed) return;
      samples = new Float32Array(context.sampleRate*maxRecordingSeconds);
      tap = await createTap(context,frame=>{
        if (closed) return;
        const room = Math.min(frame.length,samples.length-used);
        if (room > 0) samples.set(frame.subarray(0,room),used);
        used += room;
        if (used === samples.length) stop(true);
      });
      if (closed) {tap.stop();return;}
      path = tap.kind;
      onPath(path);
      context.createMediaStreamSource(stream).connect(tap.input);
      const sink = context.createGain();
      sink.gain.value = 0;
      tap.output.connect(sink);
      sink.connect(context.destination);
      timer = setTimeout(()=>stop(true),maxRecordingSeconds*1000);
      onReady();
    } catch (error) {
      if (!closed) {
        stop();
        onError(recorderErrorMessage(error));
      }
    }
  }
  void start();
  return stop;
}
