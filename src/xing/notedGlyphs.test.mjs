import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const searchSource = stripTypeScriptTypes(readFileSync(new URL('./search.ts', import.meta.url), 'utf8'));
const searchUrl = `data:text/javascript;base64,${Buffer.from(searchSource).toString('base64')}`;
// Search works on already validated glyphs; parsing/evaluation are outside this test's scope.
const source = stripTypeScriptTypes(readFileSync(new URL('./notedGlyphs.ts', import.meta.url), 'utf8'))
    .replace(/^import .*;\n/gm, '');
const moduleSource = `import { searchWords } from ${JSON.stringify(searchUrl)};\n${source}`;
const { searchNotedGlyphs, searchGlyphs } = await import(`data:text/javascript;base64,${Buffer.from(moduleSource).toString('base64')}`);
const { searchWords } = await import(searchUrl);
const glyphs = [
    { key: 'lr(water head)', dsl: 'lr(water head)', note: 'Café 河流' },
    { key: 'd(head)', dsl: 'd(head)', note: '另一个字形' },
];

test('noted glyphs share normalization, cross-field terms and typo recall with ordinary entries', () => {
    const entries = glyphs.map(glyph => ({ word: glyph.key, zh: glyph.note, en: glyph.dsl }));
    const notes = Object.fromEntries(glyphs.map(glyph => [glyph.key, glyph.note]));
    for (const query of ['ＣＡＦＥ', 'cafe\u0301 河流', '河流 water', '河流 watre', 'lr(water head)', 'zzzz', '河流 missing']) {
        const found = searchNotedGlyphs(query, glyphs);
        assert.deepEqual(found.map(item => item.key), searchWords(query, entries, notes).map(hit => hit.entry.word), query);
        if (!['zzzz', '河流 missing'].includes(query)) assert.equal(found[0], glyphs[0], query);
        else assert.deepEqual(found, []);
    }
    assert.equal(searchNotedGlyphs('  ', glyphs), glyphs);
});


const entry = (word, zh, extra = {}) => ({ word, zh, en: '', note: '', gloss: '', ...extra });
const keyOf = hit => hit.kind === 'word' ? hit.entry.word : hit.glyph.key;

test('mixed results rank exact noted labels before weaker dictionary matches', () => {
    const entries = [entry('riverbed', '河床'), entry('other', '其他', { gloss: '河流' })];
    const hits = searchGlyphs('河流', entries, glyphs);
    assert.equal(hits[0].kind, 'noted');
    assert.equal(hits[0].glyph, glyphs[0]);
    assert.ok(hits.every((hit, index) => index === 0 || hits[index - 1].score >= hit.score));
    assert.ok(hits.some(hit => hit.kind === 'word'));
    assert.equal(searchGlyphs('other', entries, glyphs)[0].entry.word, 'other');
});

test('mixed results can alternate kinds according to shared scores', () => {
    const entries = [entry('river', '河'), entry('riverbank', '岸')];
    const noted = [{ key: 'd(head)', dsl: 'd(head)', note: 'river' }];
    const hits = searchGlyphs('river', entries, noted);
    assert.deepEqual(hits.map(hit => hit.kind), ['word', 'noted', 'word']);
    assert.deepEqual(hits.map(keyOf), ['river', 'd(head)', 'riverbank']);
});

test('category sources and per-kind caps retain relevance order and both kinds', () => {
    const entries = Array.from({ length: 205 }, (_, i) => entry(`river${i}`, '其他'));
    const noted = Array.from({ length: 205 }, (_, i) => ({ key: `d(head${i})`, dsl: `d(head${i})`, note: 'river' }));
    const full = searchGlyphs('river', entries, noted);
    for (const limit of [40, 200]) {
        const hits = searchGlyphs('river', entries, noted, {}, limit);
        assert.equal(hits.filter(hit => hit.kind === 'word').length, limit);
        assert.equal(hits.filter(hit => hit.kind === 'noted').length, limit);
        assert.deepEqual(hits.map(keyOf), full.filter(hit =>
            full.filter(other => other.kind === hit.kind).indexOf(hit) < limit).map(keyOf));
    }
    assert.ok(searchGlyphs('river', entries, []).every(hit => hit.kind === 'word'));
    assert.ok(searchGlyphs('river', [], noted).every(hit => hit.kind === 'noted'));
    assert.equal(searchGlyphs('river', entries, noted, {}, 0).length, 0);
});

