import type { BinOp, Modifier, Shape, UnOp } from './geometry';
import { MODIFIER_FLAGS, compose, exponent, repeat } from './geometry';
import { nodeToDsl, type Node } from './dsl';
import type { Dictionary } from './dictionary';

/** 拼字台用的节点：比 DSL 的 Node 多一个「空槽」。 */
export type EditorNode =
    | { kind: 'word'; word: string }
    | { kind: 'empty' }
    /** 句子里的换行标记，只出现在顶层。 */
    | { kind: 'line' }
    | { kind: 'bin'; op: BinOp; a: EditorNode; b: EditorNode; mod?: Modifier; rawMod?: string }
    | { kind: 'un'; op: UnOp; a: EditorNode }
    | { kind: 'exp'; a: EditorNode; power: number };

/** DSL 节点 -> 拼字台节点。 */
export function fromNode(node: Node): EditorNode {
    switch (node.kind) {
        case 'word':
            return { kind: 'word', word: node.word };
        case 'bin':
            return {
                kind: 'bin',
                op: node.op,
                a: fromNode(node.a),
                b: fromNode(node.b),
                mod: node.mod,
                rawMod: node.rawMod,
            };
        case 'un':
            return { kind: 'un', op: node.op, a: fromNode(node.a) };
        case 'exp':
            return { kind: 'exp', a: fromNode(node.a), power: node.power };
        default:
            return { kind: 'empty' };
    }
}

/** 拼字台节点 -> DSL 节点；顶层空格不是文字，结构内的空槽是合法参数。 */
export function toNode(node: EditorNode, nested = false): Node | null {
    switch (node.kind) {
        case 'word':
            return { kind: 'word', word: node.word };
        case 'empty':
            return nested ? { kind: 'blank' } : null;
        case 'line':
            return null;
        case 'bin': {
            const a = toNode(node.a, true);
            const b = toNode(node.b, true);
            if (a === null || b === null) return null;
            return { kind: 'bin', op: node.op, a, b, mod: node.mod, rawMod: node.rawMod };
        }
        case 'un': {
            const a = toNode(node.a, true);
            return a === null ? null : { kind: 'un', op: node.op, a };
        }
        case 'exp': {
            const a = toNode(node.a, true);
            return a === null ? null : { kind: 'exp', a, power: node.power };
        }
    }
}

/** 纸面节点写入 XCL；空白参数也是合法的文字参数，必须保留结构。 */
export function editorNodeToDsl(node: EditorNode): string {
    switch (node.kind) {
        case 'empty': return '|';
        case 'line': return 'line()';
        case 'word': return nodeToDsl(node);
        case 'bin': return `${node.op}(${editorNodeToDsl(node.a)} ${editorNodeToDsl(node.b)}${node.mod ? ` ${node.mod}` : ''})`;
        case 'un': return `${node.op}(${editorNodeToDsl(node.a)})`;
        case 'exp': return `exp(${editorNodeToDsl(node.a)} ${node.power >= 0 ? '+' : ''}${node.power})`;
    }
}

/** 局部渲染：空槽不画，其它部分照常显示，方便拼字时看进度。 */
export function evalEditor(node: EditorNode, dict: Dictionary): Shape | null {
    switch (node.kind) {
        case 'word':
            return dict.shape(node.word);
        case 'empty':
        case 'line':
            return null;
        case 'bin': {
            const a = evalEditor(node.a, dict);
            const b = evalEditor(node.b, dict);
            if (a === null) return b;
            if (b === null) return a;
            const flags = node.rawMod ?? (node.mod === undefined ? '' : MODIFIER_FLAGS[node.mod]);
            return compose(a, b, node.op, flags);
        }
        case 'un': {
            const a = evalEditor(node.a, dict);
            return a === null ? null : repeat(a, node.op);
        }
        case 'exp': {
            const a = evalEditor(node.a, dict);
            return a === null ? null : exponent(a, node.power);
        }
    }
}

/** 按路径替换节点。路径 0/1 分别对应 bin 的 a/b，un/exp 只有 0。 */
export function updateAt(
    root: EditorNode,
    path: number[],
    fn: (node: EditorNode) => EditorNode,
): EditorNode {
    if (path.length === 0) return fn(root);

    const [index, ...rest] = path;

    if (root.kind === 'bin') {
        if (index === 0) return { ...root, a: updateAt(root.a, rest, fn) };
        return { ...root, b: updateAt(root.b, rest, fn) };
    }

    if (root.kind === 'un' || root.kind === 'exp') {
        return { ...root, a: updateAt(root.a, rest, fn) };
    }

    return root;
}

/** 读取路径上的节点。 */
export function nodeAt(root: EditorNode, path: number[]): EditorNode {
    let current = root;
    for (const index of path) {
        if (current.kind === 'bin') current = index === 0 ? current.a : current.b;
        else if (current.kind === 'un' || current.kind === 'exp') current = current.a;
        else break;
    }
    return current;
}

/* ================================================================== *
 * 整句
 * ================================================================== */

/** 纸面 = 一串格子；line 是换行标记，empty 是空格子（DSL 里写作 `|`）。 */
export type EditorSentence = EditorNode[];

export function sentenceToDsl(cells: EditorSentence): string {
    const parts = cells.map(editorNodeToDsl);
    return parts.join(' ');
}

export function sentenceFromNodes(nodes: Node[]): EditorSentence {
    return nodes.map((node) => {
        if (node.kind === 'line') return { kind: 'line' } as EditorNode;
        if (node.kind === 'blank') return { kind: 'empty' } as EditorNode;
        return fromNode(node);
    });
}

/** 按换行标记切成多行，保留全局下标。 */
export function splitRows(cells: EditorSentence): { node: EditorNode; index: number }[][] {
    const rows: { node: EditorNode; index: number }[][] = [[]];
    cells.forEach((node, index) => {
        if (node.kind === 'line') rows.push([]);
        else rows[rows.length - 1].push({ node, index });
    });
    return rows;
}
