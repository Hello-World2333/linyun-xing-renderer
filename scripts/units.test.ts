import assert from 'node:assert/strict';
import test from 'node:test';
import { convertUnit, formatNumeral, parseNumeral, rational, UNIT_DEFINITIONS } from '../src/xing/units.ts';

// Run with Node 22.23.4: node --experimental-strip-types --test scripts/units.test.ts
const decimal = (text: string) => parseNumeral(text, 10);

test('large integers, signs and decimal fractions never pass through floating point', () => {
  const value = decimal('-90071992547409931234567890.1234567890123456789');
  const seven = formatNumeral(value, 7, 250);
  assert.equal(seven.kind, 'approximate');
  assert.deepEqual(decimal(formatNumeral(value, 10).text), value);
  assert.equal(formatNumeral(decimal('49'), 7).text, '100');
  assert.equal(formatNumeral(parseNumeral('-12.34', 7), 10).exactFraction, '-466/49');
  assert.equal(formatNumeral(decimal('-0'), 7).text, '0');
});

test('repeating output and repeating input are exact, including non-reduced finite prefixes', () => {
  assert.equal(formatNumeral(decimal('0.5'), 7).text, '0.(3)');
  assert.deepEqual(parseNumeral('0.(3)', 7), decimal('0.5'));
  assert.deepEqual(decimal('0.5(3)'), rational(8n, 15n));
  assert.deepEqual(decimal('1.2(34)'), rational(611n, 495n));
  assert.deepEqual(decimal('-0.(9)'), rational(-1n));
  assert.equal(formatNumeral(rational(1n, 6n), 10).text, '0.1(6)');
  assert.equal(formatNumeral(rational(1n, 7n), 10, 6).kind, 'repeating');
  assert.equal(formatNumeral(rational(1n, 8n), 10, 3).kind, 'finite');
});

test('truncation marks approximation and keeps the exact signed fraction', () => {
  assert.deepEqual(formatNumeral(rational(-1n, 97n), 10, 4), {
    text: '-0.0103…', kind: 'approximate', exactFraction: '-1/97', fractionalDigits: 4,
  });
  assert.equal(formatNumeral(rational(-1n, 97n), 10, 1).text, '-0.0…');
});

test('bad digits and incomplete input fail with useful messages', () => {
  for (const text of ['', '-', '.', '1e3', '1,000', 'NaN', '1/2', '1.()', '1(2)']) {
    assert.throws(() => parseNumeral(text, 10));
  }
  assert.throws(() => parseNumeral('7', 7), /0–6/);
  assert.throws(() => parseNumeral('0.1(8)', 7), /0–6/);
  assert.throws(() => parseNumeral('1'.repeat(2049), 10), /2048/);
  assert.throws(() => formatNumeral(rational(1n), 7, 0));
  assert.throws(() => rational(1n, 0n));
  assert.throws(() => convertUnit(rational(1n), 'unknown', 'human-to-xing'));
});

test('base conversions round-trip exact finite and repeating rational representations', () => {
  for (let n = -20; n <= 20; n++) {
    for (let d = 1; d <= 30; d++) {
      const value = rational(BigInt(n), BigInt(d));
      for (const base of [7, 10] as const) {
        const formatted = formatNumeral(value, base, 200);
        assert.notEqual(formatted.kind, 'approximate');
        assert.deepEqual(parseNumeral(formatted.text, base), value);
      }
    }
  }
});

test('game constants: length, mass, density, temperature and short-time ladder', () => {
  assert.deepEqual(convertUnit(decimal('1.596'), 'm', 'human-to-xing'), rational(1n));
  assert.deepEqual(convertUnit(decimal('0.64'), 's', 'human-to-xing'), rational(1n));
  assert.deepEqual(convertUnit(decimal('31.36'), 'ss', 'human-to-xing'), rational(1n));
  assert.deepEqual(convertUnit(rational(1n), 'sss', 'xing-to-human'), rational(2401n * 16n, 25n * 3600n));
  assert.deepEqual(convertUnit(rational(1n), 'ssss', 'xing-to-human'), rational(117649n * 16n, 25n * 86400n));
  // 1 alien kg = 1.596^3 / 0.343 human kg (not 0.343 kg).
  assert.deepEqual(convertUnit(rational(1n), 'kg', 'xing-to-human'), rational(399n ** 3n, 250n ** 3n * 343n / 1000n));
  assert.deepEqual(convertUnit(rational(1n), 'kgpm3', 'human-to-xing'), decimal('0.343'));
  assert.deepEqual(convertUnit(decimal('100'), 'cel', 'human-to-xing'), rational(49n));
  assert.deepEqual(convertUnit(decimal('-40'), 'cel', 'human-to-xing'), decimal('-19.6'));
});

test('calendar branches use their individual game-defined human units', () => {
  assert.deepEqual(convertUnit(decimal('6.1'), 'y', 'human-to-xing'), rational(1n));
  assert.deepEqual(convertUnit(decimal('12.05'), 'yy', 'human-to-xing'), rational(1n));
  assert.deepEqual(convertUnit(rational(1n), 'yyy', 'xing-to-human'), rational(1960n, 1461n));
  assert.deepEqual(convertUnit(rational(1n), 'yyyy', 'xing-to-human'), rational(96040n, 1461n));
});

test('every supported unit round-trips without loss and only confirmed ratios are present', () => {
  assert.ok(UNIT_DEFINITIONS.length >= 25);
  assert.equal(new Set(UNIT_DEFINITIONS.map(unit => unit.id)).size, UNIT_DEFINITIONS.length);
  assert.ok(!UNIT_DEFINITIONS.some(unit => ['k', 'a', 'v', 'cd'].includes(unit.id)));
  const value = decimal('-12345678901234567890.0123456789');
  for (const unit of UNIT_DEFINITIONS) {
    assert.deepEqual(convertUnit(convertUnit(value, unit.id, 'human-to-xing'), unit.id, 'xing-to-human'), value);
    assert.ok(unit.evidence.includes('Global.cs'));
  }
});
