import {
    bounds,
    composePlaced,
    exponent,
    flip,
    normalize,
    repeat,
    type Bounds,
    type Shape,
    type UnOp,
    type Vec2,
} from './geometry';
import type { Dictionary } from './dictionary';
import type { EditorNode } from './editor';
import { MODIFIER_FLAGS } from './geometry';

/** 编辑器里的一个区域：空位（虚线）或已填充的部件（可点选）。 */
export interface Region {
    path: number[];
    box: Bounds;
    empty: boolean;
}

export interface CellLayout {
    /** 已经画出来的笔画（不含占位的方块）。 */
    shape: Shape;
    /** 归一化到 [-1,1] 之后的区域（与 shape 同一坐标系）。 */
    regions: Region[];
    /** 整字框架（含占位块），用来定位根节点和留白。 */
    frame: Bounds;
    /** 每个节点自己要在 cell 坐标系里画的字形（key 是相对路径）。 */
    draws: Map<string, Shape>;
}

/** 空位用一个单位方块占位，这样合成出来的尺寸就是「一个字大概占多大」。 */
const GHOST: Shape = [
    [
        [-0.5, -0.5],
        [0.5, -0.5],
        [0.5, 0.5],
        [-0.5, 0.5],
    ],
];

interface Xf {
    sx: number;
    sy: number;
    ox: number;
    oy: number;
}

function applyXf(xf: Xf, box: Bounds): Bounds {
    const xs = [box.minX * xf.sx + xf.ox, box.maxX * xf.sx + xf.ox];
    const ys = [box.minY * xf.sy + xf.oy, box.maxY * xf.sy + xf.oy];
    return {
        minX: Math.min(...xs),
        maxX: Math.max(...xs),
        minY: Math.min(...ys),
        maxY: Math.max(...ys),
    };
}

/** 由「源包围盒 -> 目标包围盒」推出变换（允许水平/垂直镜像）。 */
function transformBetween(src: Bounds, dst: Bounds, hFlip = false, vFlip = false): Xf {
    const inW = Math.max(src.maxX - src.minX, 1e-6);
    const inH = Math.max(src.maxY - src.minY, 1e-6);
    const outW = dst.maxX - dst.minX;
    const outH = dst.maxY - dst.minY;

    const kx = outW / inW;
    const ky = outH / inH;

    let sx = kx;
    let ox = dst.minX - src.minX * kx;
    if (hFlip) {
        sx = -kx;
        ox = dst.minX + src.maxX * kx;
    }

    let sy = ky;
    let oy = dst.minY - src.minY * ky;
    if (vFlip) {
        sy = -ky;
        oy = dst.minY + src.maxY * ky;
    }

    return { sx, sy, ox, oy };
}

interface LayoutNode {
    /** 含占位方块的形状，用来参与父级布局。 */
    shape: Shape;
    /** 每一笔是不是占位块。 */
    ghost: boolean[];
    regions: Region[];
    /** 本节点 / 子孙要画的字形，key 相对本节点。 */
    draws: Map<string, Shape>;
}

function layoutNode(node: EditorNode, dict: Dictionary, spreadOver: boolean): LayoutNode {
    if (node.kind === 'word') {
        // 删除用户词条后，已有纸面/剪切板仍保留可移动的缺字标记。
        const shape: Shape = dict.get(node.word) ? dict.shape(node.word) : [
            [[-0.8, -0.8], [0.8, 0.8]], [[-0.8, 0.8], [0.8, -0.8]],
        ];
        return { shape, ghost: shape.map(() => false), regions: [], draws: new Map([['', shape]]) };
    }

    if (node.kind === 'empty' || node.kind === 'line') {
        return { shape: GHOST, ghost: [true], regions: [], draws: new Map() };
    }

    if (node.kind === 'bin') {
        const left = layoutNode(node.a, dict, spreadOver);
        const right = layoutNode(node.b, dict, spreadOver);
        const flags = node.rawMod ?? (node.mod === undefined ? '' : MODIFIER_FLAGS[node.mod]);
        // 完全重叠在编辑器里拆成左右两块，否则根本没法分别拖入两个参数
        const relation = spreadOver && node.op === 'over' ? 'lr' : node.op;
        const placed = composePlaced(left.shape, right.shape, relation, flags);

        const regions: Region[] = [];
        const draws = new Map<string, Shape>();

        const collect = (child: LayoutNode, placedShape: Shape, index: number) => {
            const src = bounds(child.shape);
            const dst = bounds(placedShape);
            const xf = transformBetween(src, dst);
            regions.push({
                path: [index],
                box: dst,
                empty: child.shape.length === 1 && child.ghost[0],
            });
            for (const region of child.regions) {
                regions.push({
                    path: [index, ...region.path],
                    box: applyXf(xf, region.box),
                    empty: region.empty,
                });
            }
            for (const [key, shape] of child.draws) {
                const mapped = shape.map((stroke) =>
                    stroke.map(([x, y]) => [x * xf.sx + xf.ox, y * xf.sy + xf.oy] as Vec2),
                );
                draws.set(`${index}${key === '' ? '' : `.${key}`}`, mapped);
            }
        };

        collect(left, placed.a, 0);
        collect(right, placed.b, 1);

        return {
            shape: [...placed.a, ...placed.b],
            ghost: [...left.ghost, ...right.ghost],
            regions,
            draws,
        };
    }

    // 一元结构
    const child = layoutNode(node.a, dict, spreadOver);
    const childStrokes = child.shape.length;
    const childBox = bounds(child.shape);
    const regions: Region[] = [];

    const addChild = (placedShape: Shape, transform?: Xf) => {
        const dst = bounds(placedShape);
        const xf = transform ?? transformBetween(childBox, dst);
        regions.push({
            path: [0],
            box: dst,
            empty: childStrokes === 1 && child.ghost[0],
        });
        for (const region of child.regions) {
            regions.push({ path: [0, ...region.path], box: applyXf(xf, region.box), empty: region.empty });
        }
    };

    if (node.kind === 'exp') {
        const base = normalize(child.shape);
        const result = exponent(child.shape, node.power);
        addChild(base);
        const expGhost = [...child.ghost, ...new Array(result.length - childStrokes).fill(false)];
        return {
            shape: result,
            ghost: expGhost,
            regions,
            draws: new Map([['', result.filter((_, index) => !expGhost[index])]]),
        };
    }

    if (node.op === 'flr' || node.op === 'fud' || node.op === 'fb') {
        const result = flip(child.shape, node.op !== 'fud', node.op !== 'flr');
        const resultBox = bounds(result);
        const xf = transformBetween(childBox, resultBox, node.op !== 'fud', node.op !== 'flr');
        addChild(result, xf);
        return {
            shape: result,
            ghost: child.ghost,
            regions,
            draws: new Map([['', result.filter((_, index) => !child.ghost[index])]]),
        };
    }

    const result = repeat(child.shape, node.op as UnOp);
    const firstCopy: Shape = result.slice(0, childStrokes);
    addChild(firstCopy);
    const repeatGhost = result.map(
        (_, index) => child.ghost[index % Math.max(1, childStrokes)] ?? false,
    );
    return {
        shape: result,
        ghost: repeatGhost,
        regions,
        draws: new Map([['', result.filter((_, index) => !repeatGhost[index])]]),
    };
}

