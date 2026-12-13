/** Exact arithmetic: game constants are interpreted as the decimal literals in Global.cs,
 * not as the original game's binary floating point approximations.
 * Evidence: Global.cs HumanUnitToAlienUnit (1817–1951), ToBase7 (2772–2811);
 * newalien.txt (24–56, 1156–1163); src/data/words.json unit entries.
 */
import { XingError } from '../i18n/errors';
import type { Locale } from '../i18n/catalog';

export interface Rational { numerator: bigint; denominator: bigint }
export type NumeralBase = 7 | 10;
export type UnitDirection = 'human-to-xing' | 'xing-to-human';

/** 单位名与说明是游戏资料，按语言各存一份；界面用 localize() 取当前语言。 */
export interface LocalizedText { zh: string; en: string }
export function localize(text: LocalizedText, locale: Locale): string {
  return text[locale] ?? text.zh;
}

function gcd(a: bigint, b: bigint): bigint {
  a = a < 0n ? -a : a;
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}
export function rational(numerator: bigint, denominator = 1n): Rational {
  if (denominator === 0n) throw new XingError('units.denominatorZero');
  if (denominator < 0n) { numerator = -numerator; denominator = -denominator; }
  const divisor = gcd(numerator, denominator);
  return { numerator: numerator / divisor, denominator: denominator / divisor };
}
const multiply = (a: Rational, b: Rational) => rational(a.numerator * b.numerator, a.denominator * b.denominator);
const divide = (a: Rational, b: Rational) => rational(a.numerator * b.denominator, a.denominator * b.numerator);
const power = (a: Rational, exponent: number) => rational(a.numerator ** BigInt(exponent), a.denominator ** BigInt(exponent));

/** Parentheses mark a repeating fractional block: 0.(3) in base 7 is 1/2.
 * No Number conversion, exponent notation, digit grouping, or implicit rounding.
 */
export function parseNumeral(text: string, base: NumeralBase): Rational {
  if (base !== 7 && base !== 10) throw new XingError('units.unsupportedBase');
  const input = text.trim();
  if (input.length > 2048) throw new XingError('units.inputTooLong');
  const match = /^([+-]?)(\d*)(?:\.(\d*)(?:\((\d+)\))?)?$/.exec(input);
  if (!match || !(match[2] || match[3] || match[4])) throw new XingError('units.invalidNumber');
  const [, sign, integer, fraction = '', repeat = ''] = match;
  if ([...integer, ...fraction, ...repeat].some(digit => Number(digit) >= base)) {
    throw new XingError(base === 7 ? 'units.digitOutOfBase7' : 'units.digitOutOfBase10');
  }
  const radix = BigInt(base);
  const digits = (value: string) => [...value].reduce((n, digit) => n * radix + BigInt(digit), 0n);
  const scale = radix ** BigInt(fraction.length);
  const finiteNumerator = digits(integer) * scale + digits(fraction);
  let result = rational(finiteNumerator, scale);
  if (repeat) {
    const cycle = radix ** BigInt(repeat.length) - 1n;
    result = rational(finiteNumerator * cycle + digits(repeat), scale * cycle);
  }
  return sign === '-' ? rational(-result.numerator, result.denominator) : result;
}

export interface FormattedNumeral {
  text: string;
  kind: 'finite' | 'repeating' | 'approximate';
  /** Always exact; both integers in this fraction are decimal. */
  exactFraction: string;
  fractionalDigits: number;
}
export function formatNumeral(value: Rational, base: NumeralBase, maxDigits = 160): FormattedNumeral {
  if (base !== 7 && base !== 10) throw new XingError('units.unsupportedBase');
  if (!Number.isInteger(maxDigits) || maxDigits < 1 || maxDigits > 1000) throw new XingError('units.invalidPrecision');
  const { numerator, denominator } = rational(value.numerator, value.denominator);
  const magnitude = numerator < 0n ? -numerator : numerator;
  const whole = (magnitude / denominator).toString(base);
  const sign = numerator < 0n ? '-' : '';
  let remainder = magnitude % denominator;
  let fraction = '';
  const seen = new Map<bigint, number>();
  let kind: FormattedNumeral['kind'] = 'finite';
  let cycleStart: number | undefined;
  while (remainder !== 0n) {
    const previous = seen.get(remainder);
    if (previous !== undefined) { cycleStart = previous; kind = 'repeating'; break; }
    if (fraction.length >= maxDigits) { kind = 'approximate'; break; }
    seen.set(remainder, fraction.length);
    remainder *= BigInt(base);
    fraction += (remainder / denominator).toString(base);
    remainder %= denominator;
  }
  const fractionalDigits = fraction.length;
  if (cycleStart !== undefined) fraction = `${fraction.slice(0, cycleStart)}(${fraction.slice(cycleStart)})`;
  const text = `${sign}${whole}${fraction ? `.${fraction}` : ''}${kind === 'approximate' ? '…' : ''}`;
  return { text, kind, exactFraction: denominator === 1n ? numerator.toString() : `${numerator}/${denominator}`, fractionalDigits };
}

