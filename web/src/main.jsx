import React from 'react';
import {createRoot} from 'react-dom/client';
import {MascotHero} from './Mascot.jsx';
import {responseCue} from './performance.js';
import './stage.css';

function CharacterStage() {
  const stage = React.useRef(null);
  function cue(name) {
    stage.current.querySelector('canvas')?.dispatchEvent(new CustomEvent('mascot-cue', {detail:name}));
  }
  function send(event) {
    event.preventDefault();
    const field = event.currentTarget.elements.message;
    if (!field.value.trim()) return;
    cue(responseCue(field.value.trim()));
    field.value = '';
  }
  return <main ref={stage} aria-label="刘看山互动模型">
    <MascotHero/>
    <p>轻点让它跳一下，或停下来，看它自己玩。</p>
    <form onSubmit={send}>
      <input name="message" aria-label="给刘看山一句话" placeholder="试试说：我终于看懂了！" maxLength={240}
        onInput={() => cue('Listen')} onBlur={() => cue('Release')}/>
      <button>看它回应</button>
    </form>
    <button className="rehearse" onClick={() => cue('TailPlay')}>排练玩尾巴</button>
  </main>;
}
createRoot(document.getElementById('root')).render(<CharacterStage/>);
