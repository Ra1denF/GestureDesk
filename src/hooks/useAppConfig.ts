import { useCallback, useEffect, useState } from 'react';

import type { AppConfig } from '../../common/types';

export function useAppConfig() {
    const [config, setConfigState] = useState<AppConfig | null>(null);
    const [error, setError] = useState('');

    useEffect(() => {
        let alive = true;
        window.gestureApi.loadConfig()
            .then(loaded => {
                if (alive) setConfigState(loaded);
            })
            .catch(reason => {
                if (alive) setError(String(reason));
            });
        const unsubscribe = window.gestureApi.onConfigUpdated(updated => {
            if (alive) setConfigState(updated);
        });
        return () => {
            alive = false;
            unsubscribe();
        };
    }, []);

    const saveConfig = useCallback(async (next: AppConfig): Promise<AppConfig | null> => {
        setConfigState(next);
        try {
            const saved = await window.gestureApi.saveConfig(next);
            setConfigState(saved);
            setError('');
            return saved;
        } catch (reason) {
            setError(String(reason));
            return null;
        }
    }, []);

    return { config, saveConfig, error, setError };
}
