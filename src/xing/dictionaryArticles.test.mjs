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
const { Dictionary } = await import(load(new URL('./dictionary.ts', import.meta.url)));
const { generateDictionaryArticle, inspectDictionaryArticle, dictionaryArticleIndex, DICTIONARY_ARTICLE_TYPES } = await import(load(new URL('./dictionaryArticles.ts', import.meta.url)));
const { canonicalWordName } = await import(load(new URL('./wordNames.ts', import.meta.url)));
const dictionary = new Dictionary(JSON.parse(readFileSync(new URL('../data/words.json', import.meta.url), 'utf8')).map(entry => ({ ...entry, word: canonicalWordName(entry.word), c1: ['s', 'solid'].includes(entry.struct) ? entry.c1 : canonicalWordName(entry.c1), c2: canonicalWordName(entry.c2) })));

test('game dictionary layout: title, type, radicals, blank line, meaning', () => {
    assert.equal(generateDictionaryArticle('bubble', 'noun', dictionary), 'bubble line()\nbubble be noun line()\nbubble de radicial be circle and air line()\n line()\nbubble de symbol');
    assert.match(generateDictionaryArticle('air', 'noun', dictionary), /air be basic radicial/);
    assert.match(generateDictionaryArticle('1e1', 'num', dictionary), /1e1 be basic radicial/);
    assert.match(generateDictionaryArticle('type', 'noun', dictionary), /de and group/);
    for (const { value } of DICTIONARY_ARTICLE_TYPES) {
        for (const glyph of ['air', 'bubble', 'd(head)', 'lr(water head)', 'exp(head 2)']) {
            const inspection = inspectDictionaryArticle(generateDictionaryArticle(glyph, value, dictionary), dictionary);
            assert.ok(inspection.article, `${glyph} / ${value}: ${inspection.warning}`);
            assert.equal(inspection.article.types[0], value);
        }
    }
});
test('only a complete single glyph title triggers recognition; invalid format warns', () => {
    for (const dsl of ['air | line() air', '| air line() air', 'air head line() air', '|', 'lr(head']) assert.equal(inspectDictionaryArticle(dsl, dictionary), null);
    for (const dsl of ['air', 'air line() air be noun', 'air line() unknown_word']) assert.ok(inspectDictionaryArticle(dsl, dictionary).warning);
    const valid = generateDictionaryArticle('lr(water head)', 'noun', dictionary);
    assert.ok(inspectDictionaryArticle(valid.replace('water and head', 'head and water'), dictionary).warning);
    assert.ok(inspectDictionaryArticle(valid.replace(' line()\n line()', ' line()'), dictionary).warning);
    assert.throws(() => generateDictionaryArticle('head |', 'noun', dictionary));
    assert.throws(() => generateDictionaryArticle('head', 'unknown', dictionary));
});
test('latest valid article wins and an invalid article never supplies data', () => {
    const dsl = generateDictionaryArticle('lr(water head)', 'noun', dictionary);
    const index = dictionaryArticleIndex([{ dsl, updatedAt: '1' }, { dsl: dsl.replace('be noun', 'be verb'), updatedAt: '2' }, { dsl: 'lr(water head)', updatedAt: '3' }], dictionary);
    assert.equal(index.size, 1);
    assert.deepEqual([...index.values()][0].types, ['verb']);
});
