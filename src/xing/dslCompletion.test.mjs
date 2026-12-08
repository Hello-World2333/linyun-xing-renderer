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
const { dslCompletionContext: context, functionSignature } = await import(load(new URL('./dslCompletion.ts', import.meta.url)));
function at(marked) {
    const pos = marked.indexOf('^');
    return context(marked.replace('^', ''), pos);
}
test('completion distinguishes word, modifier and numeric arguments even in unfinished calls', () => {
    for (const source of ['^', 'lr(^)', 'lr(head ^)', 'lr(head he^ad)', 'lr(| ^)', 'lr(head oi(^))']) {
        assert.equal(at(source).kind, 'word', source);
    }
    for (const source of ['lr(head head ^)', 'lr(head head e^q)', 'oi(d(head) lr(| head) t^iny)', 'ud(head| ^)']) {
        assert.equal(at(source).kind, 'modifier', source);
    }
    for (const source of ['exp(head ^)', 'exp(lr(head |) -^2)', 'exp(head +2^)']) {
        assert.equal(at(source).kind, 'number', source);
    }
    for (const source of ['line(^)', 'd(head ^)', 'over(head head ^)', 'lr(head head eq ^)']) {
        assert.equal(at(source).kind, 'none', source);
    }
});
test('cursor movement replaces a complete token and tracks the nearest active function', () => {
    const slot = at('lr(head head ti^ght)');
    assert.equal('lr(head head tight)'.slice(slot.from, slot.to), 'tight');
    assert.equal(slot.call.name, 'lr');
    assert.equal(slot.call.argument, 2);
    assert.equal(at('lr(d(he^ad) head)').call.name, 'd');
    assert.equal(at('lr(d(head)^ head)').call.argument, 1);
    assert.equal(at('lr(d(head) head)^').call, null);
    assert.equal(at('l^r(head head)').functionName, true);
    assert.equal(at('lr(|^ head)').call.argument, 1);
    assert.equal(at('lr(^| head)').kind, 'none');
});
test('schemas match XCL function parameters and accepted modifiers', () => {
    assert.equal(functionSignature('exp'), 'exp(word number)');
    assert.equal(functionSignature('line'), 'line()');
    assert.equal(functionSignature('d'), 'd(word)');
    assert.equal(functionSignature('over'), 'over(word word)');
    assert.match(functionSignature('lr'), /modifier: eq \/ first/);
    assert.equal(functionSignature('oi'), 'oi(word word [modifier: more / less / tiny])');
});
