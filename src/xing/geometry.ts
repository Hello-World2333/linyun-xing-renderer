/**
 * 兴语字形几何引擎（浏览器版）。
 *
 * 规则来自游戏里 `Pos_combine` / `Normalize` / `Scale_to` 的那套算法：
 *   1. 部件先按自身墨迹包围盒归一化到「最大半径 = 1」；
 *   2. 按结构关系分配盒子（盒子尺寸由宽高比算出）；
 *   3. 部件等比塞进盒子再摆位；
 *   4. 左右/上下拼接后整体再归一化，其他结构交给上层或最终的字格适配。
 *
 * 坐标约定：y 轴向上，字格为 [-1, 1]²；渲染成 SVG 时统一翻成 y 向下。
 */

export type Vec2 = [number, number];
/** 一笔（一条开放折线）。 */
export type Shape = Vec2[][];

export interface Bounds {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
}

export type BinOp =
    | 'lr'
    | 'ud'
    | 'oi'
    | 'ou'
    | 'od'
    | 'ol'
    | 'or'
    | 'our'
    | 'oul'
    | 'odr'
    | 'odl'
    | 'over';

export type UnOp = 'd' | 'vd' | 't' | 'q' | 'shrink' | 'flr' | 'fud' | 'fb';

/** DSL 里暴露的修饰符关键字。 */
export type Modifier =
    | 'eq'
    | 'first'
    | 'second'
    | 'spaced'
    | 'tight'
    | 'tighter'
    | 'more'
    | 'less'
    | 'tiny';

/** 关键字 -> 游戏里的修饰符串（可以组合，但 DSL 一次只给一个）。 */
export const MODIFIER_FLAGS: Record<Modifier, string> = {
    eq: '=',
    first: 'l',
    second: 'r',
    spaced: 's',
    tight: 'n',
    tighter: 'z',
    more: '+',
    less: '-',
    tiny: 'x',
};

export const BIN_OPS: BinOp[] = [
    'lr',
    'ud',
    'oi',
    'ou',
    'od',
    'ol',
    'or',
    'our',
    'oul',
    'odr',
    'odl',
    'over',
];
export const UN_OPS: UnOp[] = ['d', 'vd', 't', 'q', 'shrink', 'flr', 'fud', 'fb'];

/* ================================================================== *
 * 常量（与游戏一致）
 * ================================================================== */

const DEFAULT_SPACE = 0.15;
const SPACE_EXTRA = 0.15;
const SPACE_TIGHT = 0.05;
const SPACE_TIGHTER = 0.1;

const INNER_RATE = 0.5;
const INNER_MORE = 0.7;
const INNER_LESS = 0.4;
const INNER_TINY = 0.25;
const TINY_DROP = 0.05;

const MIN_BOX = 0.1;
const MIN_EXTENT = 0.01;

const PAIR_BOX = 0.45;
const PAIR_BOX_Y = 0.5;
const PAIR_OFFSET = 0.27;

const EXPONENT_STEP = 1 / 6;

const OUTWARD_VECTORS: Record<string, [number, number]> = {
    oi: [0, 0],
    ou: [0, 1],
    od: [0, -1],
    ol: [-1, 0],
    or: [1, 0],
    our: [1, 1],
    oul: [-1, 1],
    odr: [1, -1],
    odl: [-1, -1],
    over: [0, 0],
};

/* ================================================================== *
 * 基础几何
 * ================================================================== */

export function bounds(shape: Shape): Bounds {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const stroke of shape) {
        for (const [x, y] of stroke) {
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
        }
    }

    if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
    return { minX, minY, maxX, maxY };
}

export function extents(shape: Shape): [number, number] {
    let halfW = MIN_EXTENT;
    let halfH = MIN_EXTENT;

    for (const stroke of shape) {
        for (const [x, y] of stroke) {
            if (Math.abs(x) > halfW) halfW = Math.abs(x);
            if (Math.abs(y) > halfH) halfH = Math.abs(y);
        }
    }

    return [halfW, halfH];
}

/** 归一化到「最大半径 = 1」。 */
export function normalize(shape: Shape, center = true): Shape {
    const box = bounds(shape);
    const width = Math.max(box.maxX - box.minX, MIN_BOX);
    const height = Math.max(box.maxY - box.minY, MIN_BOX);
    const scale = Math.max(width, height) / 2;
    const cx = center ? (box.minX + box.maxX) / 2 : 0;
    const cy = center ? (box.minY + box.maxY) / 2 : 0;

    return shape.map((stroke) =>
        stroke.map(([x, y]) => [(x - cx) / scale, (y - cy) / scale] as Vec2),
    );
}

