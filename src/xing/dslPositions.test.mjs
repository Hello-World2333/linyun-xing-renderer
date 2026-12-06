// Run: node --test src/xing/dslPositions.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const source = stripTypeScriptTypes(readFileSync(new URL('./dslPositions.ts', import.meta.url), 'utf8'));
const { dslCellSpans, dslCellAt } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const snippets = (text) => dslCellSpans(text).map(({ from, to, row, col }) => [text.slice(from, to), row, col]);
test('adjacent blank, word and function expressions have independent spans', () => {
    assert.deepEqual(snippets('head|head'), [['head', 0, 0], ['|', 0, 1], ['head', 0, 2]]);
    assert.deepEqual(snippets('d(head)head||lr(head head)'), [['d(head)', 0, 0], ['head', 0, 1], ['|', 0, 2], ['|', 0, 3], ['lr(head head)', 0, 4]]);
});
test('line() changes row even when adjacent; nested calls and whitespace stay in one span', () => {
    assert.deepEqual(snippets('head line( )head|line()lr( d(head)\n head eq) '), [['head', 0, 0], ['head', 1, 0], ['|', 1, 1], ['lr( d(head)\n head eq)', 2, 0]]);
});
test('cursor at adjacency boundary selects next expression and end selects last', () => {
    assert.deepEqual(dslCellAt('head|head', 4), { row: 0, col: 1 });
    assert.deepEqual(dslCellAt('head|head', 5), { row: 0, col: 2 });
    assert.deepEqual(dslCellAt('head|head', 9), { row: 0, col: 2 });
    assert.equal(dslCellAt('', 0), null);
    assert.deepEqual(dslCellAt('head think', 4), { row: 0, col: 0 });
});
test('identifier punctuation and malformed input always progress', () => {
    assert.deepEqual(snippets('meter_1 1en1 a.b'), [['meter_1', 0, 0], ['1en1', 0, 1], ['a.b', 0, 2]]);
    assert.deepEqual(snippets('?head'), [['?', 0, 0], ['head', 0, 1]]);
    assert.deepEqual(snippets('lr(head'), [['lr(head', 0, 0]]);
});
