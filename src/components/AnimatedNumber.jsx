import { useState } from 'react';

/* Contador animado: interpola del valor anterior al nuevo. */
export default function AnimatedNumber({ value, format = (v) => Math.round(v).toLocaleString('es-PE') }) {
  const [display, setDisplay] = useState(() => value);
  const [prev, setPrev] = useState(() => value);
  if (value !== prev) {
    setPrev(value);
    const from = display;
    const start = performance.now();
    requestAnimationFrame(function tick(now) {
      const t = Math.min(1, (now - start) / 650);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(from + (value - from) * eased);
      if (t < 1) requestAnimationFrame(tick);
    });
  }
  return <span>{format(display)}</span>;
}
