import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Tag } from 'antd';
import { CopyOutlined } from '@ant-design/icons';
import { dictionary } from '../data';
import { layoutCell, layoutSentenceCell } from '../xing/layout';
import { bounds } from '../xing/geometry';
import { sentenceMetrics, shapeToPath } from '../xing/render';
import { normalizeRenderSettings, type RenderSettings } from '../xing/renderSettings';
import { Glyph } from './Glyph';
import type { EditorNode } from '../xing/editor';
import type { BinOp, UnOp } from '../xing/geometry';
import { BIN_LABEL_KEYS, UN_LABEL_KEYS } from './labels';
import { useT } from '../i18n';
import type { MessageKey } from '../i18n';
import { isNativeCopyTarget, orderedCells, type CellAddress, type CellBatch } from './multiselect';
export type { CellAddress, CellBatch } from './multiselect';



/* ================================================================== *
 * 函数菜单
 * ================================================================== */

type FnKey = `bin:${BinOp}` | `un:${UnOp}` | 'exp';

interface FnSpec {
    key: FnKey;
    label: MessageKey;
}

const FN_SPECS: FnSpec[] = [
    ...(['lr', 'ud'] as BinOp[]).map((op) => ({ key: `bin:${op}` as FnKey, label: BIN_LABEL_KEYS[op] })),
    ...(['oi', 'ou', 'od', 'ol', 'or', 'our', 'oul', 'odr', 'odl'] as BinOp[]).map((op) => ({
        key: `bin:${op}` as FnKey,
        label: BIN_LABEL_KEYS[op],
    })),
    { key: 'bin:over', label: BIN_LABEL_KEYS.over },
    ...(['d', 'vd', 't', 'q', 'shrink'] as UnOp[]).map((op) => ({
        key: `un:${op}` as FnKey,
        label: UN_LABEL_KEYS[op],
    })),
    ...(['flr', 'fud', 'fb'] as UnOp[]).map((op) => ({
        key: `un:${op}` as FnKey,
        label: UN_LABEL_KEYS[op],
    })),
    { key: 'exp', label: 'labels.fn.exp' },
];

/** 用两个小方块示意结构关系。 */
function FnIcon({ op }: { op: string }) {
    const box = (x: number, y: number, w: number, h: number, key: string, fill = false) => (
        <rect
            key={key}
            x={x}
            y={y}
            width={w}
            height={h}
            rx={1.5}
            fill={fill ? '#d9b36c' : 'none'}
            stroke="#d9b36c"
            strokeWidth={1.4}
        />
    );

    if (op === 'bin:lr' || op === 'un:d')
        return (
            <svg width={26} height={26} viewBox="0 0 26 26">
                {box(2, 6, 9, 14, 'a')}
                {box(15, 6, 9, 14, 'b')}
            </svg>
        );
    if (op === 'bin:ud' || op === 'un:vd')
        return (
            <svg width={26} height={26} viewBox="0 0 26 26">
                {box(6, 2, 14, 9, 'a')}
                {box(6, 15, 14, 9, 'b')}
            </svg>
        );
    if (op === 'un:t')
        return (
            <svg width={26} height={26} viewBox="0 0 26 26">
                {box(8, 2, 10, 10, 'a')}
                {box(2, 14, 10, 10, 'b')}
                {box(14, 14, 10, 10, 'c')}
            </svg>
        );
    if (op === 'un:q')
        return (
            <svg width={26} height={26} viewBox="0 0 26 26">
                {box(2, 2, 10, 10, 'a')}
                {box(14, 2, 10, 10, 'b')}
                {box(2, 14, 10, 10, 'c')}
                {box(14, 14, 10, 10, 'd')}
            </svg>
        );
    if (op === 'un:shrink')
        return (
            <svg width={26} height={26} viewBox="0 0 26 26">
                {box(7, 7, 12, 12, 'a')}
            </svg>
        );
    if (op === 'bin:over')
        return (
            <svg width={26} height={26} viewBox="0 0 26 26">
                {box(3, 3, 14, 14, 'a')}
                {box(9, 9, 14, 14, 'b')}
            </svg>
        );
    if (op.startsWith('bin:')) {
        const relation = op.slice(4);
        const pos: Record<string, [number, number]> = {
            ou: [9, 3],
            od: [9, 15],
            ol: [3, 9],
            or: [15, 9],
            our: [15, 3],
            oul: [3, 3],
            odr: [15, 15],
            odl: [3, 15],
        };
        const [ix, iy] = pos[relation] ?? [9, 9];
        return (
            <svg width={26} height={26} viewBox="0 0 26 26">
                {box(2, 2, 22, 22, 'outer')}
                {box(ix, iy, 8, 8, 'inner', true)}
            </svg>
        );
    }
    if (op === 'un:flr' || op === 'un:fud' || op === 'un:fb')
        return (
            <svg width={26} height={26} viewBox="0 0 26 26">
                {box(7, 7, 12, 12, 'a')}
                <g fill="none" stroke="#d9b36c" strokeWidth={1.2} strokeLinecap="round" strokeLinejoin="round">
                    {op === 'un:flr' ? <path d="M9 13H17 M11 11L9 13L11 15 M15 11L17 13L15 15" />
                        : op === 'un:fud' ? <path d="M13 9V17 M11 11L13 9L15 11 M11 15L13 17L15 15" />
                        : <path d="M16.5 11.5A4 4 0 1 0 16.5 15 M16.5 9V12H13.5" />}
                </g>
            </svg>
        );
    return (
        <svg width={26} height={26} viewBox="0 0 26 26">
            {box(5, 10, 16, 12, 'a')}
            {box(3, 3, 20, 3, 'bar')}
        </svg>
    );
}

