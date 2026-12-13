// Input wiring: mouse position/clicks on the canvas (scaled to the
// 1280x720 view) and keyboard shortcuts, forwarded to main.js handlers.

import { VIEW_H, VIEW_W } from './config.js';

export function attachInput(canvas, handlers) {
  const toView = (ev) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (ev.clientX - rect.left) * (VIEW_W / rect.width),
      y: (ev.clientY - rect.top) * (VIEW_H / rect.height),
    };
  };
  canvas.addEventListener('mousemove', (ev) => handlers.onMouseMove(toView(ev)));
  canvas.addEventListener('click', (ev) => handlers.onClick(toView(ev)));
  canvas.addEventListener('contextmenu', (ev) => {
    ev.preventDefault();
    handlers.onRightClick(toView(ev));
  });
  window.addEventListener('keydown', (ev) => {
    const key = ev.key;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'Tab'].includes(key)) ev.preventDefault();
    handlers.onKey(key, ev);
  });
  // Fit the canvas into the window while keeping the 16:9 view.
  const fit = () => {
    const scale = Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H);
    canvas.style.width = `${Math.floor(VIEW_W * scale)}px`;
    canvas.style.height = `${Math.floor(VIEW_H * scale)}px`;
  };
  window.addEventListener('resize', fit);
  fit();
}
