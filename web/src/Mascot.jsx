import React, {useEffect, useRef, useState} from 'react';
import mascotHero from './assets/liukanshan.png';
import mascotAvatar from './assets/liukanshan-avatar.png';
import {mountMascot} from './mascot3d.js';

export const mascotHeroSrc = mascotHero;
export const mascotAvatarSrc = mascotAvatar;
const welcomeKey = 'mingbai.mascot.welcomed';
let welcomedHere = false;

function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function shouldSkip3d() {
  if (typeof window === 'undefined') return true;
  const connection = navigator.connection;
  if (connection && connection.saveData) return true;
  return false;
}

/**
 * 首页形象。默认先显示静态图，3D 场景就位后再淡入覆盖；
 * 任何一步失败都留在静态图上，不影响页面其余部分。
 */
export function MascotHero() {
  const canvasRef = useRef(null);
  const [live, setLive] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [welcome, setWelcome] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const isReduced = prefersReducedMotion();
    setReduced(isReduced);

    let disposed = false;
    let handle = null;
    let interrupted = false;
    let timer;
    function dismiss(event) {
      if (event?.detail === 'Greet') return;
      interrupted = true;
      clearTimeout(timer);
      setWelcome(false);
    }
    function greet(animated) {
      if (disposed || interrupted || welcomedHere) return;
      try {
        if (localStorage.getItem(welcomeKey)) return;
        localStorage.setItem(welcomeKey, '1');
      } catch { /* Storage can be unavailable in private contexts. */ }
      welcomedHere = true;
      setWelcome(true);
      if (animated) canvas.dispatchEvent(new CustomEvent('mascot-cue', {detail:'Greet'}));
      timer = setTimeout(() => {
        setWelcome(false);
        if (isReduced && canvas.dataset.pose === 'Greet')
          canvas.dispatchEvent(new CustomEvent('mascot-cue', {detail:'Idle'}));
      }, 7200);
    }
    canvas.addEventListener('pointerdown', dismiss);
    canvas.addEventListener('mascot-cue', dismiss);

    if (shouldSkip3d()) greet(false);
    else mountMascot(canvas, {
      reducedMotion: isReduced,
      onReady: () => { if (!disposed) { setLive(true); greet(true); } },
      onError: () => { if (!disposed) { setLive(false); greet(false); } }
    }).then(result => {
      if (disposed) result?.dispose();
      else handle = result;
    });

    return () => {
      disposed = true;
      clearTimeout(timer);
      canvas.removeEventListener('pointerdown', dismiss);
      canvas.removeEventListener('mascot-cue', dismiss);
      handle?.dispose();
      handle = null;
    };
  }, []);

  return <div className="mascot-wrap"><div className="hero-stage" data-live={live ? 'true' : 'false'} data-motion={reduced ? 'reduced' : 'full'}
    role="img" aria-label="刘看山形象">
    <img className="hero-poster" src={mascotHero} alt="" aria-hidden="true"
      width={618} height={890} decoding="async" fetchpriority="high"/>
    <canvas ref={canvasRef} className="hero-canvas" aria-hidden="true"/>
  </div>
    <div role="status">{welcome && <div className="welcome-bubble">hello，今天想要怎么了解世界？</div>}</div>
  </div>;
}

export function MascotAvatar() {
  return <img src={mascotAvatar} alt="" aria-hidden="true" width={96} height={96}/>;
}

export function MascotState({children}) {
  return <div className="mascot-state"><MascotAvatar/><p>{children}</p></div>;
}
