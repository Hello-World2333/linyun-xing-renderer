import {
    BIN_OPS,
    MODIFIER_FLAGS,
    UN_OPS,
    compose,
    exponent,
    repeat,
    type BinOp,
    type Modifier,
    type Shape,
    type UnOp,
} from './geometry';
import { parseExpWord, type Dictionary } from './dictionary';
import { canonicalWordName } from './wordNames';
import { zhText, type MessageArg, type MessageKey, type MessageParams } from '../i18n/catalog';

/** 句子里的一个节点。 */
export type Node =
    | { kind: 'word'; word: string }
    | { kind: 'blank' }
    | { kind: 'line' }
    | { kind: 'bin'; op: BinOp; a: Node; b: Node; mod?: Modifier; rawMod?: string }
    | { kind: 'un'; op: UnOp; a: Node }
    | { kind: 'exp'; a: Node; power: number };

/** UTF-16 半开区间 [pos, end)；缺失内容定位在插入点（零宽区间）。 */
export interface DslDiagnostic {
    /** 中文文案（默认语言）；界面按当前语言用 key/params 重新渲染。 */
    message: string;
    key: MessageKey;
    params?: MessageParams;
    pos: number;
    end: number;
}

export interface DslParseResult {
    /** 仅包含完整、合法的顶层表达式，错误表达式不会用占位节点替代。 */
    nodes: Node[];
    errors: DslDiagnostic[];
}

export class DslError extends Error {
    readonly key: MessageKey;
    readonly params?: MessageParams;
    readonly pos: number;
    readonly end: number;
    readonly errors: readonly DslDiagnostic[];

    constructor(key: MessageKey, params?: MessageParams, pos = 0, end = pos, errors?: readonly DslDiagnostic[]) {
        super(zhText(key, params));
        this.name = 'DslError';
        this.key = key;
        this.params = params;
        this.pos = pos;
        this.end = end;
        this.errors = errors ?? [params === undefined
            ? { message: this.message, key, pos, end }
            : { message: this.message, key, params, pos, end }];
    }

    /** 把任意异常包成 DslError；已经有译文键的错误保留原文案。 */
    static wrap(error: unknown): DslError {
        if (error instanceof DslError) return error;
        const key = typeof error === 'object' && error !== null && typeof (error as { key?: unknown }).key === 'string'
            ? (error as { key: MessageKey }).key
            : 'dsl.unknownError';
        const params = typeof error === 'object' && error !== null && (error as { key?: unknown }).key !== undefined
            ? (error as { params?: MessageParams }).params
            : { message: error instanceof Error ? error.message : String(error) };
        return new DslError(key, params, 0, 0);
    }
}

const SPLIT_MODIFIERS: Modifier[] = ['eq', 'first', 'second', 'spaced', 'tight', 'tighter'];
const INNER_MODIFIERS: Modifier[] = ['more', 'less', 'tiny'];

const BINARY_FUNCS = new Set<string>(BIN_OPS);
const UNARY_FUNCS = new Set<string>(UN_OPS);

/** 每个函数接受的修饰符。 */
export function modifiersFor(fn: string): Modifier[] {
    if (fn === 'lr' || fn === 'ud') return SPLIT_MODIFIERS;
    if (BINARY_FUNCS.has(fn)) return fn === 'over' ? [] : INNER_MODIFIERS;
    return [];
}

const WORD_RE = /[A-Za-z0-9_.]+/y;
const NUMBER_RE = /[+-]?\d+(?:\.\d+)?/y;

class Parser {
    private pos = 0;
    private readonly text: string;
    private readonly dict: Dictionary;
    private readonly errors: DslDiagnostic[] = [];

    constructor(text: string, dict: Dictionary) {
        this.text = text;
        this.dict = dict;
    }

    parse(): DslParseResult {
        const nodes: Node[] = [];
        this.skipSpaces();
        while (this.pos < this.text.length) {
            const count = this.errors.length;
            const node = this.parseExpression(0);
            if (node !== null && this.errors.length === count) nodes.push(node);
            this.skipSpaces();
        }
        if (nodes.length === 0 && this.errors.length === 0) {
            this.report('dsl.emptyInput', undefined, 0, this.text.length);
        }
        // 外层缺失括号可能在内层诊断之后才被发现，始终按源码位置返回。
        this.errors.sort((a, b) => a.pos - b.pos || a.end - b.end);
        return { nodes, errors: this.errors };
    }

    private report(key: MessageKey, params?: MessageParams, pos = this.pos, end = pos): void {
        const message = zhText(key, params);
        this.errors.push(params === undefined ? { message, key, pos, end } : { message, key, params, pos, end });
    }

    private skipSpaces(): void {
        while (this.pos < this.text.length && /\s/.test(this.text[this.pos])) this.pos += 1;
    }

