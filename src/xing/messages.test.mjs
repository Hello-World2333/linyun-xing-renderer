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
const { messageTitle, validateMessageDsl, importMessages, exportMessages, readMessages, writeMessages } = await import(load(new URL('./messages.ts', import.meta.url)));
const dictionary = new Dictionary(JSON.parse(readFileSync(new URL('../data/words.json', import.meta.url), 'utf8')));
test('title is the first visual Xing line, including multiline expressions', () => {
    const title = messageTitle('lr(head\n think) head line() think', dictionary);
    assert.equal(title.length, 2);
    assert.equal(title[0].kind, 'bin');
    assert.equal(validateMessageDsl('head\nthink line() head', dictionary), 'head think line()\nhead');
    assert.throws(() => validateMessageDsl('| line() head', dictionary), /第一行/);
    assert.throws(() => validateMessageDsl('|', dictionary), /至少/);
});
test('JSON backup round trips and imports create independent ids', () => {
    const first = importMessages('head line() think', dictionary);
    const second = importMessages(exportMessages(first), dictionary);
    assert.equal(second[0].dsl, first[0].dsl);
    assert.notEqual(second[0].id, first[0].id);
    assert.throws(() => importMessages('{"version":2}', dictionary), /不支持/);
    assert.throws(() => importMessages('unknown_word', dictionary));
    assert.throws(() => importMessages('{"format":"xing-messages","version":1,"messages":[{"dsl":"head"},{"dsl":"invalid"}]}', dictionary));
});
test('storage failures propagate and data survives save/load', () => {
    let raw = null;
    const storage = { getItem: () => raw, setItem: (_, value) => { raw = value; } };
    assert.deepEqual(readMessages(storage), []);
    const messages = importMessages('head', dictionary);
    writeMessages(storage, messages);
    assert.deepEqual(readMessages(storage), messages);
    assert.throws(() => writeMessages({ ...storage, setItem() { throw new Error('quota'); } }, messages), /quota/);
    raw = '{}';
    assert.throws(() => readMessages(storage), /格式损坏/);
});