export function FunctionMenu({ onApply }: { onApply?: (key: string) => void }) {
    const t = useT();
    return (
        <div className="fn-menu">
            {FN_SPECS.map((spec) => (
                <button
                    key={spec.key}
                    type="button"
                    className="fn-chip"
                    draggable
                    data-fn={spec.key}
                    onDragStart={(event) => {
                        event.dataTransfer.setData(FN_MIME, spec.key);
                        event.dataTransfer.effectAllowed = 'copy';
                    }}
                    onClick={() => onApply?.(spec.key)}
                >
                    <FnIcon op={spec.key} />
                    <span>{t(spec.label)}</span>
                </button>
            ))}
        </div>
    );
}


const FN_MIME = 'text/xing-fn';

export interface NodeRef {
    row: number;
    col: number;
    path: number[];
    /** 从哪块纸拖出来的：board=书写板，clip=剪切板 */
    from?: 'board' | 'clip';
    copy?: boolean;
}

export type DropPayload = {
    word?: string;
    dsl?: string;
    fn?: string;
    cell?: { row: number; col: number; from?: 'board' | 'clip'; copy?: boolean };
    node?: NodeRef;
    batch?: CellBatch;
};

export function readPayload(event: React.DragEvent): DropPayload {
    const word = event.dataTransfer.getData('text/xing-word') || undefined;
    const fn = event.dataTransfer.getData('text/xing-fn') || undefined;
    const cellRaw = event.dataTransfer.getData('text/xing-cell');
    const cell = cellRaw ? (JSON.parse(cellRaw) as NonNullable<DropPayload['cell']>) : undefined;
    const nodeRaw = event.dataTransfer.getData('text/xing-node');
    const node = nodeRaw ? (JSON.parse(nodeRaw) as NodeRef) : undefined;
    const dsl = event.dataTransfer.getData('text/xing-dsl') || undefined;
    const batchRaw = event.dataTransfer.getData('text/xing-batch');
    let batch: CellBatch | undefined;
    try {
        const parsed = batchRaw ? JSON.parse(batchRaw) as CellBatch : undefined;
        if (parsed && Array.isArray(parsed.cells)) batch = { ...parsed, cells: orderedCells(parsed.cells) };
    } catch { /* External/malformed drag data is ignored. */ }
    const copy = event.ctrlKey || event.metaKey;
    if (cell) cell.copy = !!cell.copy || copy;
    if (node) node.copy = !!node.copy || copy;
    if (batch) batch.copy = !!batch.copy || copy;
    return { word, dsl, fn, cell, node, batch };
}


/* ================================================================== *
 * 结构画布：函数框 + 参数空位 + 方形字形（所见即所得）
 * ================================================================== */

const SIZE = 176;
const HEADER_H = 15;
/** 归一化坐标 [-1.1,1.1] -> 像素。 */
const toPx = (value: number, size: number): number => ((value + 1.1) / 2.2) * size;

type Boxes = Map<string, { minX: number; maxX: number; minY: number; maxY: number }>;

const pathKey = (path: number[]): string => path.join('.');

/** 把一个字形铺满给定像素盒（viewBox 用字形自己的包围盒，绝不拉伸）。 */
function PlacedGlyph({
    shape,
    width,
    height,
    stroke = '#FFE6B3',
}: {
    shape: import('../xing/geometry').Shape;
    width: number;
    height: number;
    stroke?: string;
}) {
    const box = bounds(shape);
    const pad = 0.02;
    const w = Math.max(box.maxX - box.minX, 1e-3);
    const h = Math.max(box.maxY - box.minY, 1e-3);
    return (
        <svg
            width={Math.max(width, 2)}
            height={Math.max(height, 2)}
            viewBox={`${box.minX - pad} ${-(box.maxY + pad)} ${w + pad * 2} ${h + pad * 2}`}
            style={{ display: 'block' }}
        >
            <path
                d={shapeToPath(shape)}
                fill="none"
                stroke={stroke}
                strokeWidth={0.086}
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </svg>
    );
}

interface NodeBoxProps {
    node: EditorNode;
    path: number[];
    box: { minX: number; maxX: number; minY: number; maxY: number };
    boxes: Boxes;
    size: number;
    selectedPath: number[] | null;
    onSelect: (path: number[]) => void;
    onDropAt: (path: number[], payload: DropPayload) => void;
    depth: number;
    /** 父节点在画布上的绝对像素位置（子节点坐标要减掉它）。 */
    originX: number;
    originY: number;
    /** 每个函数节点「外框顶部」的像素位置（含标题栏，会撑开父框）。 */
    frameTops: Map<string, number>;
    /** 只提供点选/拖放热区，不画字形和框（用于一元结构里已经被画进合成结果的那份）。 */
    overlay?: boolean;
    /** 这一格在纸面上的位置，拖动节点时要带上。 */
    cellRef: { row: number; col: number };
    /** 每个节点在 cell 坐标系里的字形（来自 layout，保证比例和线宽一致）。 */
    draws: Map<string, import('../xing/geometry').Shape>;
    /** 这块纸是书写板还是剪切板。 */
    source: 'board' | 'clip';
    /** 悬停时点「复制」的回调（没有则不显示复制按钮）。 */
    onCopy?: (path: number[]) => void;
}

