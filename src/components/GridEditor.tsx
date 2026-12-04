import { useMemo, useState } from 'react';
import { Button, Tag, Typography } from 'antd';
import { dictionary } from '../data';
import { layoutCell, boxRect } from '../xing/layout';
import { shapeToPath } from '../xing/render';
import { Glyph } from './Glyph';
import type { EditorNode } from '../xing/editor';
import type { BinOp, UnOp } from '../xing/geometry';
import { BIN_LABELS, UN_LABELS } from './labels';


const { Text } = Typography;

/* ================================================================== *
 * 函数菜单
 * ================================================================== */

type FnKey = `bin:${BinOp}` | `un:${UnOp}` | 'exp';

interface FnSpec {
    key: FnKey;
    label: string;
}

const FN_SPECS: FnSpec[] = [
    ...(['lr', 'ud'] as BinOp[]).map((op) => ({ key: `bin:${op}` as FnKey, label: BIN_LABELS[op] })),
    ...(['oi', 'ou', 'od', 'ol', 'or', 'our', 'oul', 'odr', 'odl'] as BinOp[]).map((op) => ({
        key: `bin:${op}` as FnKey,
        label: BIN_LABELS[op],
    })),
    { key: 'bin:over', label: BIN_LABELS.over },
    ...(['d', 'vd', 't', 'q', 'shrink'] as UnOp[]).map((op) => ({
        key: `un:${op}` as FnKey,
        label: UN_LABELS[op],
    })),
    ...(['flr', 'fud', 'fb'] as UnOp[]).map((op) => ({
        key: `un:${op}` as FnKey,
        label: UN_LABELS[op],
    })),
    { key: 'exp', label: '指数' },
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
                {box(6, 2, 14, 6, 'a')}
                {box(2, 17, 10, 7, 'b')}
                {box(14, 17, 10, 7, 'c')}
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
            ou: [10, 3],
            od: [10, 15],
            ol: [3, 10],
            or: [15, 10],
            our: [15, 3],
            oul: [3, 3],
            odr: [15, 15],
            odl: [3, 15],
        };
        const [ix, iy] = pos[relation] ?? [10, 10];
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
                <text x={13} y={18} textAnchor="middle" fontSize={11} fill="#d9b36c">
                    {op === 'un:flr' ? '↔' : op === 'un:fud' ? '↕' : '⟳'}
                </text>
            </svg>
        );
    return (
        <svg width={26} height={26} viewBox="0 0 26 26">
            {box(5, 10, 16, 12, 'a')}
            {box(3, 3, 20, 3, 'bar')}
        </svg>
    );
}

export function FunctionMenu() {
    return (
        <div className="fn-menu">
            {FN_SPECS.map((spec) => (
                <div
                    key={spec.key}
                    className="fn-chip"
                    draggable
                    data-fn={spec.key}
                    title={`拖到纸上：${spec.label}`}
                    onDragStart={(event) => {
                        event.dataTransfer.setData(FN_MIME, spec.key);
                        event.dataTransfer.effectAllowed = 'copy';
                    }}
                >
                    <FnIcon op={spec.key} />
                    <span>{spec.label}</span>
                </div>
            ))}
        </div>
    );
}


const FN_MIME = 'text/xing-fn';

export type DropPayload = { word?: string; fn?: string; cell?: { row: number; col: number } };

export function readPayload(event: React.DragEvent): DropPayload {
    const word = event.dataTransfer.getData('text/xing-word') || undefined;
    const fn = event.dataTransfer.getData('text/xing-fn') || undefined;
    const cellRaw = event.dataTransfer.getData('text/xing-cell');
    const cell = cellRaw ? (JSON.parse(cellRaw) as { row: number; col: number }) : undefined;
    return { word, fn, cell };
}

const SIZE = 148;

interface CellCanvasProps {
    node: EditorNode;
    selectedPath: number[] | null;
    onSelect: (path: number[]) => void;
    onDropAt: (path: number[], payload: DropPayload) => void;
    /** 拖到格子空白处：包整个字。 */
    onDropRoot: (payload: DropPayload) => void;
    size?: number;
}

