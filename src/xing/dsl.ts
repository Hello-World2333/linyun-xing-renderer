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
import type { Dictionary } from './dictionary';

/** 句子里的一个节点。 */
export type Node =
    | { kind: 'word'; word: string }
    | { kind: 'blank' }
    | { kind: 'line' }
    | { kind: 'bin'; op: BinOp; a: Node; b: Node; mod?: Modifier; rawMod?: string }
    | { kind: 'un'; op: UnOp; a: Node }
    | { kind: 'exp'; a: Node; power: number };

export class DslError extends Error {
    readonly pos: number;

    constructor(message: string, pos = 0) {
        super(message);
        this.name = 'DslError';
        this.pos = pos;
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

const WORD_RE = /[A-Za-z0-9_.:]+/y;
const NUMBER_RE = /[+-]?\d+(?:\.\d+)?/y;

class Parser {
    private pos = 0;

    constructor(
        private readonly text: string,
        private readonly dict: Dictionary,
    ) {}

    parse(): Node[] {
        const nodes: Node[] = [];
        this.skipSpaces();

        while (this.pos < this.text.length) {
            nodes.push(this.parseExpression());
            this.skipSpaces();
        }

        if (nodes.length === 0) throw new DslError('请输入兴语表达式', 0);
        return nodes;
    }

    private skipSpaces(): void {
        while (this.pos < this.text.length && /\s/.test(this.text[this.pos])) this.pos += 1;
    }

    private parseExpression(): Node {
        const start = this.pos;

        if (this.text[this.pos] === '|') {
            this.pos += 1;
            return { kind: 'blank' };
        }

        WORD_RE.lastIndex = this.pos;
        const match = WORD_RE.exec(this.text);
        if (match === null) {
            throw new DslError(`这里不认识：${JSON.stringify(this.text[this.pos] ?? '')}`, this.pos);
        }

        const name = match[0];
        this.pos += name.length;

        if (this.text[this.pos] === '(') {
            return this.parseCall(name, start);
        }

        const entry = this.dict.get(name);
        if (entry === undefined) {
            throw new DslError(`字库里没有「${name}」`, start);
        }
        return { kind: 'word', word: name };
    }

    private parseCall(name: string, start: number): Node {
        const isBinary = BINARY_FUNCS.has(name);
        const isUnary = UNARY_FUNCS.has(name);

        if (!isBinary && !isUnary && name !== 'exp' && name !== 'line') {
            throw new DslError(`没有叫「${name}」的结构函数`, start);
        }

        this.pos += 1; // 吃掉 '('

        if (name === 'line') {
            this.skipSpaces();
            this.expect(')');
            return { kind: 'line' };
        }

        const args: Node[] = [];
        let power: number | undefined;

        this.skipSpaces();
        while (this.pos < this.text.length && this.text[this.pos] !== ')') {
            if (name === 'exp' && args.length === 1) {
                power = this.parseNumber();
            } else {
                args.push(this.parseExpression());
            }
            this.skipSpaces();
        }
        this.expect(')');

        if (name === 'exp') {
            if (args.length !== 1 || power === undefined) {
                throw new DslError('exp 的写法是 exp(文字 指数)，例如 exp(1 +3)', start);
            }
            return { kind: 'exp', a: args[0], power };
        }

        if (isUnary) {
            if (args.length !== 1) throw new DslError(`${name} 需要 1 个参数`, start);
            return { kind: 'un', op: name as UnOp, a: args[0] };
        }

        // 二进制结构：可能带一个修饰符关键字。
        if (args.length < 2) throw new DslError(`${name} 需要 2 个参数`, start);

        let mod: Modifier | undefined;
        if (args.length === 3) {
            const extra = args[2];
            if (extra.kind !== 'word') {
                throw new DslError(`${name} 的第 3 个参数只能是修饰符关键字`, start);
            }
            const allowed = modifiersFor(name);
            if (!allowed.includes(extra.word as Modifier)) {
                throw new DslError(
                    `${name} 不认识修饰符「${extra.word}」${
                        allowed.length > 0 ? `（可用：${allowed.join(' / ')}）` : ''
                    }`,
                    start,
                );
            }
            mod = extra.word as Modifier;
        } else if (args.length > 3) {
            throw new DslError(`${name} 最多接受 3 个参数`, start);
        }

        return {
            kind: 'bin',
            op: name as BinOp,
            a: args[0],
            b: args[1],
            mod,
        };
    }

    private parseNumber(): number {
        NUMBER_RE.lastIndex = this.pos;
        const match = NUMBER_RE.exec(this.text);
        if (match === null) {
            throw new DslError(`这里应该是一个数字，例如 +3`, this.pos);
        }
        this.pos += match[0].length;
        return Number(match[0]);
    }

    private expect(character: string): void {
        if (this.text[this.pos] !== character) {
            throw new DslError(`缺少「${character}」`, this.pos);
        }
        this.pos += 1;
    }
}

export function parseDsl(text: string, dict: Dictionary): Node[] {
    return new Parser(text, dict).parse();
}

/** 节点 -> DSL 片段。 */
export function nodeToDsl(node: Node): string {
    switch (node.kind) {
        case 'word':
            return node.word;
        case 'blank':
            return '|';
        case 'line':
            return 'line()';
        case 'un':
            return `${node.op}(${nodeToDsl(node.a)})`;
        case 'exp':
            return `exp(${nodeToDsl(node.a)} ${node.power >= 0 ? '+' : ''}${node.power})`;
        case 'bin': {
            const flags = node.rawMod ?? (node.mod === undefined ? '' : MODIFIER_FLAGS[node.mod]);
            const mod = flags === '' ? '' : ` ${node.mod ?? flags}`;
            return `${node.op}(${nodeToDsl(node.a)} ${nodeToDsl(node.b)}${mod})`;
        }
    }
}

export function nodesToDsl(nodes: Node[]): string {
    return nodes.map(nodeToDsl).join(' ');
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
        case 'line':
            throw new DslError('排版标记不能直接渲染');
    }
}

/** 结构键，用于结构化匹配。 */
export function nodeKey(node: Node): string {
    switch (node.kind) {
        case 'word':
            return node.word;
        case 'blank':
            return '|';
        case 'line':
            return 'line';
        case 'un':
            return `${node.op}(${nodeKey(node.a)})`;
        case 'exp':
            return `exp(${nodeKey(node.a)} ${node.power})`;
        case 'bin': {
            const flags = node.rawMod ?? (node.mod === undefined ? '' : MODIFIER_FLAGS[node.mod]);
            return `${node.op}(${nodeKey(node.a)} ${nodeKey(node.b)}${flags === '' ? '' : ` ${flags}`})`;
        }
    }
}

/** 是否是单个字（可以图形化编辑）。 */
export function isSingleGlyph(nodes: Node[]): nodes is [Exclude<Node, { kind: 'blank' | 'line' }>] {
    return nodes.length === 1 && nodes[0].kind !== 'blank' && nodes[0].kind !== 'line';
}

/** 把词典里的一条词展开成可编辑的节点树。 */
export function nodeFromWord(word: string, dict: Dictionary): Node {
    const entry = dict.get(word);
    if (entry === undefined) return { kind: 'word', word };

    if (entry.struct === 'exp') {
        const match = /^:?(.+?)e([+-]?\d+)$/.exec(entry.word);
        if (match) {
            return {
                kind: 'exp',
                a: { kind: 'word', word: match[1] },
                power: Number(match[2]),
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
