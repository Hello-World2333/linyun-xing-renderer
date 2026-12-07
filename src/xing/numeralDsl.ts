import { formatNumeral, rational, type Rational } from './units.ts';

/** Evidence (extracted game sources in /home/linhui/MessageFromAliens_文案提取/原文):
 * newalien.txt 774–820: basic digits and signed powers of seven; 117–118:
 * scientific notation at >= 2401 or < 1/343; 937: exp7; 927: divide.
 * math0.txt 242–250, 299–300, 489–493: exp7, rounding at next digit >= 4, negative.
 * Global.cs 2536–2588: two significant base-seven digits, carry, exp7 exponent;
 * 2657–2745: nonzero prefix terms, loop, then ALL digits of the recurring block;
 * 2772–2811: descending nonzero integer terms (no plus or zero placeholders).
 * The game's loop1/2/3 outputs are absent from its dictionary, so when a cycle
 * follows omitted zero prefix digits we use the documented exact division form.
 */
export interface NumeralDsl {
  text: string;
  kind: 'exact' | 'approximate';
  note: string;
}

function term(digit: string, exponent: number): string {
  if (exponent === 0) return digit;
  // Use dictionary identifiers where available; larger powers are valid DSL calls.
  if (Math.abs(exponent) <= 5) return `${digit}e${exponent < 0 ? 'n' : ''}${Math.abs(exponent)}`;
  return `exp(${digit} ${exponent})`;
}
function integerTerms(value: bigint): string[] {
  const digits = value.toString(7);
  return [...digits].flatMap((digit, index) => digit === '0' ? [] : [term(digit, digits.length - index - 1)]);
}

/** Match ToBase7Exp with exact rational arithmetic instead of double/float. */
function scientific(value: Rational): NumeralDsl {
  const negative = value.numerator < 0n;
  let n = negative ? -value.numerator : value.numerator;
  let d = value.denominator;
  let exponent = 0;
  while (n >= d * 7n) { d *= 7n; exponent++; }
  while (n < d) { n *= 7n; exponent--; }
  let first = n / d;
  n = (n % d) * 7n;
  let second = n / d;
  const remainder = n % d;
  const exact = remainder === 0n;
  if (remainder * 7n / d >= 4n) second++;
  if (second === 7n) { second = 0n; first++; }
  if (first === 7n) { first = 1n; exponent++; }
  const words = [negative ? 'negative' : '', first.toString(), second === 0n ? '' : term(second.toString(), -1), 'exp7',
    exponent < 0 ? 'negative' : '', ...(integerTerms(BigInt(Math.abs(exponent))).length ? integerTerms(BigInt(Math.abs(exponent))) : ['0'])];
  return {
    text: words.filter(Boolean).join(' '), kind: exact ? 'exact' : 'approximate',
    note: exact ? '七幂计数法，数值精确。' : '按游戏规则保留两位七进制有效数字；下一位 ≥ 4 时进位。',
  };
}

/** DSL always describes the converted numeric value in Xing notation, regardless
 * of the Arabic-digit output base. Units are deliberately kept in the UI labels.
 */
export function formatNumeralDsl(value: Rational, maxDigits = 160): NumeralDsl {
  const normalized = rational(value.numerator, value.denominator);
  const magnitude = normalized.numerator < 0n ? -normalized.numerator : normalized.numerator;
  // Validate precision consistently even on zero/scientific paths.
  const seven = formatNumeral(normalized, 7, maxDigits);
  if (magnitude === 0n) return { text: '0', kind: 'exact', note: '零。' };
  if (magnitude >= normalized.denominator * 2401n || magnitude * 343n < normalized.denominator || seven.kind === 'approximate') {
    return scientific(normalized);
  }
  const sign = normalized.numerator < 0n ? ['negative'] : [];
  const unsigned = seven.text.replace(/^-/, '');
  const [, fractional = ''] = unsigned.split('.');
  const [prefix, recurring] = fractional.split('(');
  const words = integerTerms(magnitude / normalized.denominator);
  for (let index = 0; index < prefix.length; index++) {
    if (prefix[index] !== '0') words.push(term(prefix[index], -index - 1));
  }
  if (recurring !== undefined) {
    if (prefix.endsWith('0')) {
      // No invented loop1 word or guessed shape: exact integer division is a
      // documented expression and all its terms are accepted by the DSL parser.
      return { text: [...sign, ...integerTerms(magnitude), 'divide', ...integerTerms(normalized.denominator)].join(' '), kind: 'exact',
        note: '循环节前有省略的零位，使用精确分数表达（分子 divide 分母）。' };
    }
    if (words.length === 0) words.push('0');
    words.push('loop', ...recurring.replace(')', ''));
  }
  return { text: [...sign, ...words].join(' '), kind: 'exact', note: recurring === undefined ? '按七的幂从高到低书写，省略零位。' : 'loop 后逐位书写循环节，保留循环节内的零。' };
}