// Load the real DSL and validation for completion tests, without bundler JSON imports.
const modules = new Map();
function load(url) {
    if (modules.has(url.href)) return modules.get(url.href);
    const text = stripTypeScriptTypes(readFileSync(url, 'utf8')).replace(
        /from\s+(['"])(\.\.?\/[^'"]+)\1/g,
        (_, quote, path) => `from ${JSON.stringify(load(new URL(`${path}.ts`, url)))}`,
    );
    const result = `data:text/javascript;base64,${Buffer.from(text).toString('base64')}`;
    modules.set(url.href, result);
    return result;
}
const { Dictionary } = await import(load(new URL('./dictionary.ts', import.meta.url)));
const words = JSON.parse(readFileSync(new URL('../data/words.json', import.meta.url), 'utf8'));
const dictionary = new Dictionary(words);
const dsl = await import(load(new URL('./dsl.ts', import.meta.url)));
const validation = await import(load(new URL('./glyphValidation.ts', import.meta.url)));
const realModule = new Function('dictionary', 'searchWords', 'parseDsl', 'isSingleGlyph', 'nodeToDsl', 'nodeFromWord', 'evaluateUserNode',
    `${source.replace(/export /g, '')}; return { getNoteCompletions, getNotedGlyphs };`)(dictionary, searchWords, dsl.parseDsl, dsl.isSingleGlyph, dsl.nodeToDsl, dsl.nodeFromWord, validation.evaluateUserNode);

test('saved complete XCL with blanks remains searchable and reusable, including empty compositions', () => {
    const expressions = ['lr(head |)', 'lr(| head)', 'ud(head d(|))', 'd(|)', 'lr(| |)', 'exp(d(|) +2)'];
    const notes = Object.fromEntries(expressions.map((text, i) => [text, `slot_${i} 空槽文字`]));
    Object.assign(notes, { '|': 'standalone_blank', 'line()': 'line', 'head water': 'multiple', 'lr(head)': 'incomplete' });
    // Exercise the same JSON persistence used for local notes and exported/imported notes.
    const saved = JSON.parse(JSON.stringify(notes));
    const found = realModule.getNotedGlyphs(saved);
    assert.deepEqual(found.map(glyph => glyph.key), expressions);
    for (const [i, glyph] of found.entries()) {
        assert.equal(glyph.dsl, expressions[i]);
        assert.deepEqual(glyph.shape, dsl.evalNode(glyph.node, dictionary));
        assert.equal(searchNotedGlyphs(`slot_${i}`, found)[0], glyph);
        assert.equal(searchNotedGlyphs(glyph.dsl, found)[0], glyph);
        assert.deepEqual(dsl.parseDsl(glyph.dsl, dictionary), [glyph.node]);
    }
    assert.deepEqual(found.slice(3, 5).map(glyph => glyph.shape), [[], []]);
    assert.ok(found[5].shape.length > 0, 'exponent marks remain visible even with a blank base');
    assert.deepEqual(realModule.getNoteCompletions(saved).map(item => item.dsl), expressions);
});

test('blank support preserves strict shape and node resource validation', () => {
    assert.throws(() => validation.validateUserShape([]));
    assert.throws(() => validation.validateUserShape([[]]));
    assert.throws(() => validation.validateUserShape([[[Infinity, 0]]]));
    assert.throws(() => validation.evaluateUserNode({ kind: 'blank' }, dictionary));
    assert.throws(() => validation.evaluateUserNode({ kind: 'un', op: 'd', a: { kind: 'line' } }, dictionary));
    assert.throws(() => validation.evaluateUserNode(dsl.parseDsl('exp(| +65)', dictionary)[0], dictionary), /指数/);
    assert.throws(() => validation.evaluateUserNode(dsl.parseDsl('exp(head +1.5)', dictionary)[0], dictionary), /指数/);
    let large = dsl.parseDsl('lr(head |)', dictionary)[0];
    for (let i = 0; i < 8; i += 1) large = { kind: 'un', op: 'q', a: large };
    assert.throws(() => validation.evaluateUserNode(large, dictionary), /2048|过多/);
    let deep = { kind: 'blank' };
    for (let i = 0; i < 65; i += 1) deep = { kind: 'un', op: 'd', a: deep };
    assert.throws(() => validation.evaluateUserNode(deep, dictionary), /嵌套过深/);
});

test('note completions use whole whitespace tokens and full DSL without registering identifiers', () => {
    const notes = {
        'lr(water head)': 'river River_2 v1.0 河流 bad-name hello, 中文foo river\talias\nlast',
        blood: 'blood_alias',
        'unknown()': 'invalid',
        '|': 'blank',
        'water head': 'multiple',
    };
    const size = dictionary.byWord.size;
    const completions = realModule.getNoteCompletions(notes);
    assert.deepEqual(completions.map(item => item.label), ['river', 'River_2', 'v1.0', 'alias', 'last', 'blood_alias']);
    assert.ok(completions.slice(0, 5).every(item => item.dsl === 'lr(water head)' && item.note === notes['lr(water head)']));
    assert.equal(completions.at(-1).dsl, dsl.nodeToDsl(dsl.nodeFromWord('blood', dictionary)));
    assert.notEqual(completions.at(-1).dsl, 'blood');
    assert.equal(dictionary.byWord.size, size);
    assert.equal(dictionary.get('blood_alias'), undefined);
});
