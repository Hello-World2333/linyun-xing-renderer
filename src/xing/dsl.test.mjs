// Run: Node >=22.23.4 --test src/xing/dsl.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const modules = new Map();
function load(url) {
    if (modules.has(url.href)) return modules.get(url.href);
    const source = stripTypeScriptTypes(readFileSync(url, 'utf8')).replace(
        /from\s+(['"])(\.\.?\/[^'"]+)\1/g,
        (_, quote, path) => `from ${JSON.stringify(load(new URL(`${path}.ts`, url)))}`,
    );
    const result = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
    modules.set(url.href, result);
    return result;
}
const { parseDsl, parseDslResult, DslError, evalNode, nodesToDsl, modifiersFor, isSingleGlyph } = await import(load(new URL('./dsl.ts', import.meta.url)));
const { BIN_OPS, UN_OPS } = await import(load(new URL('./geometry.ts', import.meta.url)));
const dictionary = {
    get: word => ['head', 'think'].includes(word) ? { word } : undefined,
    shape: () => [[[0, 0], [1, 1]]],
};
const errors = text => parseDslResult(text, dictionary).errors;

test('a complete glyph may contain blank arguments but top-level layout is excluded', () => {
    for (const text of ['head', 'lr(head |)', 'd(|)', 'lr(| |)', 'exp(d(|) +2)']) {
        assert.equal(isSingleGlyph(parseDsl(text, dictionary)), true, text);
    }
    for (const text of ['|', 'line()', 'head |', 'head think']) {
        assert.equal(isSingleGlyph(parseDsl(text, dictionary)), false, text);
    }
    assert.equal(isSingleGlyph([]), false);
});

test('collects distinct unknown words with exact ranges while preserving valid nodes', () => {
    const text = 'missing head absent think';
    const result = parseDslResult(text, dictionary);
    // 诊断现在带翻译键，这里只比对文案与区间；错误码另有断言覆盖。
    assert.deepEqual(result.errors.map(({ message, pos, end }) => ({ message, pos, end })), [
        { message: '未找到文字：missing', pos: 0, end: 7 },
        { message: '未找到文字：absent', pos: 13, end: 19 },
    ]);
    assert.deepEqual(result.errors.map(({ key }) => key), ['dsl.unknownWord', 'dsl.unknownWord']);
    assert.deepEqual(result.nodes, [{ kind: 'word', word: 'head' }, { kind: 'word', word: 'think' }]);
    assert.throws(() => parseDsl(text, dictionary), error => {
        assert.ok(error instanceof DslError);
        assert.equal(error.message, result.errors[0].message);
        assert.equal(error.pos, 0);
        assert.equal(error.end, 7);
        assert.deepEqual(error.errors, result.errors);
        return true;
    });
    assert.deepEqual(new DslError('dsl.emptyInput', undefined, 4).errors,
        [{ message: '请输入兴语表达式', key: 'dsl.emptyInput', pos: 4, end: 4 }]);
});

test('line is legal only at the top level and nested errors do not mask sibling errors', () => {
    for (const text of ['d(line())', 'lr(line() head)', 'exp(line() 2)', 'lr(head d(line()))']) {
        const found = errors(text);
        assert.equal(found.length, 1, text);
        assert.equal(found[0].message, 'line 函数只能在顶层使用');
        assert.equal(text.slice(found[0].pos, found[0].end), 'line()');
    }
    const text = 'lr(line() absent) missing d(line()) head';
    assert.deepEqual(errors(text).map(error => error.message), [
        'line 函数只能在顶层使用', '未找到文字：absent', '未找到文字：missing', 'line 函数只能在顶层使用',
    ]);
    assert.deepEqual(parseDslResult(text, dictionary).nodes, [{ kind: 'word', word: 'head' }]);
    assert.deepEqual(parseDsl('line() head line() think', dictionary).map(node => node.kind), ['line', 'word', 'line', 'word']);
});

test('known function schemas distinguish required words, numbers and optional modifiers', () => {
    const cases = [
        ['d()', /第 1 个参数需要文字表达式.*d\(word\)/],
        ['lr(head)', /第 2 个参数需要文字表达式.*lr\(word word \[modifier:/],
        ['exp(head)', /第 2 个参数需要数字.*exp\(word number\)/],
        ['exp(head think)', /第 2 个参数需要数字/],
        ['exp(head 2oops)', /第 2 个参数需要数字/],
        ['line(head)', /多余参数.*line\(\)/],
        ['d(head think)', /多余参数.*d\(word\)/],
        ['over(head think eq)', /多余参数.*over\(word word\)/],
        ['lr(head think more)', /需要右括号或可选修饰符（eq.*得到未知修饰符：more/],
        ['oi(head think eq)', /需要右括号或可选修饰符（more.*得到未知修饰符：eq/],
    ];
    for (const [text, expected] of cases) {
        const found = errors(text);
        assert.equal(found.length, 1, text);
        assert.match(found[0].message, expected, text);
        assert.doesNotMatch(found[0].message, /需要修饰符|必须.*modifier/);
    }
    assert.equal('exp(head think)'.slice(errors('exp(head think)')[0].pos, errors('exp(head think)')[0].end), 'think');
    assert.equal('lr(head think more)'.slice(errors('lr(head think more)')[0].pos, errors('lr(head think more)')[0].end), 'more');
});

test('missing parentheses use insertion ranges and do not invent mandatory modifiers', () => {
    for (const text of ['lr(head think', 'over(head think', 'd(head', 'exp(head +2']) {
        const found = errors(text);
        assert.equal(found.length, 1, text);
        assert.match(found[0].message, /缺少"\)"/);
        assert.equal(found[0].pos, text.length);
        assert.equal(found[0].end, text.length);
        assert.doesNotMatch(found[0].message, /需要修饰符/);
    }
    assert.equal(errors('lr(d(head').filter(error => error.message.includes('缺少')).length, 2);
    assert.deepEqual(errors('lr(absent missing)').map(error => error.message), ['未找到文字：absent', '未找到文字：missing']);
});

test('recovery skips unknown balanced calls, stray delimiters and bad arguments without losing later expressions', () => {
    const result = parseDslResult('mystery(d(head)) absent ) d(head think) head', dictionary);
    assert.equal(result.errors.length, 4);
    assert.match(result.errors[0].message, /未知的结构函数：mystery/);
    assert.deepEqual(result.nodes, [{ kind: 'word', word: 'head' }]);
    assert.deepEqual(parseDslResult('d(lr(absent missing)) think', dictionary).nodes, [{ kind: 'word', word: 'think' }]);
    assert.equal(errors('exp(head ' + '9'.repeat(400) + ')').length, 1);
});

test('ranges stay within source and use UTF-16 offsets, including emoji and whitespace', () => {
    const text = '😀 head\nabsent';
    const found = errors(text);
    assert.deepEqual(found.map(({ pos, end }) => [pos, end]), [[0, 2], [8, 14]]);
    for (const source of ['', '  ', 'lr(', 'exp()', 'lr(head @)', 'unknown(', ')', 'lr(d(line()) absent)']) {
        const found = errors(source);
        assert.ok(found.length > 0, source);
        for (const { pos, end } of found) assert.ok(0 <= pos && pos <= end && end <= source.length, source);
    }
});

test('valid functions, all supported modifiers and blank word arguments retain parse and evaluation behavior', () => {
    for (const name of BIN_OPS) {
        for (const modifier of ['', ...modifiersFor(name)]) {
            const text = `${name}(| head${modifier ? ` ${modifier}` : ''})`;
            const nodes = parseDsl(text, dictionary);
            assert.equal(nodes[0].a.kind, 'blank');
            assert.equal(nodesToDsl(nodes), text);
            assert.ok(evalNode(nodes[0], dictionary).flat(2).every(Number.isFinite), text);
        }
        assert.deepEqual(evalNode(parseDsl(`${name}(| |)`, dictionary)[0], dictionary), []);
    }
    for (const name of UN_OPS) assert.deepEqual(evalNode(parseDsl(`${name}(|)`, dictionary)[0], dictionary), []);
    assert.ok(evalNode(parseDsl('exp(| -1.5)', dictionary)[0], dictionary).flat(2).every(Number.isFinite));
    assert.deepEqual(evalNode(parseDsl('|', dictionary)[0], dictionary), []);
    assert.throws(() => evalNode(parseDsl('line()', dictionary)[0], dictionary), DslError);
    assert.equal(nodesToDsl(parseDsl('head\nline()\nexp(d(think) +2.5)', dictionary)), 'head line()\nexp(d(think) +2.5)');
});
