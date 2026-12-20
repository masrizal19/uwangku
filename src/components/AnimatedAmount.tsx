import React, { useEffect, useRef, useState } from 'react';
import { rp } from '../lib/store';

interface AnimatedAmountProps {
  value: number;
  cacheKey: string;
}

const prevValues: Record<string, number> = {};

export const AnimatedAmount: React.FC<AnimatedAmountProps> = ({ value, cacheKey }) => {
  const [display, setDisplay] = useState<number>(prevValues[cacheKey] ?? 0);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const from = prevValues[cacheKey] ?? 0;
    const to = value;
    prevValues[cacheKey] = to;

    const start = performance.now();
    const duration = 800;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(from + (to - from) * eased);
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [value, cacheKey]);

  return <b className="tabular-nums">{rp(display)}</b>;
};