    private parseExpression(depth: number): Node | null {
        const start = this.pos;
        if (this.text[this.pos] === '|') {
            this.pos += 1;
            return { kind: 'blank' };
        }
        WORD_RE.lastIndex = this.pos;
        const match = WORD_RE.exec(this.text);
        if (match === null) {
            const symbol = String.fromCodePoint(this.text.codePointAt(this.pos)!);
            this.pos += symbol.length;
            this.report('dsl.unexpectedSymbol', { symbol: JSON.stringify(symbol) }, start, this.pos);
            return null;
        }
        const name = match[0];
        this.pos += name.length;
        if (this.text[this.pos] === '(') return this.parseCall(name, start, depth);
        if (this.dict.get(name) === undefined) {
            this.report('dsl.unknownWord', { name }, start, this.pos);
            return null;
        }
        return { kind: 'word', word: name };
    }

    private received(pos = this.pos, end = pos): MessageArg {
        if (pos >= this.text.length) return { key: 'dsl.endOfInput' };
        return JSON.stringify(this.text.slice(pos, end > pos ? end : pos + 1));
    }

    private signature(name: string): string {
        if (name === 'line') return 'line()';
        if (name === 'exp') return 'exp(word number)';
        if (UNARY_FUNCS.has(name)) return `${name}(word)`;
        const allowed = modifiersFor(name);
        return `${name}(word word${allowed.length > 0 ? ` [modifier: ${allowed.join(' / ')}]` : ''})`;
    }

    private parseCall(name: string, start: number, depth: number): Node | null {
        const isBinary = BINARY_FUNCS.has(name);
        const isUnary = UNARY_FUNCS.has(name);
        if (!isBinary && !isUnary && name !== 'exp' && name !== 'line') {
            this.report('dsl.unknownFunction', { name }, start, this.pos);
            this.skipCall();
            return null;
        }
        const errorCount = this.errors.length;
        this.pos += 1; // '('
        this.skipSpaces();
        const signature = this.signature(name);
        const args: Node[] = [];
        const wordCount = isBinary ? 2 : name === 'line' ? 0 : 1;
        for (let i = 0; i < wordCount; i += 1) {
            if (this.atCallEnd()) {
                this.report('dsl.argNeedsWord', { name, index: i + 1, received: this.received(), signature });
                break;
            }
            const child = this.parseExpression(depth + 1);
            if (child !== null) args.push(child);
            this.skipSpaces();
        }
        let power = 0;
        if (name === 'exp') {
            if (this.atCallEnd()) {
                this.report('dsl.expNeedsNumber', { received: this.received(), signature });
            } else {
                const numberStart = this.pos;
                NUMBER_RE.lastIndex = this.pos;
                const match = NUMBER_RE.exec(this.text);
                if (match !== null && /[\s)]|^$/.test(this.text[this.pos + match[0].length] ?? '')) {
                    this.pos += match[0].length;
                    power = Number(match[0]);
                    if (!Number.isFinite(power)) this.report('dsl.expNeedsFinite', { signature }, numberStart, this.pos);
                } else {
                    this.skipArgument();
                    this.report('dsl.expNeedsNumber', { received: this.received(numberStart, this.pos), signature }, numberStart, this.pos);
                }
                this.skipSpaces();
            }
        }
        let mod: Modifier | undefined;
        const allowed = modifiersFor(name);
        if (isBinary && allowed.length > 0 && !this.atCallEnd()) {
            const modStart = this.pos;
            this.skipArgument();
            const keyword = this.text.slice(modStart, this.pos);
            if (allowed.includes(keyword as Modifier)) mod = keyword as Modifier;
            else this.report('dsl.unknownModifier', { allowed: allowed.join(' / '), keyword, signature }, modStart, this.pos);
            this.skipSpaces();
        }
        while (!this.atCallEnd()) {
            const extraStart = this.pos;
            this.skipArgument();
            this.report('dsl.extraArgument', { name, received: this.received(extraStart, this.pos), signature }, extraStart, this.pos);
            this.skipSpaces();
        }
        if (this.text[this.pos] === ')') this.pos += 1;
        else this.report('dsl.missingParen', { name, signature });
        if (name === 'line' && depth > 0) {
            this.report('dsl.lineTopLevelOnly', undefined, start, this.pos);
        }
        if (this.errors.length !== errorCount) return null;
        if (name === 'line') return { kind: 'line' };
        if (name === 'exp') return { kind: 'exp', a: args[0], power };
        if (isUnary) return { kind: 'un', op: name as UnOp, a: args[0] };
        return { kind: 'bin', op: name as BinOp, a: args[0], b: args[1], mod };
    }

    private atCallEnd(): boolean {
        return this.pos >= this.text.length || this.text[this.pos] === ')';
    }

    /** 未知函数整段跳过；内部括号不会被误认成外层结束。 */
    private skipCall(): void {
        let depth = 0;
        do {
            const character = this.text[this.pos++];
            if (character === '(') depth += 1;
            if (character === ')') depth -= 1;
        } while (this.pos < this.text.length && depth > 0);
    }

    /** 恢复到当前参数末尾，保留外层的右括号。 */
    private skipArgument(): void {
        while (this.pos < this.text.length && !/[\s)]/.test(this.text[this.pos])) {
            if (this.text[this.pos] === '(') {
                this.skipCall();
                return;
            }
            this.pos += 1;
        }
    }
}

