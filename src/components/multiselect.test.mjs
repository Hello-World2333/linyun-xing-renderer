import test from 'node:test';
import assert from 'node:assert/strict';
import { orderedCells, resolveCellBatch, takeCellBatch, moveCellBatch } from './multiselect.ts';

const grid = (...lines) => lines.map((line) => [...line].map((word) => ({ kind: 'word', word })));
const words = (rows) => rows.map((row) => row.map((node) => node.word ?? '_').join(''));
const clone = (node) => structuredClone(node);
const batch = (...cells) => ({ cells: cells.map(([row, col]) => ({ row, col })) });

test('selection is deduplicated and sorted in paper order', () => {
    assert.deepEqual(orderedCells([{ row: 1, col: 0 }, { row: 0, col: 2 }, { row: 1, col: 0 }]), [{ row: 0, col: 2 }, { row: 1, col: 0 }]);
});
test('same-row forward insertion adjusts for every removed source before the slot', () => {
    const result = moveCellBatch(grid('ABCDE'), batch([0, 3], [0, 1]), { row: 0, index: 5 }, clone);
    assert.deepEqual(words(result.rows), ['ACEBD']);
    assert.deepEqual(result.cells, [{ row: 0, col: 3 }, { row: 0, col: 4 }]);
});
test('same-row backwards insertion and insertion inside selected range preserve order', () => {
    assert.deepEqual(words(moveCellBatch(grid('ABCDE'), batch([0, 3], [0, 2]), { row: 0, index: 0 }, clone).rows), ['CDABE']);
    assert.deepEqual(words(moveCellBatch(grid('ABCDE'), batch([0, 2], [0, 1]), { row: 0, index: 2 }, clone).rows), ['ABCDE']);
});
test('cross-row move removes emptied sources and remaps target row', () => {
    const result = moveCellBatch(grid('AB', 'CD', 'EF'), batch([1, 0], [0, 1], [0, 0]), { row: 2, index: 1 }, clone);
    assert.deepEqual(words(result.rows), ['D', 'EABCF']);
    assert.deepEqual(result.selection, { row: 1, col: 1, path: [] });
});
test('moving whole target row keeps the destination and no placeholders', () => {
    assert.deepEqual(words(moveCellBatch(grid('AB'), batch([0, 1], [0, 0]), { row: 0, index: 1 }, clone).rows), ['AB']);
});
test('new-row insertion uses original row boundary after removing sources', () => {
    assert.deepEqual(words(moveCellBatch(grid('AB', 'CD', 'EF'), batch([0, 0], [0, 1]), { row: 2 }, clone).rows), ['CD', 'AB', 'EF']);
});
test('copy clones group and leaves source cells untouched', () => {
    const rows = grid('AB', 'CD');
    const result = moveCellBatch(rows, { ...batch([1, 1], [0, 0]), copy: true }, { row: 0, index: 1 }, clone);
    assert.deepEqual(words(result.rows), ['AADB', 'CD']);
    assert.notEqual(result.rows[0][1], rows[0][0]);
    assert.deepEqual(words(rows), ['AB', 'CD']);
});
test('clipboard copy inserts cloned cells in index order', () => {
    const clip = grid('XY')[0];
    const result = moveCellBatch(grid('AB'), { ...batch([0, 1], [0, 0]), from: 'clip' }, { row: 0, index: 2 }, clone, clip);
    assert.deepEqual(words(result.rows), ['ABXY']);
    assert.notEqual(result.rows[0][2], clip[0]);
});
test('simultaneous deletion skips invalid refs, preserves explicit empty rows and leaves a valid board', () => {
    const source = grid('AB', '', 'CD');
    const selected = batch([2, 1], [0, 1], [0, 0], [9, 9]);
    assert.deepEqual(resolveCellBatch(source, [], selected).map((node) => node.word), ['A', 'B', 'D']);
    assert.deepEqual(words(takeCellBatch(source, selected).rows), ['', 'C']);
    assert.deepEqual(words(takeCellBatch(grid('A'), batch([0, 0])).rows), ['_']);
});
