import React from 'react';
import mascotHero from './assets/liukanshan.png';
import mascotAvatar from './assets/liukanshan-avatar.png';

export const mascotHeroSrc = mascotHero;
export const mascotAvatarSrc = mascotAvatar;

export function MascotHero() {
  return <img className="hero" src={mascotHero} alt="刘看山形象" width={618} height={890} decoding="async"/>;
}

export function MascotAvatar() {
  return <img src={mascotAvatar} alt="" aria-hidden="true" width={96} height={96}/>;
}

export function MascotState({children}) {
  return <div className="mascot-state"><MascotAvatar/><p>{children}</p></div>;
}
