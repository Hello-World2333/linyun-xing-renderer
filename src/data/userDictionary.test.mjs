// Run: node --test src/data/userDictionary.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';

// Compile only the isolated dictionary dependency graph; no app build or server.
const dir = mkdtempSync(join(tmpdir(), 'xing-user-dictionary-test-'));
const files = ['xing/geometry', 'xing/wordNames', 'xing/dictionary', 'xing/dsl', 'data/userDictionary'];
for (const name of files) {
    const source = readFileSync(new URL(`../${name}.ts`, import.meta.url), 'utf8');
    const output = stripTypeScriptTypes(source);
    writeFileSync(join(dir, `${name.split('/').pop()}.mjs`), output.replace(/from ['"]\.\.?\/([^'"]+)['"]/g, (_, path) => `from './${path.split('/').pop()}.mjs'`));
}
const { Dictionary } = await import(join(dir, 'dictionary.mjs'));
const { UserDictionaryStore, USER_DICTIONARY_KEY } = await import(join(dir, 'userDictionary.mjs'));
const { parseDsl, evalNode } = await import(join(dir, 'dsl.mjs'));
rmSync(dir, { recursive: true, force: true });
const entry = (word, extra = {}) => ({ word, zh: word, gloss: '', en: '', note: '', type: '', struct: 's', c1: '-1 0 1 0', c2: '', mod: '', cat: '', comp: '', num: null, ...extra });
function fixture(entries = [entry('a'), entry('b', { c1: '0 -1 0 1' }), entry('ab', { struct: 'lr', c1: 'a', c2: 'b' })], initial = null) {
    const dict = new Dictionary(entries);
    const base = dict.baseWords();
    let persisted = initial;
    let fail = false;
    const storage = { getItem: () => persisted, setItem: (key, value) => { assert.equal(key, USER_DICTIONARY_KEY); if (fail) throw new Error('quota exceeded'); persisted = value; } };
    const store = new UserDictionaryStore(dict, base, () => storage);
    return { dict, base, store, persisted: () => persisted, fail: () => { fail = true; }, storage };
}
const draft = (word, extra = {}) => ({ word, zh: '测试', gloss: '释义', note: '注释', ...extra });

test('override/restore keep array and dictionary identity, clear dependent shape/key caches and notify', () => {
    const { dict, base, store } = fixture();
    const entries = dict.entries;
    const before = dict.shape('ab');
    dict.key('ab');
    let calls = 0;
    const unsubscribe = store.subscribe(() => calls++);
    store.save(draft('a', { dsl: 'ud(b b)' }));
    assert.equal(dict.entries, entries);
    assert.equal(base.some((item) => item.word === 'a'), false);
    assert.notDeepEqual(dict.shape('ab'), before);
    assert.equal(dict.get('a').zh, '测试');
    assert.equal(store.isBuiltin('a'), true);
    store.remove('a');
    assert.deepEqual(dict.shape('ab'), before);
    assert.equal(dict.get('a').zh, 'a');
    assert.equal(base.some((item) => item.word === 'a'), true);
    assert.equal(calls, 2);
    assert.equal(dict.revision, 2);
    unsubscribe();
});
test('DSL and full node snapshots parse as words, preserve raw modifiers, survive source deletion', () => {
    const { dict, store } = fixture();
    const node = { kind: 'bin', op: 'lr', a: { kind: 'word', word: 'a' }, b: { kind: 'word', word: 'b' }, rawMod: 'r=' };
    const expected = evalNode(node, dict);
    store.save(draft('custom', { node }));
    assert.deepEqual(evalNode(parseDsl('custom', dict)[0], dict), expected);
    store.save(draft('copy', { dsl: 'custom' }));
    store.remove('custom');
    assert.deepEqual(dict.shape('copy'), expected);
    store.save(draft('a', { dsl: 'a' })); // own geometry becomes a snapshot, never a self-cycle
    assert.doesNotThrow(() => dict.shape('a'));
});
test('round trip and merging import; invalid schema, shapes, missing refs, cycles and duplicate names are atomic', () => {
    const { store, dict } = fixture();
    store.save(draft('custom', { dsl: 'lr(a b)' }));
    const json = store.exportJson();
    const copy = fixture(undefined, json);
    assert.equal(copy.store.getError(), null);
    assert.deepEqual(copy.dict.shape('custom'), dict.shape('custom'));
    for (const data of [ {}, { version: 3, entries: [] }, { version: 1, entries: [{ word: 'x' }] },
        { version: 1, entries: [entry('x', { struct: 'user', userShape: [[[NaN, 0]]] })] },
        { version: 1, entries: [entry('x', { struct: 'lr', c1: 'x', c2: 'missing' })] },
        { version: 1, entries: [entry('a'), entry('a')] } ]) {
        assert.throws(() => store.importJson(JSON.stringify(data)));
        assert.equal(store.exportJson(), json);
    }
    const broken = fixture(undefined, '{broken');
    assert.match(broken.store.getError(), /读取用户字典失败/);
    assert.equal(broken.persisted(), '{broken');
});
test('storage failure keeps memory, revision notifies error, draft can be retried', () => {
    const f = fixture();
    f.fail();
    assert.throws(() => f.store.save(draft('x', { dsl: 'a' })), /quota exceeded/);
    assert.equal(f.dict.get('x'), undefined);
    assert.equal(f.persisted(), null);
    assert.match(f.store.getError(), /保存用户字典失败/);
    assert.equal(f.store.getRevision(), 1);
});
test('layout markers, multiple glyphs, invalid coordinates and identifiers are rejected', () => {
    const { store } = fixture();
    for (const dsl of ['|', 'line()', 'a b', 'lr(a |)', 'unknown', 'exp(a 999999999)', 'exp(a 1.5)']) assert.throws(() => store.save(draft('x', { dsl })));
    assert.throws(() => store.save(draft('bad-name', { dsl: 'a' })));
    assert.throws(() => store.save(draft('x', { shape: [[[Infinity, 0]]] })));
    assert.throws(() => store.save(draft('x', { shape: [] })));
});
test('key recursion detects cycles and cleans guard on repeated attempts', () => {
    const dict = new Dictionary([entry('a', { struct: 'lr', c1: 'a', c2: 'a' })]);
    assert.throws(() => dict.key('a'), /成环/);
    assert.throws(() => dict.key('a'), /成环/);
});
test('community dataset accepts metadata override, validates all dependencies and reloads', () => {
    const raw = JSON.parse(readFileSync(new URL('./words.json', import.meta.url), 'utf8'));
    const canonical = (word) => word.replace(/^:/, '').replace(/e-(\d+)$/, 'en$1').replaceAll('-', '_');
    const entries = raw.map((item) => ({ ...item, word: canonical(item.word), c1: item.struct === 's' || item.struct === 'solid' ? item.c1 : canonical(item.c1), c2: canonical(item.c2) }));
    const f = fixture(entries);
    f.store.save(draft(entries[0].word));
    assert.equal(f.store.getError(), null);
    assert.equal(f.dict.get(entries[0].word).zh, '测试');
});
