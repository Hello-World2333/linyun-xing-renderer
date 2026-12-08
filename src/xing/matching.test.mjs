// Run: /home/linhui/.nvm/versions/node/v22.23.4/bin/node --test src/xing/matching.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const modules = new Map();
function load(url) {
    const key = url.href;
    if (modules.has(key)) return modules.get(key);
    const source = stripTypeScriptTypes(readFileSync(url, 'utf8')).replace(
        /from\s+(['"])(\.\.?\/[^'"]+)\1/g,
        (_, quote, path) => `from ${JSON.stringify(load(new URL(`${path}.ts`, url)))}`,
    );
    const result = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
    modules.set(key, result);
    return result;
}
const { Dictionary } = await import(load(new URL('./dictionary.ts', import.meta.url)));
const { parseDsl, evalNode, nodeKey, nodeFromWord } = await import(load(new URL('./dsl.ts', import.meta.url)));
const { makeSignature, similarity } = await import(load(new URL('./signature.ts', import.meta.url)));
const { matchDictionary } = await import(load(new URL('./matching.ts', import.meta.url)));
const { toNode, fromNode } = await import(load(new URL('./editor.ts', import.meta.url)));
const words = JSON.parse(readFileSync(new URL('../data/words.json', import.meta.url), 'utf8'));
const dictionary = new Dictionary(words);
const index = new Map(['blood', 'water', 'wave'].map(word => [word, makeSignature(dictionary.shape(word))]));
const node = dsl => parseDsl(dsl, dictionary)[0];
const match = dsl => {
    const selected = node(dsl);
    return matchDictionary(selected, makeSignature(evalNode(selected, dictionary)), dictionary, index);
};

test('selected blank-containing compositions match by structure without collapsing to visible parts', () => {
    for (const text of ['lr(head |)', 'lr(| head)', 'ud(head d(|))', 'd(|)', 'lr(| |)']) {
        const parsed = node(text);
        const selected = toNode(fromNode(parsed));
        assert.equal(nodeKey(selected, dictionary), nodeKey(parsed, dictionary));
        const signature = makeSignature(evalNode(selected, dictionary));
        const result = matchDictionary(selected, signature, dictionary, index);
        assert.deepEqual(result.exact, [], text);
        assert.notEqual(nodeKey(selected, dictionary), nodeKey(node('head'), dictionary));
        if (evalNode(selected, dictionary).length === 0) {
            assert.equal(signature.ink, 0);
            assert.deepEqual(result.similar, [], text);
        }
    }
    assert.notEqual(nodeKey(node('d(|)'), dictionary), nodeKey(node('lr(| |)'), dictionary));
});

test('tiny wave remains a similar candidate rather than an exact blood match', () => {
    const selected = node('oi(head wave tiny)');
    assert.ok(similarity(makeSignature(evalNode(selected, dictionary)), index.get('blood')) >= 0.995);
    const result = match('oi(head wave tiny)');
    assert.deepEqual(result.exact, []);
    assert.equal(result.similar[0].entry.word, 'blood');
    assert.notEqual(nodeKey(selected, dictionary), nodeKey(node('oi(head water tiny)'), dictionary));
});

test('blood word and correct composition both match exactly', () => {
    for (const dsl of ['blood', 'oi(head water tiny)']) {
        const result = match(dsl);
        assert.equal(result.exact[0].word, 'blood');
        assert.ok(result.similar.every(item => item.entry.word !== 'blood'));
    }
    assert.ok(!match('oi(head water)').exact.some(entry => entry.word === 'blood'));
});

test('dictionary keys agree with fully expanded trees and nested named components', () => {
    for (const entry of words) {
        assert.equal(nodeKey(nodeFromWord(entry.word, dictionary), dictionary), dictionary.key(entry.word), entry.word);
    }
    const named = node('lr(blood water)');
    const expanded = node('lr(oi(head water tiny) water)');
    assert.equal(nodeKey(named, dictionary), nodeKey(expanded, dictionary));
});

test('a selected word takes priority over other entries with the same structure', () => {
    const alias = { ...words.find(entry => entry.word === 'blood'), word: 'blood_alias' };
    const dict = new Dictionary([...words, alias]);
    const selected = { kind: 'word', word: 'blood_alias' };
    const result = matchDictionary(selected, makeSignature(dict.shape('blood_alias')), dict, index);
    assert.equal(result.exact[0].word, 'blood_alias');
    assert.ok(result.exact.some(entry => entry.word === 'blood'));
});