function NodeBox({
    node,
    path,
    box,
    boxes,
    size,
    selectedPath,
    onSelect,
    onDropAt,
    depth,
    originX,
    originY,
    frameTops,
    overlay = false,
    cellRef,
    draws,
    source,
    onCopy,
}: NodeBoxProps) {
    const t = useT();
    const [hover, setHover] = useState(false);
    const key = pathKey(path);
    const absLeft = toPx(box.minX, size);
    const absTop = toPx(-box.maxY, size);
    const contentWidth = Math.max(2, toPx(box.maxX, size) - absLeft);
    const contentHeight = Math.max(2, toPx(-box.minY, size) - absTop);

    const isFunction = node.kind === 'bin' || node.kind === 'un' || node.kind === 'exp';
    const contentBottom = toPx(-box.minY, size);

    // 函数外框的顶部：会向上撑开，把里层函数的标题栏一起包进来。
    const ownFrameTop = isFunction ? (frameTops.get(key) ?? absTop - HEADER_H) : absTop;
    const headAbove = Math.max(0, absTop - ownFrameTop);

    const left = absLeft - originX;
    const top = ownFrameTop - originY;
    const width = contentWidth;
    const height = Math.max(2, contentBottom - ownFrameTop);
    const selected = selectedPath !== null && pathKey(selectedPath) === key;

    const dropProps = {
        onDragOver: (event: React.DragEvent) => {
            event.preventDefault();
            event.stopPropagation();
            setHover(true);
        },
        onDragLeave: () => setHover(false),
        onDrop: (event: React.DragEvent) => {
            event.preventDefault();
            event.stopPropagation();
            setHover(false);
            const payload = readPayload(event);
            if (
                payload.word !== undefined || payload.dsl !== undefined ||
                payload.fn !== undefined ||
                payload.node !== undefined || payload.cell !== undefined || payload.batch !== undefined
            ) {
                onDropAt(path, payload);
            }
        },
    };

    // 除了整格（path 为空）以外，节点自己可以直接拖动
    // 拖动从哪开始决定拖什么：
    // 在字形/函数框上开始 = 拖这个字/函数本身（占用整格时也一样）；
    // 在格子边缘的空白处开始 = 拖整个格子（由外层 .grid-square 处理）。
    const dragProps = {
        draggable: true,
        onDragStart: (event: React.DragEvent) => {
            event.stopPropagation();
            event.dataTransfer.setData(
                'text/xing-node',
                JSON.stringify({ ...cellRef, path, from: source, copy: event.ctrlKey || event.metaKey }),
            );
            event.dataTransfer.effectAllowed = 'copyMove';
        },
        onMouseDown: (event: React.MouseEvent) => event.stopPropagation(),
    };

    const select = (event: React.MouseEvent) => {
        event.stopPropagation();
        onSelect(path);
    };

    const title =
        node.kind === 'bin'
            ? `${t(BIN_LABEL_KEYS[node.op])}${node.mod ? ` · ${node.mod}` : ''}`
            : node.kind === 'un'
              ? t(UN_LABEL_KEYS[node.op])
              : node.kind === 'exp'
                ? t('labels.fn.expPower', { power: node.power })
                : undefined;

    if (overlay) {
        const overlayTop = isFunction ? (frameTops.get(key) ?? absTop - HEADER_H) : absTop;
        const isSlot = node.kind === 'empty' || node.kind === 'line';
        return (
            <div
                className={`nbox ${isSlot ? 'nbox-slot' : 'nbox-overlay'} ${
                    selected ? 'nbox-selected' : ''
                } ${hover ? 'nbox-hover' : ''}`}
                data-path={key === '' ? 'root' : key}
                style={{
                    left: absLeft - originX,
                    top: overlayTop - originY,
                    width: contentWidth,
                    height: Math.max(2, contentBottom - overlayTop),
                    zIndex: 2 + depth,
                }}
                onClick={select}
                {...dropProps}
                {...dragProps}
            >
                {title !== undefined ? (
                    <div
                        className={`nbox-head ${selected ? 'nbox-head-selected' : ''}`}
                        style={{ top: 0, height: HEADER_H }}
                        title={title}
                    >
                        {title}
                    </div>
                ) : null}
                {isSlot ? <span className="nbox-slot-label">{t('editor.dropHere')}</span> : null}
                {node.kind === 'bin'
                    ? [0, 1].map((index) => {
                          const childBox = boxes.get(pathKey([...path, index]));
                          if (!childBox) return null;
                          return (
                              <NodeBox
                                  key={index}
                                  node={index === 0 ? node.a : node.b}
                                  path={[...path, index]}
                                  box={childBox}
                                  boxes={boxes}
                                  size={size}
                                  selectedPath={selectedPath}
                                  onSelect={onSelect}
                                  onDropAt={onDropAt}
                                  depth={depth + 1}
                                  originX={absLeft}
                                  originY={ownFrameTop}
                                  overlay
                                  cellRef={cellRef}
                                  draws={draws}
                                  frameTops={frameTops}
                                  source={source}
                                  onCopy={onCopy}
                              />
                          );
                      })
                    : null}
                {node.kind === 'un' || node.kind === 'exp'
                    ? (() => {
                          const childBox = boxes.get(pathKey([...path, 0]));
                          if (!childBox) return null;
                          return (
                              <NodeBox
                                  node={node.a}
                                  path={[...path, 0]}
                                  box={childBox}
                                  boxes={boxes}
                                  size={size}
                                  selectedPath={selectedPath}
                                  onSelect={onSelect}
                                  onDropAt={onDropAt}
                                  depth={depth + 1}
                                  originX={absLeft}
                                  originY={ownFrameTop}
                                  overlay
                                  cellRef={cellRef}
                                  draws={draws}
                                  frameTops={frameTops}
                                  source={source}
                                  onCopy={onCopy}
                              />
                          );
                      })()
                    : null}
            </div>
        );
    }

    const shell = (
        className: string,
        children: React.ReactNode,
        title?: string,
    ) => (
        <div
            className={`nbox ${className} ${selected ? 'nbox-selected' : ''} ${
                hover ? 'nbox-hover' : ''
            }`}
            data-path={key === '' ? 'root' : key}
            style={{ left, top, width, height, zIndex: 2 + depth }}
            onClick={select}
            {...dropProps}
            {...dragProps}
        >
            {title !== undefined ? (
                <div
                    className={`nbox-head ${selected ? 'nbox-head-selected' : ''}`}
                    style={{ top: 0, height: HEADER_H }}
                    title={title}
                >
                    {title}
                </div>
            ) : null}
            {onCopy !== undefined ? (
                <span
                    className="nbox-copy"
                    title={t('editor.copyToClipboard')}
                    role="button"
                    onPointerDown={(event) => event.stopPropagation()}
                    onMouseDown={(event) => event.stopPropagation()}
                    draggable={false}
                    onDragStart={(event) => { event.preventDefault(); event.stopPropagation(); }}
                    onClick={(event) => {
                        event.stopPropagation();
                        onCopy(path);
                    }}
                >
                    <CopyOutlined />
                </span>
            ) : null}
            {children}
        </div>
    );

    if (node.kind === 'word') {
        const glyph = draws.get(key);
        // 作为函数参数时，画一个细实线框表示「这里是它的参数」
        const param = path.length > 0 ? ' nbox-param' : '';
        return shell(
            `nbox-word${param}`,
            glyph === undefined ? null : (
                <PlacedGlyph shape={glyph} width={contentWidth} height={contentHeight} />
            ),
        );
    }

    if (node.kind === 'empty') {
        return shell(
            'nbox-slot',
            <span className="nbox-slot-label">{t('editor.dropHere')}</span>,
        );
    }

    if (node.kind === 'bin') {
        const childA = boxes.get(pathKey([...path, 0]));
        const childB = boxes.get(pathKey([...path, 1]));
        return shell(
            'nbox-fn',
            <>
                {childA ? (
                    <NodeBox
                        node={node.a}
                        path={[...path, 0]}
                        box={childA}
                        boxes={boxes}
                        size={size}
                        selectedPath={selectedPath}
                        onSelect={onSelect}
                        onDropAt={onDropAt}
                        depth={depth + 1}
                        originX={absLeft}
                        originY={ownFrameTop}
                        cellRef={cellRef}
                        draws={draws}
                        frameTops={frameTops}
                        source={source}
                        onCopy={onCopy}
                    />
                ) : null}
                {childB ? (
                    <NodeBox
                        node={node.b}
                        path={[...path, 1]}
                        box={childB}
                        boxes={boxes}
                        size={size}
                        selectedPath={selectedPath}
                        onSelect={onSelect}
                        onDropAt={onDropAt}
                        depth={depth + 1}
                        originX={absLeft}
                        originY={ownFrameTop}
                        cellRef={cellRef}
                        draws={draws}
                        frameTops={frameTops}
                        source={source}
                        onCopy={onCopy}
                    />
                ) : null}
            </>,
            title,
        );
    }

    // 一元 / 指数：整块画出来，子部件用透明区域承接拖放
    if (node.kind === 'line') return null;
    const shape = draws.get(key) ?? null;
    const childBox = boxes.get(pathKey([...path, 0]));
    return shell(
        `nbox-fn nbox-unary${path.length > 0 ? ' nbox-param' : ''}`,
        <>
            {shape !== null && shape.length > 0 ? (
                <div
                    style={{
                        position: 'absolute',
                        left: 0,
                        top: headAbove,
                        width: contentWidth,
                        height: contentHeight,
                    }}
                >
                    <PlacedGlyph shape={shape} width={contentWidth} height={contentHeight} />
                </div>
            ) : null}
            {childBox ? (
                <NodeBox
                    node={node.a}
                    path={[...path, 0]}
                    box={childBox}
                    boxes={boxes}
                    size={size}
                    selectedPath={selectedPath}
                    onSelect={onSelect}
                    onDropAt={onDropAt}
                    depth={depth + 1}
                    originX={absLeft}
                    originY={ownFrameTop}
                    overlay
                    cellRef={cellRef}
                    draws={draws}
                    frameTops={frameTops}
                    source={source}
                    onCopy={onCopy}
                />
            ) : null}
        </>,
        title,
    );
}

