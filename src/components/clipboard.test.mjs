import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const modules = new Map();
function load(url) {
    if (modules.has(url.href)) return modules.get(url.href);
    const source = stripTypeScriptTypes(readFileSync(url, 'utf8')).replace(/from\s+(['"])(\.\.?\/[^'"]+)\1/g,
        (_, quote, path) => `from ${JSON.stringify(load(new URL(`${path}.ts`, url)))}`);
    const result = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
    modules.set(url.href, result);
    return result;
}
const { moveClipboardNodes, moveClipboardNode, placeClipboardNodes } = await import(load(new URL('./clipboard.ts', import.meta.url)));
const word = word => ({ kind: 'word', word });
const clip = () => [...'ABCDE'].map(word);
const names = nodes => nodes.map(n => n.word ?? n.kind).join('');
test('clipboard group moves keep count, page order and adjust forward destination', () => {
    assert.equal(names(moveClipboardNodes(clip(), [3, 1, 1], 5)), 'ACEBD');
    assert.equal(names(moveClipboardNodes(clip(), [3, 2], 0)), 'CDABE');
    assert.equal(names(moveClipboardNodes(clip(), [1, 2], 2)), 'ABCDE');
});
test('Ctrl copies clipboard group and leaves source intact', () => {
    const original = clip();
    const next = moveClipboardNodes(original, [1, 0], 5, true);
    assert.equal(names(next), 'ABCDEAB');
    assert.equal(names(original), 'ABCDE');
    assert.notEqual(next[5], original[0]);
});
test('clipboard parameter move takes the selected subtree and preserves siblings', () => {
    const original = [{ kind: 'bin', op: 'lr', a: word('A'), b: word('B') }, word('C')];
    const next = moveClipboardNode(original, { col: 0, path: [1] }, 2);
    assert.equal(next[0].a.word, 'A');
    assert.equal(next[0].b.kind, 'empty');
    assert.equal(next[2].word, 'B');
    assert.equal(original[0].b.word, 'B');
    const copied = moveClipboardNode(original, { col: 0, path: [1] }, 2, [], true);
    assert.equal(copied[0].b.word, 'B');
    assert.equal(copied[2].word, 'B');
});
test('clipboard root moving into later parameter adjusts destination after removal', () => {
    const result = moveClipboardNode([word('A'), { kind: 'un', op: 'd', a: word('B') }], { col: 0, path: [] }, 1, [0]);
    assert.equal(result.length, 1);
    assert.equal(result[0].a.word, 'A');
});
test('clipboard rejects moves into descendants and multi-item parameter replacement', () => {
    const original = [{ kind: 'un', op: 'd', a: word('A') }];
    assert.equal(moveClipboardNode(original, { col: 0, path: [] }, 0, [0]), original);
    assert.equal(placeClipboardNodes(original, [word('B'), word('C')], 0, [0]), original);
});
