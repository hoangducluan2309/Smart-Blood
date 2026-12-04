import { useEffect } from 'react';
import { useOutletContext } from 'react-router-dom';

export interface AppLayoutOutletContext {
  setToolbarRefreshHandler: (handler: (() => void) | null) => void;
}

export function useAppLayoutRefreshAction(handler: (() => void) | null): void {
  const { setToolbarRefreshHandler } = useOutletContext<AppLayoutOutletContext>();

  useEffect(() => {
    if (!handler) return;
    setToolbarRefreshHandler(handler);
    return () => setToolbarRefreshHandler(null);
  }, [handler, setToolbarRefreshHandler]);
}
