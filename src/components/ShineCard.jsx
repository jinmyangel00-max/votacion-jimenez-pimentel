import { useRef } from 'react';

/* Tarjeta con brillo que sigue al cursor (--mx/--my) y leve inclinación 3D. */
export default function ShineCard({ children, className = '', as: Tag = 'div', tilt = 0, ...props }) {
  const ref = useRef(null);

  function onMove(event) {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width;
    const py = (event.clientY - rect.top) / rect.height;
    el.style.setProperty('--mx', `${px * 100}%`);
    el.style.setProperty('--my', `${py * 100}%`);
    if (tilt) {
      el.style.transform = `perspective(900px) rotateX(${(0.5 - py) * tilt}deg) rotateY(${(px - 0.5) * tilt}deg)`;
    }
  }

  function onLeave() {
    const el = ref.current;
    if (!el) return;
    el.style.transform = '';
  }

  return (
    <Tag ref={ref} className={`shine-card ${className}`.trim()} onMouseMove={onMove} onMouseLeave={onLeave} {...props}>
      {children}
    </Tag>
  );
}