/** 容错解析；调用方应先检查 errors，再决定是否使用部分合法节点。 */

export function parseDslResult(text: string, dict: Dictionary): DslParseResult {
    return new Parser(text, dict).parse();
}

export function parseDsl(text: string, dict: Dictionary): Node[] {
    const result = parseDslResult(text, dict);
    const first = result.errors[0];
    if (first !== undefined) throw new DslError(first.key, first.params, first.pos, first.end, result.errors);
    return result.nodes;
}

/** 节点 -> DSL 片段。 */
export function nodeToDsl(node: Node): string {
    switch (node.kind) {
        case 'word':
            return canonicalWordName(node.word);
        case 'blank':
            return '|';
        case 'line':
            return 'line()';
        case 'un':
            return `${node.op}(${nodeToDsl(node.a)})`;
        case 'exp':
            return `exp(${nodeToDsl(node.a)} ${node.power >= 0 ? '+' : ''}${node.power})`;
        case 'bin': {
            // 组合修饰符（如 "r="）只在渲染时生效，DSL 里无法表达，所以不写出来。
            const mod = node.mod === undefined ? '' : ` ${node.mod}`;
            return `${node.op}(${nodeToDsl(node.a)} ${nodeToDsl(node.b)}${mod})`;
        }
    }
}

export function nodesToDsl(nodes: Node[]): string {
    return nodes.map((node, index) => nodeToDsl(node) + (index === nodes.length - 1 ? '' : node.kind === 'line' ? '\n' : ' ')).join('');
}

/** 求值：把一个节点渲染成字形。 */
export function evalNode(node: Node, dict: Dictionary): Shape {
    switch (node.kind) {
        case 'word':
            return dict.shape(node.word);
        case 'bin': {
            const flags = node.rawMod ?? (node.mod === undefined ? '' : MODIFIER_FLAGS[node.mod]);
            return compose(evalNode(node.a, dict), evalNode(node.b, dict), node.op, flags);
        }
        case 'un':
            return repeat(evalNode(node.a, dict), node.op);
        case 'exp':
            return exponent(evalNode(node.a, dict), node.power);
        case 'blank':
            return [];
        case 'line':
            throw new DslError('dsl.layoutNotRenderable');
    }
}

/** 结构键；传入字典时递归展开词条，使词名与其构件表达式一致。 */
export function nodeKey(node: Node, dict?: Dictionary): string {
    switch (node.kind) {
        case 'word':
            return dict ? dict.key(node.word) : canonicalWordName(node.word);
        case 'blank':
            return '|';
        case 'line':
            return 'line';
        case 'un':
            return `${node.op}(${nodeKey(node.a, dict)})`;
        case 'exp':
            return `exp(${nodeKey(node.a, dict)} ${node.power})`;
        case 'bin': {
            const flags = node.rawMod ?? (node.mod === undefined ? '' : MODIFIER_FLAGS[node.mod]);
            return `${node.op}(${nodeKey(node.a, dict)} ${nodeKey(node.b, dict)}${flags === '' ? '' : ` ${flags}`})`;
        }
    }
}

/** 是否是单个完整文字；结构内可含空槽，顶层空格与换行不算文字。 */
export function isSingleGlyph(nodes: Node[]): nodes is [Exclude<Node, { kind: 'blank' | 'line' }>] {
    return nodes.length === 1 && nodes[0].kind !== 'blank' && nodes[0].kind !== 'line';
}

/** 把词典里的一条词展开成可编辑的节点树。 */
export function nodeFromWord(word: string, dict: Dictionary): Node {
    const entry = dict.get(word);
    if (entry === undefined) return { kind: 'word', word };

    if (entry.struct === 'exp') {
        const parsed = parseExpWord(entry.word);
        if (parsed) {
            return {
                kind: 'exp',
                a: { kind: 'word', word: parsed.base },
                power: parsed.power,
            };
        }
        return { kind: 'word', word };
    }

    if ((BIN_OPS as string[]).includes(entry.struct)) {
        const mod = Object.entries(MODIFIER_FLAGS).find(([, flag]) => flag === entry.mod)?.[0] as
            | Modifier
            | undefined;
        return {
            kind: 'bin',
            op: entry.struct as BinOp,
            a: nodeFromWord(entry.c1, dict),
            b: nodeFromWord(entry.c2, dict),
            mod,
            rawMod: entry.mod === '' ? undefined : entry.mod,
        };
    }

    if ((UN_OPS as string[]).includes(entry.struct)) {
        return {
            kind: 'un',
            op: entry.struct as UnOp,
            a: nodeFromWord(entry.c1, dict),
        };
    }

    return { kind: 'word', word };
}
