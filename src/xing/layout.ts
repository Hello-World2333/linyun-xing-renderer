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
}

function layoutNode(node: EditorNode, dict: Dictionary): LayoutNode {
    if (node.kind === 'word') {
        const shape = dict.shape(node.word);
        return { shape, ghost: shape.map(() => false), regions: [] };
    }

    if (node.kind === 'empty' || node.kind === 'line') {
        return { shape: GHOST, ghost: [true], regions: [] };
    }

    if (node.kind === 'bin') {
        const left = layoutNode(node.a, dict);
        const right = layoutNode(node.b, dict);
        const flags = node.rawMod ?? (node.mod === undefined ? '' : MODIFIER_FLAGS[node.mod]);
        const placed = composePlaced(left.shape, right.shape, node.op, flags);

        const regions: Region[] = [];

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
        };

        collect(left, placed.a, 0);
        collect(right, placed.b, 1);

        return {
            shape: [...placed.a, ...placed.b],
            ghost: [...left.ghost, ...right.ghost],
            regions,
        };
    }

    // 一元结构
    const child = layoutNode(node.a, dict);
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
        return { shape: result, ghost: [...child.ghost, ...new Array(result.length - childStrokes).fill(false)], regions };
    }

    if (node.op === 'flr' || node.op === 'fud' || node.op === 'fb') {
        const result = flip(child.shape, node.op !== 'fud', node.op !== 'flr');
        const resultBox = bounds(result);
        const xf = transformBetween(childBox, resultBox, node.op !== 'fud', node.op !== 'flr');
        addChild(result, xf);
        return { shape: result, ghost: child.ghost, regions };
    }

    const result = repeat(child.shape, node.op as UnOp);
    const firstCopy: Shape = result.slice(0, childStrokes);
    addChild(firstCopy);
    return {
        shape: result,
        ghost: result.map((_, index) => child.ghost[index % Math.max(1, childStrokes)] ?? false),
        regions,
    };
}

/** 计算一个格子的可渲染字形和所有可交互区域（坐标已归一化到 [-1,1]）。 */
export function layoutCell(node: EditorNode, dict: Dictionary): CellLayout {
    if (node.kind === 'line') return { shape: [], regions: [] };

    const laid = layoutNode(node, dict);
    const ink: Shape = laid.shape.filter((_, index) => !laid.ghost[index]);

    // 一个实心笔画都没有（比如刚拖出来一个 ud，两个参数都还空着）：
    // 用占位方块的位置来定位空位，否则会出现「只有一个虚线框」的情况。
    const ref: Shape = ink.length > 0 ? ink : laid.shape;
    if (ref.length === 0) {
        return { shape: [], regions: [] };
    }

    const inkBox = bounds(ref);
    const normalized = normalize(ref);
    const normBox = bounds(normalized);

    // 用 ink 自身的变换把区域一起搬过去
    const scale = (normBox.maxX - normBox.minX) / Math.max(inkBox.maxX - inkBox.minX, 1e-6);
    const ox = normBox.minX - inkBox.minX * scale;
    const oy = normBox.minY - inkBox.minY * scale;
    const xf: Xf = { sx: scale, sy: scale, ox, oy };

    return {
        shape: ink.length > 0 ? normalized : [],
        regions: laid.regions.map((region) => ({ ...region, box: applyXf(xf, region.box) })),
    };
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
