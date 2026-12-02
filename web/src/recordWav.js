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

export function recordWav(onReady,onComplete,onError) {
  const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
  let context,stream,processor,source,timer,closed=false;
  let samples,used=0;
  function stop(save = false) {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    processor?.disconnect();
    source?.disconnect();
    stream?.getTracks().forEach(track=>track.stop());
    void context?.close().catch(()=>{});
    if (save && used) {
      const wav = encodeWav(samples.subarray(0,used),context.sampleRate);
      let binary = '';
      for (let i=0;i<wav.length;i+=8192) binary += String.fromCharCode(...wav.subarray(i,i+8192));
      onComplete(btoa(binary));
    } else if (save) onError('没有录到声音，请再试一次。');
  }
  async function start() {
    try {
      context = new Context();
      void context.resume().catch(()=>{});
      stream = await navigator.mediaDevices.getUserMedia({audio:{channelCount:1},video:false});
      if (closed) {stream.getTracks().forEach(track=>track.stop());return;}
      await context.resume();
      if (closed) return;
      samples = new Float32Array(context.sampleRate*maxRecordingSeconds);
      source = context.createMediaStreamSource(stream);
      processor = context.createScriptProcessor(2048,1,1);
      processor.onaudioprocess = event=>{
        if (closed) return;
        const frame = event.inputBuffer.getChannelData(0).subarray(0,samples.length-used);
        samples.set(frame,used);
        used += frame.length;
        if (used === samples.length) stop(true);
      };
      source.connect(processor);
      processor.connect(context.destination);
      timer = setTimeout(()=>stop(true),maxRecordingSeconds*1000);
      onReady();
    } catch {
      if (!closed) {
        stop();
        onError('麦克风不可用，请检查权限或直接打字。');
      }
    }
  }
  void start();
  return stop;
}
