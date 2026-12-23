import { useEffect, useState } from 'react';

/** The value once it has stayed the same for a moment, so typing doesn't send a request for every letter. */
export function useDebounced<Value>(value: Value, wait = 300) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), wait);
    return () => clearTimeout(timer);
  }, [value, wait]);
  return settled;
}
