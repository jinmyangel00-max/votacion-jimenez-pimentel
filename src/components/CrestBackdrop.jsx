import { useEffect } from 'react';

/* Fondo decorativo: orbes, motas doradas flotantes y viñeta. Solo decorativo. */
export default function CrestBackdrop({ variant = 'light' }) {
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.dataset.theme;
    root.dataset.theme = variant;
    return () => {
      if (previous) root.dataset.theme = previous;
      else delete root.dataset.theme;
    };
  }, [variant]);

  return (
    <div className={`crest-backdrop crest-backdrop-${variant}`} aria-hidden="true">
      <span className="cb-orb cb-orb-a" />
      <span className="cb-orb cb-orb-b" />
      <span className="cb-orb cb-orb-c" />
      {Array.from({ length: 16 }).map((_, i) => (
        <span key={i} className="cb-mote" style={{ '--i': i }} />
      ))}
    </div>
  );
}
