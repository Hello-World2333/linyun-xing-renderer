import { updateAt, type EditorNode } from '../xing/editor';

const cloneNode = (node: EditorNode): EditorNode => structuredClone(node);
function nodeAtPath(root: EditorNode, path: number[]): EditorNode | null {
    let node = root;
    for (const index of path) {
        if (node.kind === 'bin' && (index === 0 || index === 1)) node = index === 0 ? node.a : node.b;
        else if ((node.kind === 'un' || node.kind === 'exp') && index === 0) node = node.a;
        else return null;
    }
    return node;
}

/** Root drops insert before the destination; parameter drops replace that parameter. */
export function placeClipboardNodes(clip: EditorNode[], nodes: EditorNode[], index = clip.length, path: number[] = []): EditorNode[] {
    const next = [...clip];
    if (path.length) {
        if (!next[index] || nodes.length !== 1) return clip;
        next[index] = updateAt(next[index], path, () => nodes[0]);
    } else next.splice(index, 0, ...nodes);
    return next;
}

export function moveClipboardNodes(clip: EditorNode[], indices: number[], index = clip.length, copy = false): EditorNode[] {
    const sources = [...new Set(indices)].filter(i => Number.isInteger(i) && clip[i] !== undefined).sort((a, b) => a - b);
    if (!sources.length) return clip;
    const nodes = sources.map(i => copy ? cloneNode(clip[i]) : clip[i]);
    const selected = new Set(sources);
    const next = copy ? [...clip] : clip.filter((_, i) => !selected.has(i));
    const destination = index - (copy ? 0 : sources.filter(i => i < index).length);
    next.splice(destination, 0, ...nodes);
    return next;
}

export function moveClipboardNode(clip: EditorNode[], source: { col: number; path: number[] }, index = clip.length, path: number[] = [], copy = false): EditorNode[] {
    const root = clip[source.col];
    if (!root) return clip;
    const node = nodeAtPath(root, source.path);
    if (!node) return clip;
    if (!path.length && !source.path.length) return moveClipboardNodes(clip, [source.col], index, copy);
    if (!copy && source.col === index && path.length) {
        // A node cannot be moved into itself or one of its descendants.
        if (source.path.every((part, i) => path[i] === part)) return clip;
        // Nor can a child overwrite its own ancestor during a move.
        if (path.every((part, i) => source.path[i] === part)) return clip;
    }
    let next = [...clip];
    let destination = index;
    if (!copy) {
        if (!source.path.length) {
            next.splice(source.col, 1);
            if (source.col < destination) destination -= 1;
        } else next[source.col] = updateAt(root, source.path, () => ({ kind: 'empty' }));
    }
    return placeClipboardNodes(next, [cloneNode(node)], destination, path);
}