interface CellCanvasProps {
    node: EditorNode;
    cellRef: { row: number; col: number };
    source: 'board' | 'clip';
    onCopy?: (path: number[]) => void;
    selectedPath: number[] | null;
    onSelect: (path: number[]) => void;
    onDropAt: (path: number[], payload: DropPayload) => void;
    onDropRoot: (payload: DropPayload) => void;
    size?: number;
}

/** 一个格子的结构画布：字形按最终位置摆放，函数画成框，空位按真实尺寸留白。 */
export function CellCanvas({
    node,
    cellRef,
    source,
    onCopy,
    selectedPath,
    onSelect,
    onDropAt,
    onDropRoot,
    size = SIZE,
}: CellCanvasProps) {
    const layout = useMemo(() => layoutCell(node, dictionary, { spreadOver: true }), [node]);

    const pad = 16;
    const inner = Math.max(40, size - pad * 2);

    const draws = useMemo(() => layout.draws, [layout]);

    // 每个函数外框的顶部：向上撑开，把里层函数的标题栏包进去。
    const frameTops = useMemo(() => {
        const map = new Map<string, number>();
        const contentTop = (path: number[]): number => {
            if (path.length === 0) return toPx(-layout.frame.maxY, inner);
            const box = layout.regions.find((region) => pathKey(region.path) === pathKey(path))?.box;
            return box === undefined ? 0 : toPx(-box.maxY, inner);
        };

        const walk = (node: EditorNode, path: number[]): number => {
            const key = pathKey(path);
            const top = contentTop(path);
            if (node.kind === 'bin' || node.kind === 'un' || node.kind === 'exp') {
                // 所有函数都要先计算后代，父标题必须位于子框（含标题）之上。
                const children = node.kind === 'bin' ? [node.a, node.b] : [node.a];
                let highest = top;
                children.forEach((child, index) => {
                    highest = Math.min(highest, walk(child, [...path, index]));
                });
                const frameTop = highest - HEADER_H;
                map.set(key, frameTop);
                return frameTop;
            }
            return top;
        };

        walk(node, []);
        return map;
    }, [layout, node, inner]);

    const boxes: Boxes = useMemo(() => {
        const map: Boxes = new Map();
        for (const region of layout.regions) map.set(pathKey(region.path), region.box);
        return map;
    }, [layout]);

    const rootBox = layout.frame;

    return (
        <div
            className="cell-stage"
            style={{ width: size, height: size }}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
                event.preventDefault();
                event.stopPropagation();
                const payload = readPayload(event);
                if (Object.values(payload).some((value) => value !== undefined)) onDropRoot(payload);
            }}
        >
            <div className="cell-inner" style={{ inset: pad }}>
                <NodeBox
                    node={node}
                    path={[]}
                    box={rootBox}
                    boxes={boxes}
                    size={inner}
                    selectedPath={selectedPath}
                    onSelect={onSelect}
                    onDropAt={onDropAt}
                    depth={0}
                    originX={0}
                    originY={0}
                    cellRef={cellRef}
                    draws={draws}
                    frameTops={frameTops}
                    source={source}
                    onCopy={onCopy}
                />
            </div>
        </div>
    );
}