export interface UnitDefinition {
  id: string;
  dimension: LocalizedText;
  humanLabel: LocalizedText;
  xingLabel: LocalizedText;
  /** xing numeric value = human numeric value × factor */
  factor: Rational;
  evidence: LocalizedText;
}
const length = rational(250n, 399n); // 1 / 1.596
const time = rational(25n, 16n); // 1 / 0.64
const mass = multiply(power(length, 3), rational(343n, 1000n));
const area = power(length, 2);
const volume = power(length, 3);
const speed = divide(length, time);
const acceleration = divide(length, power(time, 2));
const force = multiply(mass, acceleration);
const energy = multiply(mass, power(speed, 2));
const temperature = rational(49n, 100n);
const permeability = rational(10000000n, 7n ** 9n);
const unit = (
  id: string,
  dimension: LocalizedText,
  humanLabel: LocalizedText,
  xingLabel: LocalizedText,
  factor: Rational,
  lines: string,
): UnitDefinition => ({
  id,
  dimension,
  humanLabel,
  xingLabel,
  factor,
  evidence: { zh: `游戏 Global.cs · HumanUnitToAlienUnit · ${lines} 行`, en: `Game Global.cs · HumanUnitToAlienUnit · lines ${lines}` },
});
const text = (zh: string, en: string): LocalizedText => ({ zh, en });

/** Labels explicitly separate the game's identically named alien units from SI units.
 * Calendar ratios follow the game's direct branches independently: its week/day
 * approximations are not forced into a mutually consistent calendar.
 * k is omitted: its +273.15 branch conflicts with the K label and dictionary.
 * Electrical square-root factors and units without confirmed ratios are omitted.
 */
