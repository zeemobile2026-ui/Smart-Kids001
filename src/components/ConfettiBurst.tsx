import { useMemo } from 'react';

interface ConfettiBurstProps {
  active: boolean;
}

const COLORS = ['#DC5442', '#1D827C', '#CF8314', '#358357', '#3B6FB6', '#E59F35'];

export function ConfettiBurst({ active }: ConfettiBurstProps) {
  const pieces = useMemo(() => {
    return Array.from({ length: 24 }, (_, idx) => {
      const left = 8 + ((idx * 3.7) % 84);
      const dx = ((idx % 2 === 0 ? 1 : -1) * (16 + (idx * 7) % 44));
      const rot = (idx % 2 === 0 ? 1 : -1) * (240 + (idx * 37) % 360);
      const dur = 1.1 + (idx % 5) * 0.16;
      const delay = (idx % 6) * 0.05;
      const color = COLORS[idx % COLORS.length];
      const size = idx % 3 === 0 ? 10 : 8;
      return { idx, left, dx, rot, dur, delay, color, size };
    });
  }, []);

  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 z-20 h-64 overflow-hidden"
    >
      {pieces.map((p) => (
        <span
          key={p.idx}
          className="animate-confetti absolute top-0 rounded-sm"
          style={{
            left: `${p.left}%`,
            width: `${p.size}px`,
            height: `${p.size * 0.65}px`,
            backgroundColor: p.color,
            animationDelay: `${p.delay}s`,
            ['--confetti-dx' as string]: `${p.dx}px`,
            ['--confetti-rot' as string]: `${p.rot}deg`,
            ['--confetti-dur' as string]: `${p.dur}s`,
          }}
        />
      ))}
    </div>
  );
}
