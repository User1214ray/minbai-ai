import React from 'react';
import {createRoot} from 'react-dom/client';
import {MascotHero} from './Mascot.jsx';
import './stage.css';

createRoot(document.getElementById('root')).render(
  <main aria-label="刘看山互动模型">
    <MascotHero/>
    <p>移动指针看看它，轻点和它打招呼。</p>
  </main>
);