export const UNIT_DEFINITIONS: readonly UnitDefinition[] = [
  unit('m', text('长度', 'Length'), text('米（m）', 'meter (m)'), text('兴人长度单位（meter）', 'Xing length unit (meter)'), length, '1819–1822'),
  unit('ar', text('天文长度', 'Astronomical length'), text('米（m）', 'meter (m)'), text('兴人天文长度单位（游戏代码 ar）', 'Xing astronomical length unit (game code ar)'), divide(length, rational(4375000000n)), '1823–1826'),
  unit('m2', text('面积', 'Area'), text('平方米（m²）', 'square meter (m²)'), text('兴人面积单位（meter²）', 'Xing area unit (meter²)'), area, '1827–1830'),
  unit('m3', text('体积', 'Volume'), text('立方米（m³）', 'cubic meter (m³)'), text('兴人体积单位（meter³）', 'Xing volume unit (meter³)'), volume, '1831–1834'),
  unit('kg', text('质量', 'Mass'), text('千克（kg）', 'kilogram (kg)'), text('兴人质量单位（kg）', 'Xing mass unit (kg)'), mass, '1835–1838'),
  unit('s', text('时间 · 秒', 'Time · second'), text('秒（s）', 'second (s)'), text('兴人秒（sec）', 'Xing second (sec)'), time, '1839–1842'),
  // The original ss branch takes human SECONDS, not human minutes.
  unit('ss', text('时间 · 分', 'Time · minute'), text('秒（s）', 'second (s)'), text('兴人分（minute，49 兴人秒）', 'Xing minute (49 Xing seconds)'), divide(time, rational(49n)), '1843–1846, 2281–2284'),
  unit('sss', text('时间 · 时', 'Time · hour'), text('小时（h）', 'hour (h)'), text('兴人时（hour，49 兴人分）', 'Xing hour (49 Xing minutes)'), multiply(divide(time, rational(49n ** 2n)), rational(3600n)), '1847–1850'),
  unit('ssss', text('时间 · 日', 'Time · day'), text('天（d，24 小时）', 'day (d, 24 hours)'), text('兴人日（day，49 兴人时）', 'Xing day (49 Xing hours)'), multiply(divide(time, rational(49n ** 3n)), rational(86400n)), '1851–1854'),
  unit('y', text('历法 · 周', 'Calendar · week'), text('天（d）', 'day (d)'), text('兴人周（week）', 'Xing week (week)'), rational(10n, 61n), '1875–1878'),
  unit('yy', text('历法 · 月', 'Calendar · month'), text('天（d）', 'day (d)'), text('兴人月（month）', 'Xing month (month)'), rational(20n, 241n), '1879–1882, 2302–2305'),
  unit('yyy', text('历法 · 年', 'Calendar · year'), text('年（按 365.25 天）', 'year (365.25 days)'), text('兴人年（year）', 'Xing year (year)'), rational(1461n, 1960n), '1883–1886'),
  unit('yyyy', text('历法 · 世纪', 'Calendar · century'), text('年（按 365.25 天）', 'year (365.25 days)'), text('兴人世纪（49 兴人年）', 'Xing century (49 Xing years)'), rational(1461n, 96040n), '1887–1890'),
  unit('mps', text('速度', 'Speed'), text('米每秒（m/s）', 'meter per second (m/s)'), text('兴人速度单位（meter/sec）', 'Xing speed unit (meter/sec)'), speed, '1855–1858'),
  unit('mps2', text('加速度', 'Acceleration'), text('米每二次方秒（m/s²）', 'meter per second squared (m/s²)'), text('兴人加速度单位（meter/sec²）', 'Xing acceleration unit (meter/sec²)'), acceleration, '1859–1862'),
  unit('n', text('力', 'Force'), text('牛顿（N）', 'newton (N)'), text('兴人力单位（newton）', 'Xing force unit (newton)'), force, '1863–1866'),
  unit('pa', text('压强', 'Pressure'), text('帕斯卡（Pa）', 'pascal (Pa)'), text('兴人压强单位（pa）', 'Xing pressure unit (pa)'), divide(force, area), '1867–1870'),
  unit('kgpm3', text('密度', 'Density'), text('千克每立方米（kg/m³）', 'kilogram per cubic meter (kg/m³)'), text('兴人密度单位（kg/meter³）', 'Xing density unit (kg/meter³)'), divide(mass, volume), '1871–1874'),
  unit('j', text('能量', 'Energy'), text('焦耳（J）', 'joule (J)'), text('兴人能量单位（joul）', 'Xing energy unit (joul)'), energy, '1921–1922'),
  unit('w', text('功率', 'Power'), text('瓦特（W）', 'watt (W)'), text('兴人功率单位（watt）', 'Xing power unit (watt)'), divide(energy, time), '1923–1924'),
  unit('js', text('作用量', 'Action'), text('焦耳·秒（J·s）', 'joule-second (J·s)'), text('兴人作用量单位（joul·sec）', 'Xing action unit (joul·sec)'), multiply(energy, time), '1891–1894'),
  unit('cel', text('摄氏温度 / 温差', 'Celsius temperature / difference'), text('摄氏度（°C）或摄氏温差', 'degree Celsius (°C) or a Celsius difference'), text('兴人温度（cel）或同尺度温差', 'Xing temperature (cel) or a difference on the same scale'), temperature, '1899–1902, dictionary cel: fresh water freezes at 0 and boils at 49'),
  unit('mol', text('物质的量', 'Amount of substance'), text('摩尔（mol）', 'mole (mol)'), text('兴人物质的量单位（mol）', 'Xing amount-of-substance unit (mol)'), mass, '1903–1906'),
  unit('hpm', text('磁导率', 'Magnetic permeability'), text('亨利每米（H/m）', 'henry per meter (H/m)'), text('兴人磁导率单位（henry/meter）', 'Xing permeability unit (henry/meter)'), permeability, '1907–1910'),
  unit('h', text('电感', 'Inductance'), text('亨利（H）', 'henry (H)'), text('兴人电感单位（henry）', 'Xing inductance unit (henry)'), multiply(permeability, length), '1911–1914, uses this early-return branch'),
  unit('nm2pkg2', text('引力常数的量纲', 'Dimensions of the gravitational constant'), text('牛顿·平方米每平方千克（N·m²/kg²）', 'newton-square meter per squared kilogram (N·m²/kg²)'), text('兴人对应单位（newton·meter²/kg²）', 'Xing equivalent unit (newton·meter²/kg²)'), multiply(force, divide(area, power(mass, 2))), '1933–1934'),
  unit('jpkg', text('比能', 'Specific energy'), text('焦耳每千克（J/kg）', 'joule per kilogram (J/kg)'), text('兴人比能单位（joul/kg）', 'Xing specific energy unit (joul/kg)'), divide(energy, mass), '1937–1938'),
  unit('jpkgcel', text('比热容', 'Specific heat capacity'), text('焦耳每千克摄氏度（J/(kg·°C)）', 'joule per kilogram degree Celsius (J/(kg·°C))'), text('兴人比热容单位（joul/(kg·cel)）', 'Xing specific heat capacity unit (joul/(kg·cel))'), divide(energy, multiply(mass, temperature)), '1939–1940'),
  unit('jpcel', text('热容量', 'Heat capacity'), text('焦耳每摄氏度（J/°C）', 'joule per degree Celsius (J/°C)'), text('兴人热容量单位（joul/cel）', 'Xing heat capacity unit (joul/cel)'), divide(energy, temperature), '1941–1942'),
  unit('wpm2k4', text('辐射常数量纲', 'Dimensions of the radiation constant'), text('瓦特每平方米四次方温差（W/(m²·K⁴)）', 'watt per square meter per fourth power of temperature difference (W/(m²·K⁴))'), text('兴人对应单位（watt/(meter²·cel⁴)）', 'Xing equivalent unit (watt/(meter²·cel⁴))'), divide(divide(energy, time), multiply(area, power(temperature, 4))), '1943–1944, uses the temperature-difference ratio'),
];

