import { useCallback, useEffect, useRef } from 'react';

/**
 * Coalesces bursts of rapid invocations (such as paired Socket.IO domain events)
 * into a single trailing call after `delayMs`.
 */
export function useCoalescedCallback(callback: () => void | Promise<void>, delayMs = 150): () => void {
  const callbackRef = useRef(callback);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  return useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      void callbackRef.current();
    }, delayMs);
  }, [delayMs]);
}
