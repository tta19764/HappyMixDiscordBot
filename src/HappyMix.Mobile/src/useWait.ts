import { useEffect, useState } from 'react';

/** Seconds left until the next sound may be played, starting again with every answer of the server. */
export function useWait(pad: { cooldownLeft: number }) {
  const [wait, setWait] = useState(pad.cooldownLeft);
  useEffect(() => {
    const until = Date.now() + pad.cooldownLeft * 1000;
    setWait(pad.cooldownLeft);
    if (pad.cooldownLeft <= 0) return;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setWait(left);
      if (left === 0) clearInterval(timer);
    }, 500);
    return () => clearInterval(timer);
  }, [pad]);
  return wait;
}
