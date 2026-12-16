import { useEffect, useRef } from 'react';

/**
 * Pickers and filters save themselves: when the sheet goes away by any route
 * (✕, swipe down, tapping outside, back), `commit` runs with the latest value if
 * it differs from where it started. Call the returned function after saving
 * some other way, so it doesn't run twice.
 */
export function useSaveOnClose<T>(value: T, commit: (v: T) => void) {
  const start = useRef(JSON.stringify(value));
  const live = useRef({ value, commit, done: false });
  live.current.value = value;
  live.current.commit = commit;
  useEffect(() => () => {
    const { value, commit, done } = live.current;
    if (!done && JSON.stringify(value) !== start.current) commit(value);
  }, []);
  return () => { live.current.done = true; };
}
