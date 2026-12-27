import { useEffect, useState } from 'react';

const TICK_MS = 100;

/** Moves toward `target` a little at a time, so the camera does not snap to it. */
export function useEasedValue(target: number, perTick: number) {
  const [value, setValue] = useState(target);

  useEffect(() => {
    if (value === target) return;
    const timer = setTimeout(() => {
      setValue(value + Math.sign(target - value) * Math.min(perTick, Math.abs(target - value)));
    }, TICK_MS);
    return () => clearTimeout(timer);
  }, [perTick, target, value]);

  return value;
}
