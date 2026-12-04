import type { BinOp, Modifier, Shape, UnOp } from './geometry';
import { MODIFIER_FLAGS, compose, exponent, repeat } from './geometry';
import type { Node } from './dsl';
import type { Dictionary } from './dictionary';

/** 拼字台用的节点：比 DSL 的 Node 多一个「空槽」。 */
export type EditorNode =
    | { kind: 'word'; word: string }
    | { kind: 'empty' }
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

/** 拼字台节点 -> DSL 节点；有空槽时返回 null。 */
export function toNode(node: EditorNode): Node | null {
    switch (node.kind) {
        case 'word':
            return { kind: 'word', word: node.word };
        case 'empty':
            return null;
        case 'bin': {
            const a = toNode(node.a);
            const b = toNode(node.b);
            if (a === null || b === null) return null;
            return { kind: 'bin', op: node.op, a, b, mod: node.mod, rawMod: node.rawMod };
        }
        case 'un': {
            const a = toNode(node.a);
            return a === null ? null : { kind: 'un', op: node.op, a };
        }
        case 'exp': {
            const a = toNode(node.a);
            return a === null ? null : { kind: 'exp', a, power: node.power };
        }
    }
}

/** 局部渲染：空槽不画，其它部分照常显示，方便拼字时看进度。 */
export function evalEditor(node: EditorNode, dict: Dictionary): Shape | null {
    switch (node.kind) {
        case 'word':
            return dict.shape(node.word);
        case 'empty':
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
