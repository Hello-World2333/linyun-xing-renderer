/** Exact arithmetic: game constants are interpreted as the decimal literals in Global.cs,
 * not as the original game's binary floating point approximations.
 * Evidence: Global.cs HumanUnitToAlienUnit (1817–1951), ToBase7 (2772–2811);
 * newalien.txt (24–56, 1156–1163); src/data/words.json unit entries.
 */
export interface Rational { numerator: bigint; denominator: bigint }
export type NumeralBase = 7 | 10;
export type UnitDirection = 'human-to-xing' | 'xing-to-human';

function gcd(a: bigint, b: bigint): bigint {
  a = a < 0n ? -a : a;
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}
export function rational(numerator: bigint, denominator = 1n): Rational {
  if (denominator === 0n) throw new Error('分母不能为零');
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
  if (base !== 7 && base !== 10) throw new Error('仅支持十进制和七进制');
  const input = text.trim();
  if (input.length > 2048) throw new Error('输入最多 2048 个字符');
  const match = /^([+-]?)(\d*)(?:\.(\d*)(?:\((\d+)\))?)?$/.exec(input);
  if (!match || !(match[2] || match[3] || match[4])) throw new Error('请输入数字；循环小数可写为 0.(3)，不支持科学计数法');
  const [, sign, integer, fraction = '', repeat = ''] = match;
  if ([...integer, ...fraction, ...repeat].some(digit => Number(digit) >= base)) {
    throw new Error(base === 7 ? '七进制只能使用数字 0–6' : '十进制只能使用数字 0–9');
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
  if (base !== 7 && base !== 10) throw new Error('仅支持十进制和七进制');
  if (!Number.isInteger(maxDigits) || maxDigits < 1 || maxDigits > 1000) throw new Error('显示精度须为 1–1000 位');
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
  dimension: string;
  humanLabel: string;
  xingLabel: string;
  /** xing numeric value = human numeric value × factor */
  factor: Rational;
  evidence: string;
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
const unit = (id: string, dimension: string, humanLabel: string, xingLabel: string, factor: Rational, lines: string): UnitDefinition => ({
  id, dimension, humanLabel, xingLabel, factor, evidence: `游戏 Global.cs · HumanUnitToAlienUnit · ${lines} 行`,
});

/** Labels explicitly separate the game's identically named alien units from SI units.
 * Calendar ratios follow the game's direct branches independently: its week/day
 * approximations are not forced into a mutually consistent calendar.
 * k is omitted: its +273.15 branch conflicts with the K label and dictionary.
 * Electrical square-root factors and units without confirmed ratios are omitted.
 */
export const UNIT_DEFINITIONS: readonly UnitDefinition[] = [
  unit('m', '长度', '米（m）', '兴人长度单位（meter）', length, '1819–1822'),
  unit('ar', '天文长度', '米（m）', '兴人天文长度单位（游戏代码 ar）', divide(length, rational(4375000000n)), '1823–1826'),
  unit('m2', '面积', '平方米（m²）', '兴人面积单位（meter²）', area, '1827–1830'),
  unit('m3', '体积', '立方米（m³）', '兴人体积单位（meter³）', volume, '1831–1834'),
  unit('kg', '质量', '千克（kg）', '兴人质量单位（kg）', mass, '1835–1838'),
  unit('s', '时间 · 秒', '秒（s）', '兴人秒（sec）', time, '1839–1842'),
  // The original ss branch takes human SECONDS, not human minutes.
  unit('ss', '时间 · 分', '秒（s）', '兴人分（minute，49 兴人秒）', divide(time, rational(49n)), '1843–1846、2281–2284'),
  unit('sss', '时间 · 时', '小时（h）', '兴人时（hour，49 兴人分）', multiply(divide(time, rational(49n ** 2n)), rational(3600n)), '1847–1850'),
  unit('ssss', '时间 · 日', '天（d，24 小时）', '兴人日（day，49 兴人时）', multiply(divide(time, rational(49n ** 3n)), rational(86400n)), '1851–1854'),
  unit('y', '历法 · 周', '天（d）', '兴人周（week）', rational(10n, 61n), '1875–1878'),
  unit('yy', '历法 · 月', '天（d）', '兴人月（month）', rational(20n, 241n), '1879–1882、2302–2305'),
  unit('yyy', '历法 · 年', '年（按 365.25 天）', '兴人年（year）', rational(1461n, 1960n), '1883–1886'),
  unit('yyyy', '历法 · 世纪', '年（按 365.25 天）', '兴人世纪（49 兴人年）', rational(1461n, 96040n), '1887–1890'),
  unit('mps', '速度', '米每秒（m/s）', '兴人速度单位（meter/sec）', speed, '1855–1858'),
  unit('mps2', '加速度', '米每二次方秒（m/s²）', '兴人加速度单位（meter/sec²）', acceleration, '1859–1862'),
  unit('n', '力', '牛顿（N）', '兴人力单位（newton）', force, '1863–1866'),
  unit('pa', '压强', '帕斯卡（Pa）', '兴人压强单位（pa）', divide(force, area), '1867–1870'),
  unit('kgpm3', '密度', '千克每立方米（kg/m³）', '兴人密度单位（kg/meter³）', divide(mass, volume), '1871–1874'),
  unit('j', '能量', '焦耳（J）', '兴人能量单位（joul）', energy, '1921–1922'),
  unit('w', '功率', '瓦特（W）', '兴人功率单位（watt）', divide(energy, time), '1923–1924'),
  unit('js', '作用量', '焦耳·秒（J·s）', '兴人作用量单位（joul·sec）', multiply(energy, time), '1891–1894'),
  unit('cel', '摄氏温度 / 温差', '摄氏度（°C）或摄氏温差', '兴人温度（cel）或同尺度温差', temperature, '1899–1902；词典 cel：淡水熔点 0、沸点 49'),
  unit('mol', '物质的量', '摩尔（mol）', '兴人物质的量单位（mol）', mass, '1903–1906'),
  unit('hpm', '磁导率', '亨利每米（H/m）', '兴人磁导率单位（henry/meter）', permeability, '1907–1910'),
  unit('h', '电感', '亨利（H）', '兴人电感单位（henry）', multiply(permeability, length), '1911–1914；采用此提前返回分支'),
  unit('nm2pkg2', '引力常数的量纲', '牛顿·平方米每平方千克（N·m²/kg²）', '兴人对应单位（newton·meter²/kg²）', multiply(force, divide(area, power(mass, 2))), '1933–1934'),
  unit('jpkg', '比能', '焦耳每千克（J/kg）', '兴人比能单位（joul/kg）', divide(energy, mass), '1937–1938'),
  unit('jpkgcel', '比热容', '焦耳每千克摄氏度（J/(kg·°C)）', '兴人比热容单位（joul/(kg·cel)）', divide(energy, multiply(mass, temperature)), '1939–1940'),
  unit('jpcel', '热容量', '焦耳每摄氏度（J/°C）', '兴人热容量单位（joul/cel）', divide(energy, temperature), '1941–1942'),
  unit('wpm2k4', '辐射常数量纲', '瓦特每平方米四次方温差（W/(m²·K⁴)）', '兴人对应单位（watt/(meter²·cel⁴)）', divide(divide(energy, time), multiply(area, power(temperature, 4))), '1943–1944；使用温差比例'),
];

export function convertUnit(value: Rational, unitId: string, direction: UnitDirection): Rational {
  const definition = UNIT_DEFINITIONS.find(item => item.id === unitId);
  if (!definition) throw new Error('没有已核实的该单位换算比例');
  return direction === 'human-to-xing' ? multiply(value, definition.factor) : divide(value, definition.factor);
}

export const UNIT_SOURCE_NOTES = [
  '七进制依据：游戏 ToBase7 按 7 的幂展开；词典 exp7 定义为 7 的幂。这里用 0–6 的数字书写七进制，不是兴文字形。',
  '比例依据：游戏 Global.cs 的 HumanUnitToAlienUnit；单位名称对照游戏 newalien.txt 和本项目词典。1 兴人长度单位 = 1.596 米；1 兴人秒 = 0.64 秒；质量由长度三次方和 0.343 推导。',
  '历法按游戏各自的换算分支：1 兴人周 = 6.1 天，1 兴人月 = 12.05 天，1 兴人年 = 490 天；不强行统一周与日的近似关系。资料内的 49、490、12.05 是游戏读取的十进制常数。',
  '未列入定义有冲突的绝对温度 k，以及尚未在此实现高精度平方根的电流、电压等电学换算。摄氏温度按游戏 cel 分支乘 0.49。',
  '计算采用 BigInt 有理数，以游戏十进制常数为精确值；原游戏使用 double，末位可能不同。括号表示精确循环节；超过显示位数时截断并标记近似，精确分数始终保留（分子分母均为十进制）。比例本身的现实测量精度以游戏设定为限。',
] as const;