/** 计算一个格子的可渲染字形和所有可交互区域（坐标已归一化到 [-1,1]）。 */
export function layoutCell(
    node: EditorNode,
    dict: Dictionary,
    options: { spreadOver?: boolean; sentence?: boolean } = {},
): CellLayout {
    if (node.kind === 'line')
        return { shape: [], regions: [], frame: { minX: -1, maxX: 1, minY: -1, maxY: 1 }, draws: new Map() };

    const laid = layoutNode(node, dict, options.spreadOver === true);
    if (laid.shape.length === 0) {
        return {
            shape: [],
            regions: [],
            frame: { minX: -1, maxX: 1, minY: -1, maxY: 1 },
            draws: new Map(),
        };
    }

    // 归一化始终以「含占位块」的整字为准：这样往 ud 的一个空位里填东西时，
    // 整体框架不会缩到只剩那一个部件，另一个空位也不会跑出可视区。
    const refBox = bounds(laid.shape);

    // 和 normalize() 用同一套变换：按最长边缩放、以包围盒中心为原点。
    // 不能用「宽度之比」推缩放，否则像数字 1 这种零宽度的竖线会被压成一个点。
    const width = Math.max(refBox.maxX - refBox.minX, 1e-6);
    const height = Math.max(refBox.maxY - refBox.minY, 1e-6);
    const unit = Math.max(width, height) / 2;
    // ! 独体词的坐标原点是句子内的定位元数据（例如 de 应略高）。
    // 仅独立句子词保留它；组合结构仍按整个结构的框架居中。
    const preserveOrigin = options.sentence === true && node.kind === 'word' &&
        dict.get(node.word)?.mod.includes('!') === true;
    const cx = preserveOrigin ? 0 : (refBox.minX + refBox.maxX) / 2;
    const cy = preserveOrigin ? 0 : (refBox.minY + refBox.maxY) / 2;

    const xf: Xf = { sx: 1 / unit, sy: 1 / unit, ox: -cx / unit, oy: -cy / unit };
    const normBox = {
        minX: (refBox.minX - cx) / unit,
        maxX: (refBox.maxX - cx) / unit,
        minY: (refBox.minY - cy) / unit,
        maxY: (refBox.maxY - cy) / unit,
    };

    // 只画实心笔画（占位块不画），但用上面的框架变换
    const ink: Shape = laid.shape
        .filter((_, index) => !laid.ghost[index])
        .map((stroke) => stroke.map(([x, y]) => [x * xf.sx + xf.ox, y * xf.sy + xf.oy] as const));

    const draws = new Map<string, Shape>();
    for (const [key, shape] of laid.draws) {
        draws.set(
            key,
            shape.map((stroke) =>
                stroke.map(([x, y]) => [x * xf.sx + xf.ox, y * xf.sy + xf.oy] as Vec2),
            ),
        );
    }

    return {
        shape: ink.map((stroke) => stroke.map(([x, y]) => [x, y])),
        regions: laid.regions.map((region) => ({ ...region, box: applyXf(xf, region.box) })),
        frame: normBox,
        draws,
    };
}

/** 句子预览和导出共用此入口；编辑区域继续使用 layoutCell。 */
export function layoutSentenceCell(node: EditorNode, dict: Dictionary): CellLayout {
    return layoutCell(node, dict, { sentence: true });
}

/** 供外部用：把包围盒转成 SVG 矩形参数。 */
export function boxRect(box: Bounds): { x: number; y: number; width: number; height: number } {
    return {
        x: box.minX,
        y: -box.maxY,
        width: Math.max(box.maxX - box.minX, 0.001),
        height: Math.max(box.maxY - box.minY, 0.001),
    };
}
