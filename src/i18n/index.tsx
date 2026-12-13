import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { messageFor, type Locale, type MessageKey, type MessageParams } from './catalog';

export type { Locale, MessageKey, MessageParams } from './catalog';
export { formatMessage, messageFor } from './catalog';

const STORAGE_KEY = 'xing.locale';

function readStoredLocale(): Locale {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved === 'en' || saved === 'zh') return saved;
    } catch {
        // 隐私模式下 localStorage 不可用，回退到中文。
    }
    return 'zh';
}

export interface I18nValue {
    locale: Locale;
    setLocale: (locale: Locale) => void;
    t: (key: MessageKey, params?: MessageParams) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
    const [locale, setLocaleState] = useState<Locale>(readStoredLocale);

    const setLocale = useCallback((next: Locale) => {
        setLocaleState(next);
        try {
            localStorage.setItem(STORAGE_KEY, next);
        } catch {
            // 存不了就只影响下次打开，不影响本次切换。
        }
    }, []);

    const t = useCallback(
        (key: MessageKey, params?: MessageParams) => messageFor(locale, key, params),
        [locale],
    );

    useEffect(() => {
        document.documentElement.lang = locale === 'en' ? 'en' : 'zh-CN';
        document.title = messageFor(locale, 'app.title');
        const description = document.querySelector('meta[name="description"]');
        if (description) description.setAttribute('content', messageFor(locale, 'app.description'));
    }, [locale]);

    const value = useMemo<I18nValue>(() => ({ locale, setLocale, t }), [locale, setLocale, t]);
    return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
    const value = useContext(I18nContext);
    if (value === null) throw new Error('useI18n must be used inside I18nProvider');
    return value;
}

/** 只取翻译函数，适合大多数组件。 */
export function useT() {
    return useI18n().t;
}

export function useLocale() {
    const { locale, setLocale } = useI18n();
    return { locale, setLocale };
}