/** 等比塞进 boxW × boxH 的盒子，再平移。 */
export function scaleTo(
    shape: Shape,
    halfW: number,
    halfH: number,
    boxW: number,
    boxH: number,
    offsetX: number,
    offsetY: number,
): Shape {
    const w = boxW || 1;
    const h = boxH || 1;
    const scale = Math.max((halfW * 2) / w, (halfH * 2) / h);

    return shape.map((stroke) =>
        stroke.map(([x, y]) => [x / scale + offsetX, y / scale + offsetY] as Vec2),
    );
}

/** 解析 "x y x y;…" 形式的笔画坐标。 */
export function stringToPos(text: string, center = true): Shape {
    const strokes: Shape = [];

    for (const chunk of text.split(';')) {
        const numbers = (chunk.match(/[+-]?(?:\d*\.\d+|\d+\.?)(?:[eE][+-]?\d+)?/g) ?? []).map(
            Number,
        );
        const stroke: Vec2[] = [];
        for (let i = 0; i + 1 < numbers.length; i += 2) {
            stroke.push([numbers[i], numbers[i + 1]]);
        }
        if (stroke.length > 0) strokes.push(stroke);
    }

    if (!center) return strokes;

    const box = bounds(strokes);
    const cx = (box.minX + box.maxX) / 2;
    const cy = (box.minY + box.maxY) / 2;
    return strokes.map((stroke) => stroke.map(([x, y]) => [x - cx, y - cy] as Vec2));
}

/* ================================================================== *
 * 结构关系
 * ================================================================== */

function resolveSpace(flags: string): number {
    let space = DEFAULT_SPACE;
    if (flags.includes('s')) space += SPACE_EXTRA;
    if (flags.includes('n')) space = SPACE_TIGHT;
    if (flags.includes('z')) space = SPACE_TIGHTER;
    return space;
}




/** 合成结果：整体字形 + 两个部件在合成坐标系里的实际位置。 */
export interface Placed {
    shape: Shape;
    a: Shape;
    b: Shape;
}

/** 用同一个变换把一组形状归一化到「最大半径 = 1」。 */
function normalizeGroup(shapes: Shape[]): Shape[] {
    const all: Shape = [];
    for (const shape of shapes) all.push(...shape);
    const box = bounds(all);
    const scale = Math.max(Math.max(box.maxX - box.minX, MIN_BOX), Math.max(box.maxY - box.minY, MIN_BOX)) / 2;
    const cx = (box.minX + box.maxX) / 2;
    const cy = (box.minY + box.maxY) / 2;
    return shapes.map((shape) =>
        shape.map((stroke) =>
            stroke.map(([x, y]) => [(x - cx) / scale, (y - cy) / scale] as Vec2),
        ),
    );
}

/**
 * 与 `compose` 相同，但额外返回两个部件各自落在哪里，供编辑器计算空位/命中区。
 *
 * 返回的 a/b 与整字在同一个坐标系里（lr/ud 已随整字归一化，其它结构保持原样）。
 */
export function composePlaced(left: Shape, right: Shape, relation: BinOp, flags = ''): Placed {
    const a = normalize(left);
    const b = normalize(right);

    if (relation === 'lr' || relation === 'ud') {
        const space = resolveSpace(flags);
        const [aw, ah] = extents(a);
        const [bw, bh] = extents(b);

        const forceSize = flags.includes('=');
        const firstLarge = flags.includes('l');
        const secondLarge = flags.includes('r');

        let rate: number;
        let boxA = 1;
        let boxB = 1;
        let placedA: Shape;
        let placedB: Shape;

        if (relation === 'lr') {
            if (forceSize || firstLarge || secondLarge) {
                rate = firstLarge ? 0.65 : secondLarge ? 0.35 : 0.5;
            } else {
                const aspectA = aw / ah;
                const aspectB = bw / bh;
                rate = aspectA / (aspectA + aspectB);
                boxA = Math.min((rate / aw) * ah, 1);
                boxB = Math.min(((1 - rate) / bw) * bh, 1);
            }
            const widthA = rate * (1 - space);
            const widthB = (1 - rate) * (1 - space);
            placedA = scaleTo(a, aw, ah, widthA, boxA, -0.5 + widthA / 2, 0);
            placedB = scaleTo(b, bw, bh, widthB, boxB, 0.5 - widthB / 2, 0);
        } else {
            if (forceSize || firstLarge || secondLarge) {
                rate = firstLarge ? 0.65 : secondLarge ? 0.35 : 0.5;
            } else {
                const aspectA = ah / aw;
                const aspectB = bh / bw;
                rate = aspectA / (aspectA + aspectB);
                boxA = Math.min((rate / ah) * aw, 1);
                boxB = boxA;
            }
            const heightA = rate * (1 - space);
            const heightB = (1 - rate) * (1 - space);
            placedA = scaleTo(a, aw, ah, boxA, heightA, 0, 0.5 - heightA / 2);
            placedB = scaleTo(b, bw, bh, boxB, heightB, 0, -0.5 + heightB / 2);
        }

        const [shape, na, nb] = normalizeGroup([
            [...placedA, ...placedB],
            placedA,
            placedB,
        ]);
        return { shape, a: na, b: nb };
    }

    // 内嵌 / 重叠 / 外挂
    const [aw, ah] = extents(a);
    const [bw, bh] = extents(b);
    const rate =
        relation === 'over'
            ? 1
            : flags.includes('+')
              ? INNER_MORE
              : flags.includes('-')
                ? INNER_LESS
                : flags.includes('x')
                  ? INNER_TINY
                  : INNER_RATE;

    const [dirX, dirY] = OUTWARD_VECTORS[relation] ?? [0, 0];
    const shift = (1 - rate) / 2;
    const drop = flags.includes('x') ? -TINY_DROP : 0;

    const placedA = scaleTo(a, aw, ah, 1, 1, 0, 0);
    const placedB = scaleTo(b, bw, bh, rate, rate, dirX * shift, dirY * shift + drop);

    return { shape: [...placedA, ...placedB], a: placedA, b: placedB };
}