interface GridEditorProps {
    rows: EditorNode[][];
    selection: { row: number; col: number; path: number[] } | null;
    onSelectCell: (row: number, col: number) => void;
    onSelectPath: (row: number, col: number, path: number[]) => void;
    onDropAt: (row: number, col: number, path: number[], payload: DropPayload) => void;
    onDropCell: (row: number, col: number, payload: DropPayload) => void;
    onMoveCell: (from: { row: number; col: number }, to: { row: number; col: number }) => void;
    onAddCell: (row: number, payload?: DropPayload) => void;
    onAddRow: (payload?: DropPayload) => void;
    onDeleteCell: (row: number, col: number) => void;
    onInsertCell: (row: number, index: number, payload: DropPayload) => void;
    onCopyNode: (row: number, col: number, path: number[]) => void;
    onMoveCellTo: (from: { row: number; col: number }, row: number, index: number) => void;
    onBlankDrop: (payload: DropPayload) => void;
    onInsertRow: (index: number, payload?: DropPayload) => void;
    selectedCells?: CellAddress[];
    onSelectedCellsChange?: (cells: CellAddress[]) => void;
    onCopyCells?: (cells: CellAddress[]) => void;
}

export function GridEditor({
    rows,
    selection,
    onSelectCell,
    onSelectPath,
    onDropAt,
    onDropCell,
    onMoveCell,
    onAddCell,
    onAddRow,
    onDeleteCell,
    onInsertCell,
    onMoveCellTo,
    onBlankDrop,
    onCopyNode,
    onInsertRow,
    selectedCells = [],
    onSelectedCellsChange,
    onCopyCells,
}: GridEditorProps) {
    const t = useT();
    const [hoverCell, setHoverCell] = useState<string | null>(null);
    const [hoverZone, setHoverZone] = useState<string | null>(null);
    const selected = orderedCells(selectedCells).filter(({ row, col }) => rows[row]?.[col] !== undefined);
    const selectedKeys = new Set(selected.map(({ row, col }) => `${row}-${col}`));
    const [marquee, setMarquee] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
    const marqueeRef = useRef<{ pointerId: number; x: number; y: number; clientX: number; clientY: number } | null>(null);
    const selectionChangeRef = useRef(onSelectedCellsChange);
    selectionChangeRef.current = onSelectedCellsChange;
    const suppressClickRef = useRef(false);

    useEffect(() => {
        const copy = (event: KeyboardEvent) => {
            if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'c' || isNativeCopyTarget(event.target)) return;
            if (!selected.length || !onCopyCells) return;
            event.preventDefault();
            onCopyCells(selected);
        };
        window.addEventListener('keydown', copy);
        return () => window.removeEventListener('keydown', copy);
    }, [selectedCells, rows, onCopyCells]);

    const acceptDrop = (event: React.DragEvent, action: (payload: DropPayload) => void) => {
        event.preventDefault();
        event.stopPropagation();
        const payload = readPayload(event);
        setHoverCell(null);
        action(payload);
    };

    const scrollRef = useRef<HTMLDivElement>(null);
    const panRef = useRef<{
        pointerId: number;
        button: number;
        x: number;
        y: number;
        left: number;
        top: number;
        element: HTMLDivElement;
    } | null>(null);

    const stopPan = useCallback(() => {
        const pan = panRef.current;
        if (!pan) return;
        panRef.current = null;
        pan.element.classList.remove('grid-panning');
        if (pan.element.hasPointerCapture(pan.pointerId)) {
            pan.element.releasePointerCapture(pan.pointerId);
        }
    }, []);

    useEffect(() => {
        const move = (event: PointerEvent) => {
            const pan = panRef.current;
            if (!pan || event.pointerId !== pan.pointerId) return;
            // 某些平台可能漏发松键事件；下一次移动也能终止平移。
            const buttonMask = pan.button === 1 ? 4 : 1;
            if ((event.buttons & buttonMask) === 0) {
                stopPan();
                return;
            }
            event.preventDefault();
            pan.element.scrollLeft = pan.left - (event.clientX - pan.x);
            pan.element.scrollTop = pan.top - (event.clientY - pan.y);
        };
        const endPointer = (event: PointerEvent) => {
            if (event.pointerId === panRef.current?.pointerId) stopPan();
        };
        const mouseUp = (event: MouseEvent) => {
            // 多键同时按下时，pointerup 只在最后一个键松开时触发。
            if (event.button !== panRef.current?.button) return;
            if (event.button === 1) event.preventDefault();
            stopPan();
        };
        const visibility = () => {
            if (document.visibilityState !== 'visible') stopPan();
        };
        window.addEventListener('pointermove', move, { capture: true, passive: false });
        window.addEventListener('pointerup', endPointer, true);
        window.addEventListener('pointercancel', endPointer, true);
        window.addEventListener('lostpointercapture', endPointer, true);
        window.addEventListener('mouseup', mouseUp, true);
        window.addEventListener('blur', stopPan);
        document.addEventListener('visibilitychange', visibility);
        return () => {
            stopPan();
            window.removeEventListener('pointermove', move, true);
            window.removeEventListener('pointerup', endPointer, true);
            window.removeEventListener('pointercancel', endPointer, true);
            window.removeEventListener('lostpointercapture', endPointer, true);
            window.removeEventListener('mouseup', mouseUp, true);
            window.removeEventListener('blur', stopPan);
            document.removeEventListener('visibilitychange', visibility);
        };
    }, [stopPan]);

    useEffect(() => {
        let frame: number | null = null;
        let selectionKey = '';
        const cancelFrame = () => {
            if (frame === null) return;
            cancelAnimationFrame(frame);
            frame = null;
        };
        const update = () => {
            const drag = marqueeRef.current;
            const el = scrollRef.current;
            if (!drag || !el) return;
            const rect = el.getBoundingClientRect();
            const x = drag.clientX - rect.left - el.clientLeft + el.scrollLeft;
            const y = drag.clientY - rect.top - el.clientTop + el.scrollTop;
            const box = { left: Math.min(x, drag.x), top: Math.min(y, drag.y), width: Math.abs(x - drag.x), height: Math.abs(y - drag.y) };
            setMarquee(box);
            const cells: CellAddress[] = [];
            for (const cell of el.querySelectorAll<HTMLElement>('[data-cell]')) {
                const cr = cell.getBoundingClientRect();
                const left = cr.left - rect.left - el.clientLeft + el.scrollLeft;
                const top = cr.top - rect.top - el.clientTop + el.scrollTop;
                if (left < box.left + box.width && left + cr.width > box.left && top < box.top + box.height && top + cr.height > box.top) {
                    const [row, col] = cell.dataset.cell!.split('-').map(Number);
                    cells.push({ row, col });
                }
            }
            const nextSelection = orderedCells(cells);
            const nextKey = nextSelection.map(({ row, col }) => `${row}-${col}`).join(',');
            if (nextKey !== selectionKey) {
                selectionKey = nextKey;
                selectionChangeRef.current?.(nextSelection);
            }
        };
        const scheduleUpdate = () => {
            if (!marqueeRef.current || frame !== null) return;
            frame = requestAnimationFrame(() => {
                frame = null;
                update();
            });
        };
        const move = (event: PointerEvent) => {
            const drag = marqueeRef.current;
            if (!drag || event.pointerId !== drag.pointerId) return;
            if (!(event.buttons & 1)) { end(); return; }
            event.preventDefault();
            drag.clientX = event.clientX;
            drag.clientY = event.clientY;
            scheduleUpdate();
        };
        const end = () => {
            cancelFrame();
            const drag = marqueeRef.current;
            marqueeRef.current = null;
            selectionKey = '';
            setMarquee(null);
            if (drag && scrollRef.current?.hasPointerCapture(drag.pointerId)) scrollRef.current.releasePointerCapture(drag.pointerId);
        };
        const up = (event: PointerEvent) => {
            const drag = marqueeRef.current;
            if (!drag || event.pointerId !== drag.pointerId) return;
            drag.clientX = event.clientX;
            drag.clientY = event.clientY;
            cancelFrame();
            update();
            end();
        };
        const cancel = (event: PointerEvent) => { if (event.pointerId === marqueeRef.current?.pointerId) end(); };
        const el = scrollRef.current;
        window.addEventListener('pointermove', move, { capture: true, passive: false });
        window.addEventListener('pointerup', up, true);
        window.addEventListener('pointercancel', cancel, true);
        window.addEventListener('lostpointercapture', cancel, true);
        window.addEventListener('blur', end);
        el?.addEventListener('scroll', scheduleUpdate);
        return () => {
            end();
            window.removeEventListener('pointermove', move, true);
            window.removeEventListener('pointerup', up, true);
            window.removeEventListener('pointercancel', cancel, true);
            window.removeEventListener('lostpointercapture', cancel, true);
            window.removeEventListener('blur', end);
            el?.removeEventListener('scroll', scheduleUpdate);
        };
    }, []);

    // 新增格子/行之后，把选中的那格滚进可视区
    useEffect(() => {
        const container = scrollRef.current;
        if (container === null || selection === null) return;
        const cell = container.querySelector(
            `[data-cell="${selection.row}-${selection.col}"]`,
        );
        if (cell === null) return;

        const cellRect = cell.getBoundingClientRect();
        const rect = container.getBoundingClientRect();
        const margin = 16;

        if (cellRect.right > rect.right - margin) {
            container.scrollLeft += cellRect.right - rect.right + margin;
        } else if (cellRect.left < rect.left + margin) {
            container.scrollLeft -= rect.left - cellRect.left + margin;
        }
        if (cellRect.bottom > rect.bottom - margin) {
            container.scrollTop += cellRect.bottom - rect.bottom + margin;
        } else if (cellRect.top < rect.top + margin) {
            container.scrollTop -= rect.top - cellRect.top + margin;
        }
    }, [selection, rows]);

    // 空白左键框选；中键保留平移。
    const startPan = (event: React.PointerEvent<HTMLDivElement>) => {
        // 触摸和触控笔使用浏览器原生滚动，只有鼠标进入拖动平移逻辑。
        if (event.pointerType !== 'mouse') return;
        const el = scrollRef.current;
        if (!el) return;
        const target = event.target;
        const blank = target instanceof Element && !target.closest('.grid-square, button, .insert-zone, .insert-row-zone, input, textarea, [contenteditable]');
        if (event.button === 0 && blank) {
            event.preventDefault();
            suppressClickRef.current = true;
            const rect = el.getBoundingClientRect();
            const x = event.clientX - rect.left - el.clientLeft + el.scrollLeft;
            const y = event.clientY - rect.top - el.clientTop + el.scrollTop;
            marqueeRef.current = { pointerId: event.pointerId, x, y, clientX: event.clientX, clientY: event.clientY };
            setMarquee({ left: x, top: y, width: 0, height: 0 });
            onSelectedCellsChange?.([]);
            el.setPointerCapture(event.pointerId);
            return;
        }
        if (event.button !== 1) return;

        event.preventDefault();
        stopPan();
        panRef.current = {
            pointerId: event.pointerId,
            button: event.button,
            x: event.clientX,
            y: event.clientY,
            left: el.scrollLeft,
            top: el.scrollTop,
            element: el,
        };
        el.classList.add('grid-panning');
        el.setPointerCapture(event.pointerId);
    };

    return (
        <div className="grid-editor">
            <div
                className="grid-scroll"
                ref={scrollRef}
                style={{ position: 'relative' }}
                onPointerDownCapture={(event) => { suppressClickRef.current = false; startPan(event); }}
                onClickCapture={(event) => {
                    if (suppressClickRef.current) { event.stopPropagation(); suppressClickRef.current = false; }
                }}
                onDropCapture={(event) => {
                    const payload = readPayload(event);
                    if (!payload.batch) return;
                    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-cell]') : null;
                    if (!target) return;
                    const [row, col] = target.dataset.cell!.split('-').map(Number);
                    acceptDrop(event, () => onDropCell(row, col, payload));
                }}
                // Linux 的 PRIMARY 粘贴由兼容鼠标事件触发，需要在子节点之前取消。
                onMouseDownCapture={(event) => {
                    if (event.button === 1 || panRef.current) event.preventDefault();
                }}
                onMouseUpCapture={(event) => {
                    if (event.button === 1) event.preventDefault();
                }}
                onAuxClickCapture={(event) => {
                    if (event.button === 1) event.preventDefault();
                }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                    const payload = readPayload(event);
                    if (
                        payload.dsl !== undefined || payload.word !== undefined ||
                        payload.fn !== undefined ||
                        payload.cell !== undefined ||
                        payload.node !== undefined ||
                        payload.batch !== undefined
                    ) {
                        event.preventDefault();
                        onBlankDrop(payload);
                    }
                }}
            >
            {rows.map((row, rowIndex) => (
                <div key={rowIndex}>
                    <div
                        className={`insert-row-zone ${hoverZone === `row:${rowIndex}` ? 'insert-active' : ''}`}
                        onDragOver={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            setHoverZone(`row:${rowIndex}`);
                        }}
                        onDragLeave={() => setHoverZone(null)}
                        onDrop={(event) =>
                            acceptDrop(event, (payload) => {
                                setHoverZone(null);
                                onInsertRow(rowIndex, payload);
                            })
                        }
                        onClick={() => onInsertRow(rowIndex)}
                    >
                        <span className="insert-row-line" />
                    </div>
                <div className="grid-row">
                    {row.map((cell, colIndex) => {
                        const key = `${rowIndex}-${colIndex}`;
                        const isSelected = selection?.row === rowIndex && selection?.col === colIndex;
                        const isGroupSelected = selectedKeys.has(key);
                        const zone = `${rowIndex}:${colIndex}`;
                        return (
                            <div className="grid-cell-wrap" key={key}>
                            <div
                                className={`insert-zone ${hoverZone === zone ? 'insert-active' : ''}`}
                                onDragOver={(event) => {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    setHoverZone(zone);
                                }}
                                onDragLeave={() => setHoverZone(null)}
                                onDrop={(event) =>
                                    acceptDrop(event, (payload) => {
                                        setHoverZone(null);
                                        if (payload.cell && !payload.cell.copy && payload.cell.from !== 'clip') {
                                            onMoveCellTo(payload.cell, rowIndex, colIndex);
                                        } else {
                                            onInsertCell(rowIndex, colIndex, payload);
                                        }
                                    })
                                }
                            >
                                <span className="insert-line" />
                            </div>
                            <div
                                data-cell={`${rowIndex}-${colIndex}`}
                                className={`grid-square ${isSelected || isGroupSelected ? 'grid-square-selected' : ''} ${
                                    hoverCell === key ? 'grid-square-hover' : ''
                                }`}
                                style={isGroupSelected ? { outline: '3px solid #d9b36c', outlineOffset: -3, backgroundColor: 'rgba(217,179,108,0.12)' } : undefined}
                                aria-selected={isGroupSelected}
                                draggable
                                onClickCapture={(event) => {
                                    // Tool clicks must retain the group before their own handler runs.
                                    if (event.target instanceof Element && event.target.closest('button, .nbox-copy')) return;
                                    if (event.ctrlKey || event.metaKey) {
                                        event.preventDefault();
                                        event.stopPropagation();
                                        const base = selected.length ? selected : selection && rows[selection.row]?.[selection.col] !== undefined
                                            ? [{ row: selection.row, col: selection.col }] : [];
                                        const alreadySelected = base.some((cell) => cell.row === rowIndex && cell.col === colIndex);
                                        onSelectedCellsChange?.(alreadySelected
                                            ? base.filter((cell) => cell.row !== rowIndex || cell.col !== colIndex)
                                            : orderedCells([...base, { row: rowIndex, col: colIndex }]));
                                        return;
                                    }
                                    onSelectedCellsChange?.([]);
                                }}
                                onDragStartCapture={(event) => {
                                    if (!isGroupSelected || !selected.length) return;
                                    event.stopPropagation();
                                    event.dataTransfer.clearData();
                                    event.dataTransfer.setData('text/xing-batch', JSON.stringify({ cells: selected, from: 'board', copy: event.ctrlKey || event.metaKey } satisfies CellBatch));
                                    event.dataTransfer.effectAllowed = 'copyMove';
                                }}
                                onDragStart={(event) => {
                                    event.dataTransfer.setData(
                                        'text/xing-cell',
                                        JSON.stringify({ row: rowIndex, col: colIndex, from: 'board', copy: event.ctrlKey || event.metaKey }),
                                    );
                                    event.dataTransfer.effectAllowed = 'copyMove';
                                }}
                                onClick={() => onSelectCell(rowIndex, colIndex)}
                                onDragOver={(event) => {
                                    event.preventDefault();
                                    setHoverCell(key);
                                }}
                                onDragLeave={() => setHoverCell(null)}
                                onDrop={(event) =>
                                    acceptDrop(event, (payload) => {
                                        if (payload.cell && !payload.cell.copy && payload.cell.from !== 'clip') {
                                            onMoveCell(payload.cell, { row: rowIndex, col: colIndex });
                                        } else {
                                            onDropCell(rowIndex, colIndex, payload);
                                        }
                                    })
                                }
                            >
                                <CellCanvas
                                    node={cell}
                                    cellRef={{ row: rowIndex, col: colIndex }}
                                    source="board"
                                    onCopy={(path) => {
                                        if (isGroupSelected && onCopyCells) onCopyCells(selected);
                                        else onCopyNode(rowIndex, colIndex, path);
                                    }}
                                    selectedPath={isSelected ? (selection?.path ?? []) : null}
                                    onSelect={(path) => onSelectPath(rowIndex, colIndex, path)}
                                    onDropAt={(path, payload) =>
                                        onDropAt(rowIndex, colIndex, path, payload)
                                    }
                                    onDropRoot={(payload) => onDropCell(rowIndex, colIndex, payload)}
                                />
                                <button
                                    type="button"
                                    className="cell-close"
                                    aria-label={t('editor.deleteCell')}
                                    onClick={(event) => {
                                        event.stopPropagation();
                                        onDeleteCell(rowIndex, colIndex);
                                    }}
                                >
                                    ×
                                </button>
                            </div>
                            </div>
                        );
                    })}

                    <div
                        className={`insert-zone insert-tail ${hoverZone === `${rowIndex}:end` ? 'insert-active' : ''}`}
                        onDragOver={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            setHoverZone(`${rowIndex}:end`);
                        }}
                        onDragLeave={() => setHoverZone(null)}
                        onDrop={(event) =>
                            acceptDrop(event, (payload) => {
                                setHoverZone(null);
                                if (payload.cell && !payload.cell.copy && payload.cell.from !== 'clip') {
                                    onMoveCellTo(payload.cell, rowIndex, rows[rowIndex].length);
                                } else {
                                    onInsertCell(rowIndex, rows[rowIndex].length, payload);
                                }
                            })
                        }
                    >
                        <span className="insert-line" />
                    </div>

                    <button
                        type="button"
                        className="grid-add"
                        aria-label={t('editor.addCell')}
                        onDragOver={(event) => event.preventDefault()}
                        onDrop={(event) =>
                            acceptDrop(event, (payload) => onAddCell(rowIndex, payload))
                        }
                        onClick={() => onAddCell(rowIndex)}
                    >
                        ＋
                    </button>
                </div>
                </div>
            ))}

            <div
                className={`insert-row-zone insert-row-tail ${hoverZone === `row:${rows.length}` ? 'insert-active' : ''}`}
                onDragOver={(event) => {
                    event.preventDefault();
                    setHoverZone(`row:${rows.length}`);
                }}
                onDragLeave={() => setHoverZone(null)}
                onDrop={(event) =>
                    acceptDrop(event, (payload) => {
                        setHoverZone(null);
                        onInsertRow(rows.length, payload);
                    })
                }
                onClick={() => onInsertRow(rows.length)}
            >
                <span className="insert-row-line" />
            </div>

            <button
                type="button"
                className="grid-add-row"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => acceptDrop(event, (payload) => onAddRow(payload))}
                onClick={() => onAddRow()}
            >
                ＋ {t('editor.addRow')}
            </button>

            {marquee ? <div aria-hidden style={{ position: 'absolute', pointerEvents: 'none', zIndex: 100, border: '1px solid #d9b36c', background: 'rgba(217,179,108,0.18)', ...marquee }} /> : null}
            </div>
        </div>
    );
}

