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
const { searchNotedGlyphs } = await import(`data:text/javascript;base64,${Buffer.from(moduleSource).toString('base64')}`);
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