/** 两个部件按结构关系合成（flags 是游戏里的修饰符串，例如 "="、"l"、"+"）。 */
export function compose(left: Shape, right: Shape, relation: BinOp, flags = ''): Shape {
    return composePlaced(left, right, relation, flags).shape;
}

/* ================================================================== *
 * 一元结构
 * ================================================================== */

export function repeat(shape: Shape, op: UnOp): Shape {
    if (op === 'flr' || op === 'fud' || op === 'fb') {
        return flip(shape, op !== 'fud', op !== 'flr');
    }

    const base = normalize(shape);
    const [halfW, halfH] = extents(base);

    const at = (x: number, y: number, boxW = PAIR_BOX, boxH = PAIR_BOX): Shape =>
        scaleTo(base, halfW, halfH, boxW, boxH, x, y);

    switch (op) {
        case 'd':
            return [
                ...at(-PAIR_OFFSET, 0, PAIR_BOX, PAIR_BOX_Y),
                ...at(PAIR_OFFSET, 0, PAIR_BOX, PAIR_BOX_Y),
            ];
        case 'vd':
            return [
                ...at(0, PAIR_OFFSET, PAIR_BOX, PAIR_BOX_Y),
                ...at(0, -PAIR_OFFSET, PAIR_BOX, PAIR_BOX_Y),
            ];
        case 't':
            return [
                ...at(0, PAIR_OFFSET),
                ...at(-PAIR_OFFSET, -PAIR_OFFSET),
                ...at(PAIR_OFFSET, -PAIR_OFFSET),
            ];
        case 'q':
            return [
                ...at(-PAIR_OFFSET, PAIR_OFFSET),
                ...at(PAIR_OFFSET, PAIR_OFFSET),
                ...at(PAIR_OFFSET, -PAIR_OFFSET),
                ...at(-PAIR_OFFSET, -PAIR_OFFSET),
            ];
        case 'shrink':
            return at(0, 0, PAIR_BOX, PAIR_BOX_Y);
        default:
            return base;
    }
}

export function flip(shape: Shape, horizontal: boolean, vertical: boolean): Shape {
    if (!horizontal && !vertical) return shape;
    return shape.map((stroke) =>
        stroke.map(([x, y]): Vec2 => [horizontal ? -x : x, vertical ? -y : y]),
    );
}

/** 指数：正数在上方加横线，负数在下方加横线。 */
export function exponent(shape: Shape, value: number): Shape {
    const base = normalize(shape);
    const count = Math.abs(Math.trunc(value));
    if (count === 0) return base;

    const box = bounds(base);
    const halfBar = Math.max((box.maxY - box.minY) / 2, 0.2);
    const step = Math.max(box.maxY - box.minY, 1) * EXPONENT_STEP;
    const direction = value > 0 ? 1 : -1;
    const edge = value > 0 ? box.maxY : box.minY;

    const bars: Shape = [];
    for (let i = 0; i < count; i++) {
        const y = edge + direction * step * i;
        bars.push([
            [-halfBar, y],
            [halfBar, y],
        ]);
    }

    return [...base, ...bars];
}
