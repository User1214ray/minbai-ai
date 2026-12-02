import React, {useEffect, useRef, useState} from 'react';
import {cropRect, fullRect, postJSON, renderCrop, validateScreenshot} from './assist.js';
import {createRecognizer} from './speech.js';
import {readAloud} from './workspace.js';
import './assist.css';

export default function AssistPanel({selection}) {
  const [mic,setMic] = useState('off');
  const [transcript,setTranscript] = useState('');
  const [command,setCommand] = useState('');
  const [answer,setAnswer] = useState(null);
  const [notice,setNotice] = useState('');
  const [busy,setBusy] = useState(false);
  const [speaking,setSpeaking] = useState(false);
  const [supported,setSupported] = useState(false);
  const [frame,setFrame] = useState(null);
  const [crop,setCrop] = useState(null);
  const [question,setQuestion] = useState('这张图在讲什么？请解释关键内容。');
  const [screenBusy,setScreenBusy] = useState(false);
  const recognizer = useRef(null);
  const pending = useRef(null);
  const speaker = useRef(null);
  const image = useRef(null);
  const drag = useRef(null);
  const preview = useRef(null);
  const selectionRef = useRef(selection);
  const askRef = useRef(null);
  selectionRef.current = selection;

  useEffect(() => {
    recognizer.current = createRecognizer({
      onInterim:setTranscript,
      onFinal:text=>{setTranscript('');setCommand(text);setMic('off');askRef.current?.(text);},
      onError:message=>{setMic('off');setNotice(message);},
      onEnd:()=>setMic('off'),
    });
    setSupported(Boolean(recognizer.current));
    return ()=>recognizer.current?.stop();
  }, []);

  function stopSpeech() {
    speaker.current?.stop();
    speaker.current = null;
    setSpeaking(false);
  }
  function clearFrame() {
    image.current = null;
    drag.current = null;
    setFrame(null);
    setCrop(null);
  }
  function stopAll(message = '已停止语音与屏幕，麦克风、截图和朗读均已释放。') {
    recognizer.current?.stop();
    setMic('off');
    setTranscript('');
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
    setScreenBusy(false);
    stopSpeech();
    clearFrame();
    setNotice(message);
  }
  useEffect(() => {
    function hidden() { if (document.hidden) stopAll('页面已隐藏，语音与屏幕已停止。'); }
    document.addEventListener('visibilitychange',hidden);
    function releaseAudio() {recognizer.current?.abort();setMic('off');stopSpeech();}
    window.addEventListener('reading-voice-start',releaseAudio);
    return () => {
      document.removeEventListener('visibilitychange',hidden);
      window.removeEventListener('reading-voice-start',releaseAudio);
      recognizer.current?.stop();
      pending.current?.abort();
      speaker.current?.stop();
    };
  }, []);

  async function ask(text) {
    const value = (text === undefined ? command : text).trim();
    if (!value) {setNotice('请先说一句指令，例如“解释这段话”。');return;}
    const current = selectionRef.current;
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    setBusy(true); setAnswer(null); setNotice('');
    const result = await postJSON('/api/v1/commands',
      {command:value,focus:current?.focus || '',context:current?.context || ''},{signal:request.signal});
    if (request.signal.aborted) return;
    setBusy(false);
    if (result.status === 'ok' && result.action === 'answer') {setAnswer(result);return;}
    if (result.status === 'ok' && result.message) {setNotice(result.message);return;}
    setNotice(result.message || '暂时无法处理这条指令。');
  }
  askRef.current = ask;

  function startVoice() {
    setNotice(''); setTranscript('');
    if (!recognizer.current) {setNotice('此浏览器不支持语音识别，请直接输入指令。');return;}
    window.dispatchEvent(new Event('reading-audio-start'));
    stopSpeech();
    recognizer.current.start();
    setMic('listening');
  }
  function speakAnswer() {
    if (speaker.current) {stopSpeech();return;}
    if (!answer) return;
    window.dispatchEvent(new Event('reading-audio-start'));
    const text = [answer.plain,answer.contextual,answer.example,answer.transcript,answer.uncertainty]
      .filter(Boolean).join('。');
    const result = readAloud(text,{onEnd:message=>{speaker.current = null;setSpeaking(false);if(message)setNotice(message);}});
    if (result.status === 'error') {setNotice(result.message);return;}
    speaker.current = result;
    setSpeaking(true);
  }

  async function captureScreen() {
    setNotice('');
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setNotice('此浏览器不支持屏幕共享，可以改用“导入截图”。');
      return;
    }
    let stream;
    try { stream = await navigator.mediaDevices.getDisplayMedia({video:true,audio:false}); }
    catch { setNotice('已取消或未授权屏幕共享，未采集任何画面。'); return; }
    try {
      const video = document.createElement('video');
      video.srcObject = stream;
      video.muted = true;
      await video.play();
      await new Promise(resolve => {
        if (video.readyState >= 2 && video.videoWidth) resolve();
        else video.onloadeddata = resolve;
      });
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext('2d').drawImage(video,0,0);
      image.current = canvas;
      setFrame({url:canvas.toDataURL('image/png'),width:canvas.width,height:canvas.height});
      setCrop(null);
    } catch { setNotice('未能读取这一帧，请改用导入截图。'); }
    finally { stream.getTracks().forEach(track => track.stop()); }
  }

  async function importShot(file) {
    setNotice('');
    const check = validateScreenshot(file);
    if (check.status === 'error') {setNotice(check.message);return;}
    try {
      const bitmap = await createImageBitmap(file);
      image.current = bitmap;
      setFrame({url:URL.createObjectURL(file),width:bitmap.width,height:bitmap.height});
      setCrop(null);
    } catch { setNotice('无法读取这张图片，请选择 PNG 或 JPEG 截图。'); }
  }

  function point(event) {
    const box = preview.current.getBoundingClientRect();
    return {x:(event.clientX-box.left)/box.width*frame.width,
            y:(event.clientY-box.top)/box.height*frame.height};
  }
  function beginCrop(event) {
    if (!frame) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = point(event);
    setCrop(null);
  }
  function moveCrop(event) {
    if (!drag.current || !frame) return;
    setCrop(cropRect(drag.current,point(event),frame.width,frame.height));
  }

  async function submitScreen() {
    if (!frame || !image.current) return;
    const value = question.trim();
    if (!value) {setNotice('请写明想理解什么。');return;}
    let data;
    try { data = renderCrop(image.current,crop || fullRect(frame.width,frame.height)); }
    catch { setNotice('无法处理这张截图，请换一张。'); return; }
    if (data.length*0.75 > 2_100_000) {setNotice('截图仍然过大，请缩小圈选区域。');return;}
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    setScreenBusy(true); setAnswer(null); setNotice('');
    const result = await postJSON('/api/v1/screen/interpret',{image:data,question:value},{signal:request.signal});
    if (request.signal.aborted) return;
    setScreenBusy(false);
    if (result.status === 'ok') {setAnswer(result);return;}
    setNotice(result.message || '图像解释暂不可用。');
  }

  return <section className="assist" aria-label="语音与屏幕助手">
    <div className="assist-head"><div><h2>语音与屏幕助手</h2>
      <p>说话或圈选截图来提问。语音识别由浏览器提供；截图只在你确认后发送一次，可随时全部停止。</p></div>
      <button onClick={()=>{stopAll();window.dispatchEvent(new Event('reading-all-stop'));}}>全部停止</button></div>
    <div className="assist-grid">
      <div className="assist-block"><h3>语音指令</h3>
        <p className="assist-selection">{selection
          ? <>当前选段：{Array.from(selection.focus).slice(0,50).join('')}{Array.from(selection.focus).length>50?'…':''}</>
          : '尚未选段：请先在上方原文中选中要理解的文字。'}</p>
        <div className="actions">
          <button className="primary" disabled={!supported || mic==='listening'} onClick={startVoice}>
            {mic==='listening' ? '正在聆听，请说话…' : '语音输入'}</button>
          {mic==='listening' && <button onClick={()=>{recognizer.current?.stop();setMic('off');}}>停止收音</button>}
        </div>
        {!supported && <p className="hint">此浏览器没有语音识别，请直接输入指令。语音识别可能使用浏览器厂商的云端服务。</p>}
        {transcript && <p className="hint">识别中：{transcript}</p>}
        <label>指令文字<input value={command} maxLength={200} onChange={event=>setCommand(event.target.value)}
          placeholder="例如：解释这段话 / 举个例子 / 用烹饪来解释"/></label>
        <button disabled={busy} onClick={()=>ask()}>{busy ? '正在处理…' : '发送指令'}</button>
      </div>
      <div className="assist-block"><h3>截图理解</h3>
        <div className="actions"><button onClick={captureScreen}>共享屏幕取一帧</button>
          <label className="file-button">导入截图<input type="file" accept="image/png,image/jpeg"
            onChange={event=>{importShot(event.target.files[0]);event.target.value='';}}/></label></div>
        {frame && <>
          <div className="shot-preview" ref={preview} onPointerDown={beginCrop} onPointerMove={moveCrop}
            onPointerUp={()=>{drag.current=null;}}>
            <img src={frame.url} alt="待确认的截图预览，可拖动圈选区域" draggable="false"/>
            {crop && <div className="shot-crop" style={{left:crop.x/frame.width*100+'%',top:crop.y/frame.height*100+'%',
              width:crop.width/frame.width*100+'%',height:crop.height/frame.height*100+'%'}}/>}
          </div>
          <p className="hint">在图上拖动圈选要理解的区域，不圈选则发送整图。发送前请确认没有隐私信息。</p>
          <label>想问什么<input value={question} maxLength={200} onChange={event=>setQuestion(event.target.value)}/></label>
          <div className="actions"><button className="primary" disabled={screenBusy} onClick={submitScreen}>
            {screenBusy ? '正在理解截图…' : '确认并请求解释'}</button>
            <button onClick={clearFrame}>移除截图</button></div>
        </>}
      </div>
    </div>
    <p role="status" className="notice">{notice}</p>
    {answer && <div className="answer assist-answer"><h4>AI 回答</h4>
      <p>{answer.plain}</p>{answer.contextual && <p>{answer.contextual}</p>}
      {answer.example && <p><strong>例子　</strong>{answer.example}</p>}
      {answer.transcript && <p><strong>图中原文　</strong>{answer.transcript}</p>}
      {answer.uncertainty && <p><strong>不确定之处　</strong>{answer.uncertainty}</p>}
      <div className="actions"><button onClick={speakAnswer}>{speaking ? '停止朗读' : '朗读回答'}</button>
        {selection && <><button onClick={()=>ask('举个例子')}>需要举例</button>
          <button onClick={()=>ask('再简单一点')}>还不明白</button></>}
        <button onClick={()=>{stopSpeech();setAnswer(null);}}>关闭回答</button></div></div>}
  </section>;
}