interface RenderViewProps {
    rows: EditorNode[][];
    fg: string;
    bg: string;
    size?: number;
    highlight?: { row: number; col: number } | null;
    onPick?: (row: number, col: number) => void;
    renderSettings?: RenderSettings;
}

// Parsed drafts share unchanged nodes. Weak keys release layouts with old drafts.
const sentenceLayouts = new WeakMap<EditorNode, ReturnType<typeof layoutSentenceCell>>();
function cachedSentenceLayout(cell: EditorNode) {
    let layout = sentenceLayouts.get(cell);
    if (!layout) { layout = layoutSentenceCell(cell, dictionary); sentenceLayouts.set(cell, layout); }
    return layout;
}

/** 渲染视图：只显示最终效果，等比、无编辑痕迹。 */
export function RenderView({ rows, fg, bg, size = 148, highlight, onPick, renderSettings }: RenderViewProps) {
    // Cursor/highlight and color changes must not rebuild every glyph's geometry.
    const layouts = useMemo(() => rows.map(row => row.map(cachedSentenceLayout)), [rows]);
    const settings = normalizeRenderSettings(renderSettings, { stroke: fg, background: bg });
    const glyphSize = size * settings.glyphScale;
    const { inset, cellStep, lineGap, letterGap } = sentenceMetrics(glyphSize, settings.lineSpacing, settings.letterSpacing);
    return (
        <div className="render-view" style={{ background: settings.background, gap: lineGap, width: 'max-content', minWidth: '100%' }}>
            {rows.map((row, rowIndex) => (
                <div
                    className="render-row"
                    key={rowIndex}
                    style={{ gap: letterGap, minHeight: cellStep }}
                >
                    {row.map((cell, colIndex) => {
                        const layout = layouts[rowIndex][colIndex];
                        const selected =
                            highlight?.row === rowIndex && highlight?.col === colIndex;
                        return (
                            <div
                                key={`${rowIndex}-${colIndex}`}
                                className={`render-cell ${selected ? 'render-cell-selected' : ''}`}
                                style={{ padding: Math.max(0, inset - 1), flexShrink: 0, boxSizing: 'border-box', width: cellStep, height: cellStep }}
                                onClick={() => onPick?.(rowIndex, colIndex)}
                            >
                                {layout.shape.length > 0 ? (
                                    <Glyph shape={layout.shape} size={glyphSize} stroke={settings.stroke} strokeWidth={settings.strokeWidth} normalize={false} />
                                ) : (
                                    <div style={{ width: glyphSize, height: glyphSize }} />
                                )}
                            </div>
                        );
                    })}
                </div>
            ))}
        </div>
    );
}
