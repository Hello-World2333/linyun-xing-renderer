import { BIN_OPS, UN_OPS } from './geometry';
import { modifiersFor } from './dsl';

export type ArgumentKind = 'word' | 'modifier' | 'number' | 'none';
export const DSL_FUNCTIONS = [...BIN_OPS, ...UN_OPS, 'exp', 'line'];
const binary = new Set<string>(BIN_OPS);
const unary = new Set<string>(UN_OPS);

export function functionParameters(name: string): { label: string; kind: ArgumentKind }[] {
    if (name === 'line') return [];
    if (name === 'exp') return [{ label: 'word', kind: 'word' }, { label: 'number', kind: 'number' }];
    if (unary.has(name)) return [{ label: 'word', kind: 'word' }];
    if (binary.has(name)) return [
        { label: 'word', kind: 'word' }, { label: 'word', kind: 'word' },
        ...(modifiersFor(name).length ? [{ label: `[modifier: ${modifiersFor(name).join(' / ')}]`, kind: 'modifier' as const }] : []),
    ];
    return [];
}

export function functionSignature(name: string): string {
    return `${name}(${functionParameters(name).map(parameter => parameter.label).join(' ')})`;
}

interface Frame { name: string; from: number; argument: number }
export interface DslCompletionContext {
    kind: ArgumentKind;
    from: number;
    to: number;
    functionName: boolean;
    call: Frame | null;
}

/** Scan incomplete XCL without requiring a successful parse or a known dictionary word. */
export function dslCompletionContext(text: string, cursor: number): DslCompletionContext {
    const pos = Math.max(0, Math.min(cursor, text.length));
    const stack: Frame[] = [];
    const result = (from = pos, to = pos, functionName = false): DslCompletionContext => {
        const call = stack.at(-1) ?? null;
        return {
            kind: call ? functionParameters(call.name)[call.argument]?.kind ?? 'none' : 'word',
            from, to, functionName, call: call ? { ...call } : null,
        };
    };
    const complete = () => { const frame = stack.at(-1); if (frame) frame.argument++; };
    let index = 0;
    while (index < text.length) {
        if (index >= pos) {
            // At the start of a token, retain its full replacement range.
            if (index > pos || /[\s()]/.test(text[index])) return result();
        }
        const char = text[index];
        if (/\s/.test(char)) { index++; continue; }
        if (char === ')') { stack.pop(); complete(); index++; continue; }
        if (char === '|') {
            if (pos === index) return { ...result(index, index + 1), kind: 'none' };
            complete(); index++; continue;
        }
        const start = index;
        if (/[A-Za-z0-9_.+-]/.test(char)) {
            while (index < text.length && /[A-Za-z0-9_.+-]/.test(text[index])) index++;
            const isCall = text[index] === '(';
            if (pos >= start && pos <= index) return result(start, index, isCall);
            if (isCall) {
                stack.push({ name: text.slice(start, index), from: start, argument: 0 });
                index++;
            } else complete();
        } else index++;
    }
    return result();
}
