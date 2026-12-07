import { test } from 'node:test';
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
const { editorNodeToDsl, sentenceToDsl, fromNode } = await import(load(new URL('./editor.ts', import.meta.url)));
const { parseDsl } = await import(load(new URL('./dsl.ts', import.meta.url)));
const dict = { get: (word) => word === 'head' ? { word } : undefined };
test('paper edits preserve every structure and blank argument in XCL', () => {
    for (const dsl of ['lr(head |)', 'ud(| d(|))', 'exp(| -2)', 'lr(| | eq)']) {
        const nodes = parseDsl(dsl, dict);
        assert.equal(editorNodeToDsl(fromNode(nodes[0])), dsl);
        assert.deepEqual(parseDsl(sentenceToDsl(nodes.map(fromNode)), dict), nodes);
    }
    assert.equal(sentenceToDsl([{ kind: 'empty' }, { kind: 'line' }, { kind: 'un', op: 'd', a: { kind: 'empty' } }]), '| line() d(|)');
});