/** 一个格子的所见即所得画布：字形 + 虚线空位 + 可点选部件。 */
export function CellCanvas({
    node,
    selectedPath,
    onSelect,
    onDropAt,
    onDropRoot,
    size = SIZE,
}: CellCanvasProps) {
    const [hover, setHover] = useState<string | null>(null);
    const layout = useMemo(() => layoutCell(node, dictionary), [node]);
    const empty = layout.shape.length === 0 && layout.regions.length === 0;

    const handleDrop = (event: React.DragEvent, path: number[]) => {
        event.preventDefault();
        event.stopPropagation();
        onDropAt(path, readPayload(event));
    };

    return (
        <div
            className="cell-canvas"
            style={{ width: size, height: size }}
            onDragOver={(event) => {
                event.preventDefault();
                setHover('root');
            }}
            onDragLeave={() => setHover(null)}
            onDrop={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setHover(null);
                onDropRoot(readPayload(event));
            }}
        >
            {empty ? (
                <div className="cell-empty">拖字 / 函数</div>
            ) : (
                <svg viewBox="-1.15 -1.15 2.3 2.3" width={size} height={size} style={{ display: 'block' }}>
                    <path
                        d={shapeToPath(layout.shape)}
                        fill="none"
                        stroke="#FFE6B3"
                        strokeWidth={0.086}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                    {layout.regions.map((region) => {
                        const rect = boxRect(region.box);
                        const key = region.path.join('.') || 'root';
                        const selected = selectedPath !== null && region.path.join('.') === selectedPath.join('.');
                        return (
                            <rect
                                key={key}
                                x={rect.x}
                                y={rect.y}
                                width={rect.width}
                                height={rect.height}
                                rx={0.04}
                                fill={hover === key ? 'rgba(217,179,108,0.18)' : 'transparent'}
                                stroke={
                                    selected
                                        ? '#ffe6b3'
                                        : hover === key
                                          ? '#d9b36c'
                                          : region.empty
                                            ? 'rgba(217,179,108,0.55)'
                                            : 'transparent'
                                }
                                strokeWidth={0.02}
                                strokeDasharray={region.empty ? '0.06 0.045' : undefined}
                                style={{ cursor: 'pointer' }}
                                onDragOver={(event) => {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    setHover(key);
                                }}
                                onDrop={(event) => handleDrop(event, region.path)}
                                onClick={(event) => {
                                    event.stopPropagation();
                                    onSelect(region.path);
                                }}
                            />
                        );
                    })}
                </svg>
            )}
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
}: GridEditorProps) {
    const [hoverCell, setHoverCell] = useState<string | null>(null);

    const acceptDrop = (event: React.DragEvent, action: (payload: DropPayload) => void) => {
        event.preventDefault();
        event.stopPropagation();
        const payload = readPayload(event);
        setHoverCell(null);
        action(payload);
    };

    return (
        <div className="grid-editor">
            {rows.map((row, rowIndex) => (
                <div className="grid-row" key={rowIndex}>
                    {row.map((cell, colIndex) => {
                        const key = `${rowIndex}-${colIndex}`;
                        const isSelected = selection?.row === rowIndex && selection?.col === colIndex;
                        return (
                            <div
                                key={key}
                                className={`grid-cell ${isSelected ? 'grid-cell-selected' : ''} ${
                                    hoverCell === key ? 'grid-cell-hover' : ''
                                }`}
                                onClick={() => onSelectCell(rowIndex, colIndex)}
                                onDragOver={(event) => {
                                    event.preventDefault();
                                    setHoverCell(key);
                                }}
                                onDragLeave={() => setHoverCell(null)}
                                onDrop={(event) =>
                                    acceptDrop(event, (payload) => {
                                        if (payload.cell) {
                                            onMoveCell(payload.cell, { row: rowIndex, col: colIndex });
                                        } else {
                                            onDropCell(rowIndex, colIndex, payload);
                                        }
                                    })
                                }
                            >
                                <div className="grid-cell-head">
                                    <span
                                        className="cell-drag"
                                        draggable
                                        title="拖动这一格"
                                        onDragStart={(event) => {
                                            event.dataTransfer.setData(
                                                'text/xing-cell',
                                                JSON.stringify({ row: rowIndex, col: colIndex }),
                                            );
                                            event.dataTransfer.effectAllowed = 'move';
                                        }}
                                    >
                                        ⠿
                                    </span>
                                    <Text type="secondary" style={{ fontSize: 11 }}>
                                        {rowIndex + 1}-{colIndex + 1}
                                    </Text>
                                    <Button
                                        size="small"
                                        type="text"
                                        onClick={(event) => {
                                            event.stopPropagation();
                                            onDeleteCell(rowIndex, colIndex);
                                        }}
                                    >
                                        ×
                                    </Button>
                                </div>
                                <CellCanvas
                                    node={cell}
                                    selectedPath={
                                        isSelected ? (selection?.path ?? []) : null
                                    }
                                    onSelect={(path) => onSelectPath(rowIndex, colIndex, path)}
                                    onDropAt={(path, payload) => onDropAt(rowIndex, colIndex, path, payload)}
                                    onDropRoot={(payload) => onDropCell(rowIndex, colIndex, payload)}
                                />
                            </div>
                        );
                    })}

                    <div
                        className="grid-add"
                        title="拖字/函数到这里新增一格"
                        onDragOver={(event) => event.preventDefault()}
                        onDrop={(event) =>
                            acceptDrop(event, (payload) => {
                                if (payload.cell) {
                                    onAddCell(rowIndex, payload);
                                } else {
                                    onAddCell(rowIndex, payload);
                                }
                            })
                        }
                        onClick={() => onAddCell(rowIndex)}
                    >
                        ＋
                    </div>
                </div>
            ))}

            <div
                className="grid-add-row"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => acceptDrop(event, (payload) => onAddRow(payload))}
                onClick={() => onAddRow()}
            >
                ＋ 新增一行
            </div>

            <div className="grid-hint">
                <Tag color="default">拖动格子标题栏的 ⠿ 可以排序 / 插入</Tag>
                <Tag color="default">拖到右侧 ＋ 增加一格，拖到底部 ＋ 增加一行</Tag>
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
}

/** 渲染视图：只显示最终效果，等比、无编辑痕迹。 */
export function RenderView({ rows, fg, bg, size = 132, highlight, onPick }: RenderViewProps) {
    return (
        <div className="render-view" style={{ background: bg }}>
            {rows.map((row, rowIndex) => (
                <div className="render-row" key={rowIndex}>
                    {row.map((cell, colIndex) => {
                        const layout = layoutCell(cell, dictionary);
                        const selected =
                            highlight?.row === rowIndex && highlight?.col === colIndex;
                        return (
                            <div
                                key={`${rowIndex}-${colIndex}`}
                                className={`render-cell ${selected ? 'render-cell-selected' : ''}`}
                                onClick={() => onPick?.(rowIndex, colIndex)}
                            >
                                {layout.shape.length > 0 ? (
                                    <Glyph shape={layout.shape} size={size} stroke={fg} />
                                ) : (
                                    <div style={{ width: size, height: size }} />
                                )}
                            </div>
                        );
                    })}
                </div>
            ))}
        </div>
    );
}
