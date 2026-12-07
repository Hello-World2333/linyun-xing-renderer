// Run: /home/linhui/.nvm/versions/node/v22.23.4/bin/node --test src/xing/search.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const source = stripTypeScriptTypes(readFileSync(new URL('./search.ts', import.meta.url), 'utf8'));
const { searchWords } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const words = JSON.parse(readFileSync(new URL('../data/words.json', import.meta.url), 'utf8'));
const entry = (word, zh, extra = {}) => ({ word, zh, en: '', gloss: '', cat: '', ...extra });

test('actual 到 name ranks to first, including against exact local notes', () => {
    assert.equal(words.find(({ word }) => word === 'to').zh, '到（终点标记）');
    for (const notes of [{}, { find: '到', water: '到这里' }]) {
        const hits = searchWords('到', words, notes);
        assert.equal(hits[0].entry.word, 'to');
        assert.ok(hits.findIndex(({ entry }) => entry.word === 'find') > 0);
    }
});

test('common Chinese names outrank definitions and local notes', () => {
    for (const [query, expected] of [
        ['水', 'water'], ['人', 'person'], ['一', '1'], ['不', 'no'],
        ['从', 'from'], ['的', 'de'], ['猫', 'cat'],
    ]) {
        assert.equal(searchWords(query, words, { find: query })[0].entry.word, expected, query);
    }
    const entries = [
        entry('note', '其他'),
        entry('definition', '别的', { gloss: '水' }),
        entry('water', '水'),
    ];
    assert.equal(searchWords('水', entries, { note: '水' })[0].entry.word, 'water');
});

test('parenthetical explanations do not prevent short-name exact matching', () => {
    for (const zh of ['到（终点标记）', '到(终点标记)', '到【终点标记】', '到[终点标记]']) {
        const entries = [entry('short', '到达'), entry('to', zh), entry('notes', '注释')];
        assert.equal(searchWords(' 到 ', entries, { notes: '到' })[0].entry.word, 'to', zh);
        assert.equal(searchWords('终点', entries)[0].entry.word, 'to', zh);
        assert.equal(searchWords(zh, entries)[0].entry.word, 'to', zh);
    }
});

test('English word exact match stays first and is case insensitive', () => {
    assert.equal(searchWords('to', words)[0].entry.word, 'to');
    assert.equal(searchWords(' TO ', words, { find: 'to' })[0].entry.word, 'to');
    const entries = [entry('other', 'to'), entry('to', '到（终点标记）')];
    assert.equal(searchWords('to', entries, { other: 'to' })[0].entry.word, 'to');
});

test('prefix, substring, fuzzy subsequence and notes remain searchable', () => {
    const entries = [entry('axbycz', '其他'), entry('middle-abc', '其他'), entry('abcde', '其他')];
    assert.deepEqual(searchWords('abc', entries).map(({ entry }) => entry.word), ['abcde', 'middle-abc', 'axbycz']);
    assert.deepEqual(searchWords('azc', entries), []);
    assert.equal(searchWords('自己的叫法', entries, { axbycz: '自己的叫法' })[0].entry.word, 'axbycz');
    assert.deepEqual(searchWords('  ', entries).map(({ entry }) => entry.word), ['abcde', 'axbycz', 'middle-abc']);
});

test('multi-word queries match across fields and local/community notes, requiring every term', () => {
    const entries = [
        entry('water', '水', { en: 'flowing liquid', cat: '自然', note: 'community river' }),
        entry('flow', '流', { en: 'flowing' }),
    ];
    for (const query of ['water 自然', '自然 liquid', '水 flowing', 'river 水', 'water 自己', '自然  flowing\t水']) {
        assert.deepEqual(searchWords(query, entries, { water: '自己叫法' }).map(hit => hit.entry.word), ['water'], query);
    }
    assert.deepEqual(searchWords('water missing', entries), []);
    assert.equal(searchWords('flowing liquid', entries)[0].entry.word, 'water');
});

test('normalization covers width, case, combining accents, and whitespace without changing DSL names', () => {
    const entries = [entry('cafe', '咖啡', { en: 'Café au lait' }), entry('1en1', '数字')];
    for (const query of ['ＣＡＦＥ', 'café', 'cafe\u0301', '  ＣＡＦÉ\tAU\n LAIT  ']) {
        assert.equal(searchWords(query, entries)[0].entry.word, 'cafe', query);
    }
    assert.equal(searchWords('１ｅｎ１', entries)[0].entry.word, '1en1');
    assert.equal(searchWords('ｃａｆｅ', entries, { '1en1': 'cafe' })[0].entry.word, 'cafe');
});

test('bounded Latin typo correction handles replacement, omission, insertion and transposition', () => {
    const entries = [entry('water', '水'), entry('elephant', '象'), entry('note', '备注')];
    for (const query of ['watre', 'wster', 'wter', 'waterr']) {
        assert.ok(searchWords(query, entries).some(hit => hit.entry.word === 'water'), query);
    }
    assert.ok(searchWords('elaphent', entries).some(hit => hit.entry.word === 'elephant'));
    assert.ok(searchWords('rivsr', entries, { note: 'river' }).some(hit => hit.entry.word === 'note'));
    assert.equal(searchWords('water', entries, { note: 'watre' })[0].entry.word, 'water');
    assert.deepEqual(searchWords('wat', [entry('cat', '猫')]), []);
    assert.deepEqual(searchWords('木', [entry('water', '水')]), []);
    assert.deepEqual(searchWords('zzzz', entries), []);
});
