import { parseDsl, nodeToDsl, type Node } from './dsl';
import type { Dictionary } from './dictionary';

export const MESSAGES_KEY = 'linyun-xing-renderer.messages.v1';
export interface XingMessage { id: string; dsl: string; createdAt: string; updatedAt: string }
interface Storage { getItem(key: string): string | null; setItem(key: string, value: string): void }

/** 标题是兴语的第一行，以 line() 为界；DSL 源码中的换行只是空白。 */
export function messageTitle(dsl: string, dictionary: Dictionary): Node[] {
    const nodes = parseDsl(dsl, dictionary);
    const end = nodes.findIndex(node => node.kind === 'line');
    return end < 0 ? nodes : nodes.slice(0, end);
}

export function validateMessageDsl(dsl: string, dictionary: Dictionary): string {
    const nodes = parseDsl(dsl, dictionary);
    if (!nodes.some(node => node.kind !== 'line' && node.kind !== 'blank')) throw new Error('文章至少需要一个兴语字形');
    if (!messageTitle(dsl, dictionary).some(node => node.kind !== 'blank')) throw new Error('文章第一行需要兴语字形作为标题');
    return nodes.map(nodeToDsl).join(' ').replaceAll('line() ', 'line()\n');
}

export function readMessages(storage: Storage): XingMessage[] {
    const raw = storage.getItem(MESSAGES_KEY);
    if (!raw) return [];
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data) || !data.every(isMessage)) throw new Error('本地文章库格式损坏，请先备份浏览器数据');
    return data;
}

function isMessage(value: unknown): value is XingMessage {
    if (!value || typeof value !== 'object') return false;
    const item = value as Record<string, unknown>;
    return ['id', 'dsl', 'createdAt', 'updatedAt'].every(key => typeof item[key] === 'string') && !!item.id;
}

export function writeMessages(storage: Storage, messages: XingMessage[]): void {
    // 写入成功后才能更新界面，避免将配额不足误报为已保存。
    storage.setItem(MESSAGES_KEY, JSON.stringify(messages));
}

export function exportMessages(messages: XingMessage[]): string {
    return JSON.stringify({ format: 'xing-messages', version: 1, messages }, null, 2);
}

/** JSON 批量备份或单篇纯 DSL；导入生成新 id，保留已有文章。 */
export function importMessages(text: string, dictionary: Dictionary): XingMessage[] {
    let contents: string[];
    if (text.trimStart().startsWith('{') || text.trimStart().startsWith('[')) {
        const data = JSON.parse(text) as { format?: string; version?: number; messages?: unknown };
        if (data.format !== 'xing-messages' || data.version !== 1 || !Array.isArray(data.messages)) throw new Error('不支持的文章备份格式');
        if (!data.messages.length) throw new Error('备份中没有文章');
        contents = data.messages.map((item: unknown) => {
            if (!item || typeof item !== 'object' || typeof (item as { dsl?: unknown }).dsl !== 'string') throw new Error('文章缺少 DSL 内容');
            return (item as { dsl: string }).dsl;
        });
    } else contents = [text];
    const now = new Date().toISOString();
    return contents.map(dsl => ({ id: crypto.randomUUID(), dsl: validateMessageDsl(dsl, dictionary), createdAt: now, updatedAt: now }));
}
