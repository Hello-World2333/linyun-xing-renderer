import { commonZh, commonEn } from './messages/common';
import { appZh, appEn } from './messages/app';
import { dictionaryZh, dictionaryEn } from './messages/dictionary';
import { editorZh, editorEn } from './messages/editor';
import { sourceZh, sourceEn } from './messages/source';
import { unitsZh, unitsEn } from './messages/units';
import { settingsZh, settingsEn } from './messages/settings';
import { libraryZh, libraryEn } from './messages/library';
import { articlesZh, articlesEn } from './messages/articles';
import { handwritingZh, handwritingEn } from './messages/handwriting';
import { errorsZh, errorsEn } from './messages/errors';
import { changelogZh, changelogEn } from './messages/changelog';
import { labelsZh, labelsEn } from './messages/labels';
import { unitConverterZh, unitConverterEn } from './messages/unitConverter';

/** 所有界面文案都集中在这里；键按区域命名空间划分，值为 `{name}` 占位模板。 */
export const zhMessages = {
    ...commonZh,
    ...appZh,
    ...dictionaryZh,
    ...editorZh,
    ...sourceZh,
    ...unitsZh,
    ...settingsZh,
    ...libraryZh,
    ...articlesZh,
    ...handwritingZh,
    ...errorsZh,
    ...changelogZh,
    ...labelsZh,
    ...unitConverterZh,
};

export const enMessages: Record<keyof typeof zhMessages, string> = {
    ...commonEn,
    ...appEn,
    ...dictionaryEn,
    ...editorEn,
    ...sourceEn,
    ...unitsEn,
    ...settingsEn,
    ...libraryEn,
    ...articlesEn,
    ...handwritingEn,
    ...errorsEn,
    ...changelogEn,
    ...labelsEn,
    ...unitConverterEn,
};

export type Locale = 'zh' | 'en';
export type MessageKey = keyof typeof zhMessages;
export type MessageParams = Record<string, string | number>;

/** 把 `{name}` 占位符替换成参数；缺参数时保留占位符，方便发现漏传。 */
export function formatMessage(template: string, params?: MessageParams): string {
    if (!params) return template;
    return template.replace(/\{(\w+)\}/g, (match, name: string) =>
        Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match);
}

export function messageFor(locale: Locale, key: MessageKey, params?: MessageParams): string {
    const template = (locale === 'en' ? enMessages : zhMessages)[key] ?? zhMessages[key] ?? key;
    return formatMessage(template, params);
}

/** 纯函数模块抛错时用它生成中文默认文案，保证 Node 测试与既有断言不受语言切换影响。 */
export function zhText(key: MessageKey, params?: MessageParams): string {
    return formatMessage(zhMessages[key] ?? key, params);
}
