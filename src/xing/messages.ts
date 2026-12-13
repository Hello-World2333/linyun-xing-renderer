import { parseDsl, nodeToDsl, type Node } from './dsl';
import type { Dictionary } from './dictionary';
import type { EditorNode } from './editor';
import { XingError } from '../i18n/errors';

export const ACTIVE_MESSAGE_KEY = 'linyun-xing-renderer.active-message.v1';

export const MESSAGES_KEY = 'linyun-xing-renderer.messages.v1';
export interface XingMessage {
    id: string;
    dsl: string;
    createdAt: string;
    updatedAt: string;
    /** 保留未完成构件和语法编辑中的草稿，避免自动保存丢失输入。 */
    draftRows?: EditorNode[][];
}

export function updateMessageDraft(messages: XingMessage[], id: string, dsl: string, rows: EditorNode[][], now = new Date().toISOString()): XingMessage[] {
    const current = messages.find(item => item.id === id);
    if (current?.dsl === dsl && (current.draftRows === rows || JSON.stringify(current.draftRows) === JSON.stringify(rows))) return messages;
    const item: XingMessage = { id, dsl, draftRows: rows, createdAt: current?.createdAt ?? now, updatedAt: now };
    return current ? messages.map(value => value.id === id ? item : value) : [...messages, item];
}
interface Storage { getItem(key: string): string | null; setItem(key: string, value: string): void }

/** 标题是兴语的第一行，以 line() 为界；DSL 源码中的换行只是空白。 */
export function messageTitle(dsl: string, dictionary: Dictionary): Node[] {
    const nodes = parseDsl(dsl, dictionary);
    const end = nodes.findIndex(node => node.kind === 'line');
    return end < 0 ? nodes : nodes.slice(0, end);
}

export function validateMessageDsl(dsl: string, dictionary: Dictionary): string {
    const nodes = parseDsl(dsl, dictionary);
    if (!nodes.some(node => node.kind !== 'line' && node.kind !== 'blank')) throw new XingError('messages.needsGlyph');
    if (!messageTitle(dsl, dictionary).some(node => node.kind !== 'blank')) throw new XingError('messages.titleGlyph');
    return nodes.map(nodeToDsl).join(' ').replaceAll('line() ', 'line()\n');
}

export function readMessages(storage: Storage): XingMessage[] {
    const raw = storage.getItem(MESSAGES_KEY);
    if (!raw) return [];
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data) || !data.every(isMessage)) throw new XingError('messages.corruptStorage');
    return data;
}

function isMessage(value: unknown): value is XingMessage {
    if (!value || typeof value !== 'object') return false;
    const item = value as Record<string, unknown>;
    return ['id', 'dsl', 'createdAt', 'updatedAt'].every(key => typeof item[key] === 'string') && !!item.id
        && (item.draftRows === undefined || isDraftRows(item.draftRows));
}

export function writeMessages(storage: Storage, messages: XingMessage[]): void {
    // 写入成功后才能更新界面，避免将配额不足误报为已保存。
    storage.setItem(MESSAGES_KEY, JSON.stringify(messages));
}

export function exportMessages(messages: XingMessage[]): string {
    return JSON.stringify({ format: 'xing-messages', version: 1, messages }, null, 2);
}

function isDraftRows(value: unknown): value is EditorNode[][] {
    const isNode = (node: unknown, depth = 0): boolean => {
        if (!node || typeof node !== 'object' || depth > 100) return false;
        const item = node as Record<string, unknown>;
        if (item.kind === 'empty' || item.kind === 'line') return true;
        if (item.kind === 'word') return typeof item.word === 'string';
        if (item.kind === 'bin') return typeof item.op === 'string' && isNode(item.a, depth + 1) && isNode(item.b, depth + 1);
        if (item.kind === 'un') return typeof item.op === 'string' && isNode(item.a, depth + 1);
        return item.kind === 'exp' && typeof item.power === 'number' && isNode(item.a, depth + 1);
    };
    return Array.isArray(value) && value.length > 0 && value.every(row => Array.isArray(row) && row.every(node => isNode(node)));
}

/** JSON 批量备份或单篇纯 XCL；导入生成新 id，保留已有文章。 */
export function importMessages(text: string, dictionary: Dictionary): XingMessage[] {
    let contents: { dsl: string; draftRows?: EditorNode[][] }[];
    if (text.trimStart().startsWith('{') || text.trimStart().startsWith('[')) {
        const data = JSON.parse(text) as { format?: string; version?: number; messages?: unknown };
        if (data.format !== 'xing-messages' || data.version !== 1 || !Array.isArray(data.messages)) throw new XingError('messages.badBackupFormat');
        if (!data.messages.length) throw new XingError('messages.emptyBackup');
        contents = data.messages.map((item: unknown) => {
            if (!item || typeof item !== 'object' || typeof (item as { dsl?: unknown }).dsl !== 'string') throw new XingError('messages.missingDsl');
            const draft = item as { dsl: string; draftRows?: unknown };
            if (draft.draftRows !== undefined) {
                if (!isDraftRows(draft.draftRows)) throw new XingError('messages.badDraft');
                return { dsl: draft.dsl, draftRows: draft.draftRows };
            }
            return { dsl: validateMessageDsl(draft.dsl, dictionary) };
        });
    } else contents = [{ dsl: validateMessageDsl(text, dictionary) }];
    const now = new Date().toISOString();
    return contents.map(content => ({ id: crypto.randomUUID(), ...content, createdAt: now, updatedAt: now }));
}
