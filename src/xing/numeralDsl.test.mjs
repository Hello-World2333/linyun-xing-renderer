// Run: Node >=22.23.4 --test src/xing/numeralDsl.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const modules = new Map();
function load(url) {
  if (modules.has(url.href)) return modules.get(url.href);
  const source = stripTypeScriptTypes(readFileSync(url, 'utf8')).replace(
    /from\s+(['"])(\.\.?\/[^'"]+)\1/g,
    (_, quote, path) => `from ${JSON.stringify(load(new URL(path.endsWith('.ts') ? path : `${path}.ts`, url)))}`,
  );
  const result = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
  modules.set(url.href, result);
  return result;
}
const { formatNumeralDsl } = await import(load(new URL('./numeralDsl.ts', import.meta.url)));
const { parseNumeral, rational, convertUnit } = await import(load(new URL('./units.ts', import.meta.url)));
const { Dictionary } = await import(load(new URL('./dictionary.ts', import.meta.url)));
const { parseDsl, evalNode } = await import(load(new URL('./dsl.ts', import.meta.url)));
const { canonicalWordName } = await import(load(new URL('./wordNames.ts', import.meta.url)));
// Match src/data/index.ts normalization of the game's raw dictionary keys.
const dictionary = new Dictionary(JSON.parse(readFileSync(new URL('../data/words.json', import.meta.url), 'utf8')).map(entry => ({
  ...entry, word: canonicalWordName(entry.word),
  c1: entry.struct === 's' || entry.struct === 'solid' ? entry.c1 : canonicalWordName(entry.c1),
  c2: canonicalWordName(entry.c2),
})));
const format = (text, base = 10, limit = 160) => formatNumeralDsl(parseNumeral(text, base), limit);

test('descending nonzero terms, signed fractions, and zero follow ToBase7', () => {
  for (const [input, expected] of [['0', '0'], ['-0', '0'], ['8', '1e1 1'], ['50', '1e2 1'], ['-50', 'negative 1e2 1']]) {
    assert.equal(format(input).text, expected);
    assert.equal(format(input).kind, 'exact');
  }
  assert.equal(format('-10.02', 7).text, 'negative 1e1 2en2');
  assert.equal(format('0.001', 7).text, '1en3');
});

test('cycles retain all digits and omitted-zero prefixes use documented division', () => {
  assert.equal(format('0.5').text, '0 loop 3');
  assert.equal(format('1.5').text, '1 loop 3');
  assert.equal(format('0.1(02)', 7).text, '1en1 loop 0 2');
  const result = format('0.0(3)', 7);
  assert.equal(result.text, '1 divide 2e1');
  assert.equal(result.kind, 'exact');
});

test('scientific thresholds and carry match game two-digit rounding at next digit >=4', () => {
  assert.equal(format('2400').text, '6e3 6e2 6e1 6');
  assert.equal(format('2401').text, '1 exp7 4');
  assert.equal(format('0.0001', 7).text, '1 exp7 negative 4');
  assert.equal(format('399').text, '1e3 1e2 1e1');
  // Explicitly force scientific output through the precision limit.
  assert.equal(format('1.234', 7, 1).text, '1 2en1 exp7 0');
  assert.equal(format('1.244', 7, 1).text, '1 3en1 exp7 0');
  assert.equal(format('6.664', 7, 1).text, '1 exp7 1');
  assert.equal(format('6.664', 7, 1).kind, 'approximate');
});

test('large integers stay exact before deliberate scientific rounding and exponents use valid DSL', () => {
  const power = rational(7n ** 50n);
  assert.equal(formatNumeralDsl(power).text, '1 exp7 1e2 1');
  assert.equal(formatNumeralDsl(power).kind, 'exact');
  assert.equal(formatNumeralDsl(rational(7n ** 50n + 1n)).kind, 'approximate');
  assert.throws(() => formatNumeralDsl(power, 0));
});

test('generated DSL parses and renders against the real dictionary, including exact unit conversion', () => {
  const outputs = [formatNumeralDsl(convertUnit(parseNumeral('1.596', 10), 'm', 'human-to-xing'))];
  for (const text of ['-50', '0.5', '2401', '0.000001', '90071992547409931234567890']) outputs.push(format(text));
  for (const text of ['0.0(3)', '0.1(02)', '1.244', '6.664']) outputs.push(format(text, 7, 2));
  for (const output of outputs) {
    const nodes = parseDsl(output.text, dictionary);
    assert.ok(nodes.length > 0, output.text);
    for (const node of nodes) assert.ok(evalNode(node, dictionary).length > 0, output.text);
  }
  assert.equal(outputs[0].text, '1');
});
