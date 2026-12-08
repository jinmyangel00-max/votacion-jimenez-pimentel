import { useMemo } from 'react';

const COLORS = ['#C8A24A', '#0E5A4B', '#2F6FED', '#D64545', '#1F9D63', '#F0C96A', '#7C3AED'];

export default function Confetti({ count = 70 }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: count }, (_, index) => ({
        left: Math.random() * 100,
        delay: Math.random() * 0.9,
        duration: 2.8 + Math.random() * 2.2,
        color: COLORS[index % COLORS.length],
        size: 6 + Math.random() * 7,
        drift: (Math.random() - 0.5) * 160,
        spin: Math.random() * 720 - 360
      })),
    [count]
  );

  return (
    <div className="confetti" aria-hidden="true">
      {pieces.map((piece, index) => (
        <span
          key={index}
          style={{
            left: `${piece.left}%`,
            background: piece.color,
            width: piece.size,
            height: piece.size * 0.45,
            animationDelay: `${piece.delay}s`,
            animationDuration: `${piece.duration}s`,
            '--drift': `${piece.drift}px`,
            '--spin': `${piece.spin}deg`
          }}
        />
      ))}
    </div>
  );
}
