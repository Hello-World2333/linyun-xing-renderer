import type { EditorNode } from '../xing/editor';

export interface CellAddress { row: number; col: number }
export interface CellBatch {
    cells: CellAddress[];
    from?: 'board' | 'clip';
    copy?: boolean;
}

/** Deduplicate in page order, independently of the order cells were clicked. */
export function orderedCells(cells: readonly CellAddress[]): CellAddress[] {
    const unique = new Map<string, CellAddress>();
    for (const { row, col } of cells) {
        if (Number.isInteger(row) && row >= 0 && Number.isInteger(col) && col >= 0)
            unique.set(`${row}:${col}`, { row, col });
    }
    return [...unique.values()].sort((a, b) => a.row - b.row || a.col - b.col);
}

export function resolveCellBatch(rows: EditorNode[][], clip: EditorNode[], batch: CellBatch): EditorNode[] {
    return orderedCells(batch.cells).flatMap(({ row, col }) => {
        const node = batch.from === 'clip' ? clip[col] : rows[row]?.[col];
        return node === undefined ? [] : [node];
    });
}

/** Remove sources simultaneously, so earlier removals cannot shift later addresses. */
export function takeCellBatch(rows: EditorNode[][], batch: CellBatch) {
    const nodes = resolveCellBatch(rows, [], batch);
    if (batch.from === 'clip' || batch.copy) return { rows: rows.map((row) => [...row]), nodes };
    const keys = new Set(orderedCells(batch.cells).map(({ row, col }) => `${row}:${col}`));
    const next = rows.flatMap((row, r) => {
        const remaining = row.filter((_, c) => !keys.has(`${r}:${c}`));
        return remaining.length || !row.length ? [remaining] : [];
    });
    return { rows: next.length ? next : [[{ kind: 'empty' } as EditorNode]], nodes };
}

/** Target coordinates refer to the original grid, before source cells/rows are removed.
 * Omit index to insert a new row at that original row boundary.
 */
export function moveCellBatch(
    rows: EditorNode[][],
    batch: CellBatch,
    target: { row: number; index?: number },
    clone: (node: EditorNode) => EditorNode,
    clip: EditorNode[] = [],
) {
    const cells = orderedCells(batch.cells).filter(({ row, col }) =>
        (batch.from === 'clip' ? clip[col] : rows[row]?.[col]) !== undefined);
    const moving = batch.from !== 'clip' && !batch.copy;
    const nodes = resolveCellBatch(rows, clip, { ...batch, cells }).map((node) => moving ? node : clone(node));
    if (!nodes.length) return { rows, cells: [] as CellAddress[], selection: null };
    const keys = new Set(moving ? cells.map(({ row, col }) => `${row}:${col}`) : []);
    const lines = rows.map((row, r) => ({ original: r, nodes: row.filter((_, c) => !keys.has(`${r}:${c}`)) }));
    let row: number;
    let index: number;
    if (target.index === undefined) {
        const kept = lines.filter((line) => line.nodes.length > 0 || !rows[line.original]?.length);
        row = kept.filter((line) => line.original < target.row).length;
        kept.splice(row, 0, { original: -1, nodes });
        index = 0;
        return {
            rows: kept.map((line) => line.nodes),
            cells: nodes.map((_, col) => ({ row, col })),
            selection: { row, col: 0, path: [] as number[] },
        };
    }
    const originalRow = Math.max(0, Math.min(target.row, Math.max(0, rows.length - 1)));
    const originalIndex = Math.max(0, Math.min(target.index, rows[originalRow]?.length ?? 0));
    index = originalIndex - (moving ? cells.filter((cell) => cell.row === originalRow && cell.col < originalIndex).length : 0);
    if (!lines.length) lines.push({ original: 0, nodes: [] });
    lines[originalRow].nodes.splice(index, 0, ...nodes);
    const kept = lines.filter((line) => line.nodes.length > 0 || !rows[line.original]?.length);
    row = kept.findIndex((line) => line.original === originalRow);
    return {
        rows: kept.map((line) => line.nodes),
        cells: nodes.map((_, offset) => ({ row, col: index + offset })),
        selection: { row, col: index, path: [] as number[] },
    };
}

export function isNativeCopyTarget(target: EventTarget | null): boolean {
    return target instanceof Element && !!target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), .cm-editor');
}
