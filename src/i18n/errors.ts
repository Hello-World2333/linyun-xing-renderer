import { zhText, type MessageKey, type MessageParams } from './catalog';

/**
 * 带译文键的异常基类：`message` 保持中文（Node 测试与既有断言依赖它），
 * 界面层用 `localizedMessage()` 按当前语言重新渲染。
 */
export class XingError extends Error {
    readonly key: MessageKey;
    readonly params?: MessageParams;

    constructor(key: MessageKey, params?: MessageParams) {
        super(zhText(key, params));
        this.name = 'XingError';
        this.key = key;
        this.params = params;
    }
}

type Translator = (key: MessageKey, params?: MessageParams) => string;

function isTranslatedError(value: unknown): value is { key: MessageKey; params?: MessageParams } {
    return typeof value === 'object' && value !== null && typeof (value as { key?: unknown }).key === 'string';
}

/** 把任意抛出的错误渲染成当前语言的文案；没有译文键的错误回退到原始 message。 */
export function localizedMessage(error: unknown, t: Translator): string {
    if (isTranslatedError(error)) return t(error.key, error.params);
    if (error instanceof Error) return error.message;
    return String(error);
}