export function convertUnit(value: Rational, unitId: string, direction: UnitDirection): Rational {
  const definition = UNIT_DEFINITIONS.find(item => item.id === unitId);
  if (!definition) throw new XingError('units.noVerifiedRatio');
  return direction === 'human-to-xing' ? multiply(value, definition.factor) : divide(value, definition.factor);
}

export const UNIT_SOURCE_NOTES: readonly LocalizedText[] = [
  text(
    '七进制依据：游戏 ToBase7 按 7 的幂展开；词典 exp7 定义为 7 的幂。这里用 0–6 的数字书写七进制，不是兴文字形。',
    'Base 7 follows the game: ToBase7 expands numbers as powers of seven, and the dictionary defines exp7 as a power of seven. The digits 0–6 are written as numbers here, not as Xing glyphs.',
  ),
  text(
    '比例依据：游戏 Global.cs 的 HumanUnitToAlienUnit；单位名称对照游戏 newalien.txt 和本项目词典。1 兴人长度单位 = 1.596 米；1 兴人秒 = 0.64 秒；质量由长度三次方和 0.343 推导。',
    "Ratios follow HumanUnitToAlienUnit in the game's Global.cs; unit names follow newalien.txt and this project's dictionary. 1 Xing length unit = 1.596 m; 1 Xing second = 0.64 s; mass is derived from the cube of length and 0.343.",
  ),
  text(
    '历法按游戏各自的换算分支：1 兴人周 = 6.1 天，1 兴人月 = 12.05 天，1 兴人年 = 490 天；不强行统一周与日的近似关系。资料内的 49、490、12.05 是游戏读取的十进制常数。',
    "Calendar units follow the game's separate conversion branches: 1 Xing week = 6.1 days, 1 Xing month = 12.05 days, 1 Xing year = 490 days; the approximations between weeks and days are deliberately not forced into agreement. The 49, 490 and 12.05 in the sources are decimal constants read by the game.",
  ),
  text(
    '未列入定义有冲突的绝对温度 k，以及尚未在此实现高精度平方根的电流、电压等电学换算。摄氏温度按游戏 cel 分支乘 0.49。',
    "Absolute temperature k is omitted because its definition conflicts, as are electrical conversions such as current and voltage that would need a high-precision square root. Celsius uses the game's cel branch, multiplied by 0.49.",
  ),
  text(
    '计算采用 BigInt 有理数，以游戏十进制常数为精确值；原游戏使用 double，末位可能不同。括号表示精确循环节；超过显示位数时截断并标记近似，精确分数始终保留（分子分母均为十进制）。比例本身的现实测量精度以游戏设定为限。',
    "Calculations use BigInt rationals and treat the game's decimal constants as exact; the original game uses doubles, so the last digit may differ. Parentheses mark an exact repeating block; results beyond the shown precision are truncated and marked approximate while the exact fraction is always kept (numerator and denominator in decimal). Real-world measurement precision is limited by the game's own values.",
  ),
];
