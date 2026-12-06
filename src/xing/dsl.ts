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

const WORD_RE = /[A-Za-z0-9_.]+/y;
const NUMBER_RE = /[+-]?\d+(?:\.\d+)?/y;

class Parser {
    private pos = 0;
    private readonly text: string;
    private readonly dict: Dictionary;

    constructor(text: string, dict: Dictionary) {
        this.text = text;
        this.dict = dict;
    }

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
            throw new DslError(`未预期的符号：${JSON.stringify(this.text[this.pos] ?? '')}`, this.pos);
        }

        const name = match[0];
        this.pos += name.length;

        if (this.text[this.pos] === '(') {
            return this.parseCall(name, start);
        }

        const entry = this.dict.get(name);
        if (entry === undefined) {
            throw new DslError(`未找到文字：${name}`, start);
        }
        return { kind: 'word', word: name };
    }

    private parseCall(name: string, start: number): Node {
        const isBinary = BINARY_FUNCS.has(name);
        const isUnary = UNARY_FUNCS.has(name);

        if (!isBinary && !isUnary && name !== 'exp' && name !== 'line') {
            throw new DslError(`未知的结构函数：${name}`, start);
        }

        this.pos += 1; // 吃掉 '('
        this.skipSpaces();

        if (name === 'line') {
            this.expect(')');
            return { kind: 'line' };
        }

        if (name === 'exp') {
            const base = this.parseExpression();
            this.skipSpaces();
            const power = this.parseNumber();
            this.skipSpaces();
            this.expect(')');
            return { kind: 'exp', a: base, power };
        }

        if (isUnary) {
            const child = this.parseExpression();
            this.skipSpaces();
            this.expect(')');
            return { kind: 'un', op: name as UnOp, a: child };
        }

        const a = this.parseExpression();
        this.skipSpaces();
        const b = this.parseExpression();
        this.skipSpaces();

        let mod: Modifier | undefined;

        if (this.text[this.pos] !== ')') {
            const keyword = this.readKeyword();
            const allowed = modifiersFor(name);
            if (!allowed.includes(keyword as Modifier)) {
                throw new DslError(
                    `未知修饰符：${keyword}${
                        allowed.length > 0 ? `（可选：${allowed.join(' / ')}）` : ''
                    }`,
                    start,
                );
            }
            mod = keyword as Modifier;
            this.skipSpaces();
        }

        this.expect(')');
        return { kind: 'bin', op: name as BinOp, a, b, mod };
    }

    private readKeyword(): string {
        const start = this.pos;
        while (this.pos < this.text.length && /[a-z]/.test(this.text[this.pos])) this.pos += 1;
        if (this.pos === start) {
            throw new DslError('需要修饰符', start);
        }
        return this.text.slice(start, this.pos);
    }

    private parseNumber(): number {
        NUMBER_RE.lastIndex = this.pos;
        const match = NUMBER_RE.exec(this.text);
        if (match === null) {
            throw new DslError(`需要数字`, this.pos);
        }
        this.pos += match[0].length;
        return Number(match[0]);
    }

    private expect(character: string): void {
        if (this.text[this.pos] !== character) {
            throw new DslError(`缺少"${character}"`, this.pos);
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
        case 'line':
            throw new DslError('排版标记不能直接渲染');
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

/** 是否是单个字（可以图形化编辑）。 */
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
