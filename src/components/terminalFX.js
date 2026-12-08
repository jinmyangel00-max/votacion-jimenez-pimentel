import { useCallback, useEffect, useRef, useState } from 'react';

/* Hook de sonido con WebAudio: beeps cortos de terminal, sin archivos.
   Se activa tras la primera interacción del usuario (política del navegador). */
export function useTerminalSound() {
  const ctxRef = useRef(null);
  const enabledRef = useRef(false);

  useEffect(() => {
    const unlock = () => {
      enabledRef.current = true;
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  const tone = useCallback((freq, duration = 0.07, type = 'square', gain = 0.045, delay = 0) => {
    if (!enabledRef.current) return;
    try {
      if (!ctxRef.current) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ctxRef.current = new AC();
      }
      const ctx = ctxRef.current;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      const t = ctx.currentTime + delay;
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + duration + 0.02);
    } catch {
      /* audio no disponible: la votación sigue sin sonido */
    }
  }, []);

  const beep = useCallback((freq = 880) => tone(freq, 0.06, 'square', 0.04), [tone]);
  const success = useCallback(() => {
    tone(784, 0.09, 'square', 0.05);
    tone(1175, 0.14, 'square', 0.05, 0.08);
  }, [tone]);
  const errorBeep = useCallback(() => {
    tone(160, 0.16, 'sawtooth', 0.055);
    tone(120, 0.2, 'sawtooth', 0.045, 0.1);
  }, [tone]);
  const confirmBeep = useCallback(() => tone(1318, 0.12, 'sine', 0.05), [tone]);

  return { beep, success, errorBeep, confirmBeep };
}

/* Reloj en vivo formato HH:MM:SS */
export function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return now.toLocaleTimeString('es-PE', { hour12: false });
}
