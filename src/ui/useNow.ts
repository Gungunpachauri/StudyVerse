import { useEffect, useState } from 'react';

/** Re-renders every `ms` milliseconds and returns the current time. */
export function useNow(ms = 250, enabled = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms, enabled]);
  return now;
}
