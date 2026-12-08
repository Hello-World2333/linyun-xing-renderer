import { useEffect, useRef } from 'react';

/** Coalesce synchronous browser storage writes; flush the latest draft when leaving. */
export function useDeferredSave(save: () => void, delay = 300) {
    const pending = useRef<(() => void) | null>(null);
    useEffect(() => {
        pending.current = save;
        const timer = window.setTimeout(() => {
            pending.current?.();
            pending.current = null;
        }, delay);
        return () => window.clearTimeout(timer);
    }, [save, delay]);
    useEffect(() => {
        const flush = () => {
            pending.current?.();
            pending.current = null;
        };
        const hidden = () => { if (document.visibilityState === 'hidden') flush(); };
        window.addEventListener('pagehide', flush);
        document.addEventListener('visibilitychange', hidden);
        return () => {
            flush();
            window.removeEventListener('pagehide', flush);
            document.removeEventListener('visibilitychange', hidden);
        };
    }, []);
}
