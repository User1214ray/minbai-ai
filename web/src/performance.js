import {attachFlower} from './mascotFlower.js';

function tapPicker() {
  let remaining = [];
  let last;
  return () => {
    if (!remaining.length) remaining = ['Jump','OfferFlower','Hug','Comfort'];
    const choices = remaining.filter(name => name !== last);
    last = choices[Math.floor(Math.random() * choices.length)];
    remaining.splice(remaining.indexOf(last), 1);
    return last;
  };
}

export function responseCue(text) {
  if (/难受|难过|害怕|焦虑|伤心|沮丧/.test(text)) return 'Comfort';
  if (/不懂|没懂|没看懂|没听懂|不明白|没明白|没成功|没算出来|没弄懂|不太懂|为什么|怎么|解释|[?？]/.test(text)) return 'Explain';
  if (/我懂了|看懂了|明白了|成功了|算出来了|做到了/.test(text)) return 'Jump';
  return 'Attend';
}

export function createPerformance(THREE, model, clips, reduced, onState) {
  const mixer = new THREE.AnimationMixer(model);
  const actions = Object.fromEntries(clips.map(clip => [clip.name, mixer.clipAction(clip)]));
  for (const [name, action] of Object.entries(actions)) {
    if (name !== 'Idle') action.setLoop(THREE.LoopOnce, 1);
  }
  const neck = model.getObjectByName('Neck');
  const eyes = ['EyeL','EyeR'].map(name => model.getObjectByName(name));
  const eyeRest = eyes.map(eye => eye.position.clone());
  let active = actions.Idle.play();
  let state = 'Idle';
  let pending = null;
  let quiet = 0;
  let clock = 0;
  let editing = false;
  const pick = tapPicker();
  const updateFlower = attachFlower(THREE, model);
  function select(name) {
    if (name === state) return;
    state = name;
    onState(name);
    const target = actions[name] || actions.Idle;
    if (active !== target) {
      target.reset().setEffectiveWeight(1).play();
      if (reduced) active.stop();
      else active.crossFadeTo(target, .16, false);
      active = target;
    }
    if (reduced) {
      active.time = active === actions.Idle ? 0 : active.getClip().duration * .42;
      mixer.update(0);
    }
  }
  function cue(name) {
    quiet = 0;
    editing = name === 'Listen';
    if (!reduced && state === 'Jump' && active.time < .78 && name !== 'Jump') {
      pending = name;
      return;
    }
    pending = null;
    select(name);
  }
  function tick(dt, target) {
    if (!reduced) {
      clock += dt;
      quiet += dt;
      mixer.update(dt);
      if (pending && active.time >= .78) {
        select(pending);
        pending = null;
      } else if (active !== actions.Idle && !active.isRunning()) {
        select('Idle');
      } else if (state === 'Attend' && quiet >= 2) {
        select('Idle');
      }
    }
    updateFlower(state === 'OfferFlower', active.time);
    const greeting = state === 'Greet' || state === 'OfferFlower' || state === 'Hug';
    const x = greeting ? 0 : target.x;
    const y = greeting ? 0 : editing ? .35 : target.y;
    const ease = reduced ? 1 : 1-Math.exp(-dt*7);
    neck.rotation.y += (x*.36-neck.rotation.y)*ease;
    neck.rotation.x += (y*.12-neck.rotation.x)*ease;
    eyes.forEach((eye,i) => {
      const speed = reduced ? 1 : 1-Math.exp(-dt*24);
      eye.position.x += (eyeRest[i].x+x*.008-eye.position.x)*speed;
      eye.position.y += (eyeRest[i].y-y*.006-eye.position.y)*speed;
      const blink = reduced ? 0 : Math.max(0,1-Math.abs(clock%4.9-3.4)/.095);
      eye.scale.y = 1-.78*blink;
    });
  }
  function tap() {
    pending = null;
    editing = false;
    quiet = 0;
    select(pick());
  }
  return {cue, tick, tap, release() {editing=false; quiet=0; if(state==='Listen') select('Idle');},
    dispose() {mixer.stopAllAction(); mixer.uncacheRoot(model);}};
}
