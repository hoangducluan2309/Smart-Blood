import { useEffect, useState } from 'react';

/**
 * Trì hoãn cập nhật giá trị tìm kiếm để tránh gọi API liên tục trên từng phím bấm.
 */
export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
