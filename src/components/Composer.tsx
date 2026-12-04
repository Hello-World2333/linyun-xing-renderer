import { useState } from 'react';
import { Button, Empty, InputNumber, Select, Tag, Tooltip, Typography } from 'antd';
import { WordGlyph } from './Glyph';
import {
    splitRows,
    type EditorNode,
    type EditorSentence,
} from '../xing/editor';
import { BIN_OPS, type BinOp, type Modifier, type UnOp } from '../xing/geometry';
import { dictionary } from '../data';
import { BIN_LABELS, MODIFIER_LABELS, UN_LABELS } from './labels';

const { Text } = Typography;

const SPLIT_MODS: Modifier[] = ['eq', 'first', 'second', 'spaced', 'tight', 'tighter'];
const INNER_MODS: Modifier[] = ['more', 'less', 'tiny'];

function modifiersOf(op: string): Modifier[] {
    if (op === 'lr' || op === 'ud') return SPLIT_MODS;
    if (BIN_OPS.includes(op as BinOp) && op !== 'over') return INNER_MODS;
    return [];
}

const WORD_MIME = 'text/xing-word';
const FN_MIME = 'text/xing-fn';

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

/* ================================================================== *
 * 节点
 * ================================================================== */

function wrapWith(node: EditorNode, key: string): EditorNode {
    if (key === 'exp') return { kind: 'exp', a: node, power: 1 };
    const [kind, op] = key.split(':');
    if (kind === 'bin') return { kind: 'bin', op: op as BinOp, a: node, b: { kind: 'empty' } };
    return { kind: 'un', op: op as UnOp, a: node };
}

function readDrop(event: React.DragEvent): { word?: string; fn?: string } {
    const word = event.dataTransfer.getData(WORD_MIME) || event.dataTransfer.getData('text/plain');
    const fn = event.dataTransfer.getData(FN_MIME);
    return {
        word: word && word.trim() !== '' ? word.trim() : undefined,
        fn: fn || undefined,
    };
}

interface NodeViewProps {
    node: EditorNode;
    path: number[];
    onEdit: (path: number[], update: (node: EditorNode) => EditorNode) => void;
}

function NodeView({ node, path, onEdit }: NodeViewProps) {
    const [hover, setHover] = useState(false);

    const dropProps = {
        onDragOver: (event: React.DragEvent) => {
            event.preventDefault();
            event.stopPropagation();
            setHover(true);
        },
        onDragLeave: (event: React.DragEvent) => {
            event.stopPropagation();
            setHover(false);
        },
        onDrop: (event: React.DragEvent) => {
            event.preventDefault();
            event.stopPropagation();
            setHover(false);
            const { word, fn } = readDrop(event);
            if (word !== undefined) {
                if (dictionary.get(word) === undefined) return;
                onEdit(path, () => ({ kind: 'word', word }));
            } else if (fn !== undefined) {
                onEdit(path, (current) => wrapWith(current, fn));
            }
        },
    };

    if (node.kind === 'empty') {
        return (
            <div className={`slot-empty ${hover ? 'slot-hover' : ''}`} {...dropProps}>
                <span>拖字 / 函数</span>
            </div>
        );
    }

    if (node.kind === 'word') {
        const entry = dictionary.get(node.word);
        return (
            <div className={`node node-word ${hover ? 'node-hover' : ''}`} {...dropProps}>
                <div className="node-glyph">
                    <WordGlyph word={node.word} size={42} />
                </div>
                <div className="node-meta">
                    <Text strong style={{ fontSize: 12 }}>
                        {entry?.zh ?? node.word}
                    </Text>
                    <Text type="secondary" style={{ fontSize: 10 }}>
                        {node.word}
                    </Text>
                </div>
                <Button
                    size="small"
                    type="text"
                    onClick={() => onEdit(path, () => ({ kind: 'empty' }))}
                >
                    清除
                </Button>
            </div>
        );
    }

    if (node.kind === 'bin') {
        const mods = modifiersOf(node.op);
        return (
            <div className={`node node-group ${hover ? 'node-hover' : ''}`} {...dropProps}>
                <div className="node-head">
                    <Tag color="gold">{BIN_LABELS[node.op]}</Tag>
                    {mods.length > 0 ? (
                        <Select
                            size="small"
                            allowClear
                            placeholder="修饰符"
                            style={{ width: 112 }}
                            value={node.mod}
                            options={mods.map((mod) => ({
                                value: mod,
                                label: MODIFIER_LABELS[mod],
                            }))}
                            onChange={(mod) =>
                                onEdit(path, (current) =>
                                    current.kind === 'bin'
                                        ? { ...current, mod: mod ?? undefined, rawMod: undefined }
                                        : current,
                                )
                            }
                        />
                    ) : null}
                    {node.rawMod !== undefined && node.mod === undefined ? (
                        <Tooltip title="该词使用了组合修饰符，DSL 关键字无法完整表达；改动任一字段会丢失">
                            <Tag color="orange">修饰符 {node.rawMod}</Tag>
                        </Tooltip>
                    ) : null}
                    <Button
                        size="small"
                        type="text"
                        onClick={() =>
                            onEdit(path, (current) => (current.kind === 'bin' ? current.a : current))
                        }
                    >
                        解包
                    </Button>
                </div>
                <div className={`node-children ${node.op === 'ud' ? 'vertical' : 'horizontal'}`}>
                    <NodeView node={node.a} path={[...path, 0]} onEdit={onEdit} />
                    <NodeView node={node.b} path={[...path, 1]} onEdit={onEdit} />
                </div>
            </div>
        );
    }

    if (node.kind === 'line') return null;

    if (node.kind === 'un') {
        return (
            <div className={`node node-group ${hover ? 'node-hover' : ''}`} {...dropProps}>
                <div className="node-head">
                    <Tag color="gold">{UN_LABELS[node.op]}</Tag>
                    <Button
                        size="small"
                        type="text"
                        onClick={() =>
                            onEdit(path, (current) => (current.kind === 'un' ? current.a : current))
                        }
                    >
                        解包
                    </Button>
                </div>
                <div className="node-children horizontal">
                    <NodeView node={node.a} path={[...path, 0]} onEdit={onEdit} />
                </div>
            </div>
        );
    }

    return (
        <div className={`node node-group ${hover ? 'node-hover' : ''}`} {...dropProps}>
            <div className="node-head">
                <Tag color="gold">指数</Tag>
                <InputNumber
                    size="small"
                    value={node.power}
                    min={-6}
                    max={6}
                    step={1}
                    style={{ width: 68 }}
                    onChange={(value) =>
                        onEdit(path, (current) =>
                            current.kind === 'exp' ? { ...current, power: value ?? 0 } : current,
                        )
                    }
                />
                <Button
                    size="small"
                    type="text"
                    onClick={() =>
                        onEdit(path, (current) => (current.kind === 'exp' ? current.a : current))
                    }
                >
                    解包
                </Button>
            </div>
            <div className="node-children horizontal">
                <NodeView node={node.a} path={[...path, 0]} onEdit={onEdit} />
            </div>
        </div>
    );
}

/* ================================================================== *
 * 纸面（整句）
 * ================================================================== */

interface ComposerProps {
    cells: EditorSentence;
    selected: number;
    onSelect: (index: number) => void;
    onEdit: (index: number, path: number[], update: (node: EditorNode) => EditorNode) => void;
    onAddCell: () => void;
    onAddLine: () => void;
    onRemoveCell: () => void;
}

export function Composer({
    cells,
    selected,
    onSelect,
    onEdit,
    onAddCell,
    onAddLine,
    onRemoveCell,
}: ComposerProps) {
    const rows = splitRows(cells);
    const hasCell = cells.some((cell) => cell.kind !== 'line');

    return (
        <div className="composer-wrap">
            <FunctionMenu />

            <div className="paper-toolbar">
                <Button size="small" onClick={onAddCell}>
                    ＋ 空格
                </Button>
                <Button size="small" onClick={onAddLine}>
                    ↵ 换行
                </Button>
                <Button size="small" danger onClick={onRemoveCell} disabled={!hasCell}>
                    删除选中
                </Button>
                <Text type="secondary" style={{ fontSize: 12 }}>
                    点格子选中，右侧按这个字查字典
                </Text>
            </div>

            <div className="paper">
                {rows.length === 0 ? (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="纸是空的" />
                ) : (
                    rows.map((row, rowIndex) => (
                        <div className="paper-row" key={rowIndex}>
                            {row.length === 0 ? (
                                <Text type="secondary" style={{ fontSize: 12 }}>
                                    （空行）
                                </Text>
                            ) : (
                                row.map(({ node, index }) => (
                                    <div
                                        key={index}
                                        className={`cell ${index === selected ? 'cell-selected' : ''}`}
                                        onClick={() => onSelect(index)}
                                        onDragOver={(event) => event.preventDefault()}
                                        onDrop={(event) => {
                                            event.preventDefault();
                                            event.stopPropagation();
                                            const { word, fn } = readDrop(event);
                                            if (word !== undefined && dictionary.get(word) !== undefined) {
                                                onEdit(index, [], () => ({ kind: 'word', word }));
                                            } else if (fn !== undefined) {
                                                onEdit(index, [], (current) => wrapWith(current, fn));
                                            }
                                        }}
                                    >
                                        {node.kind === 'empty' ? (
                                            <div className="cell-empty">拖字 / 函数</div>
                                        ) : node.kind === 'line' ? null : (
                                            <NodeView
                                                node={node}
                                                path={[]}
                                                onEdit={(path, update) => onEdit(index, path, update)}
                                            />
                                        )}
                                    </div>
                                ))
                            )}
                        </div>
                    ))
                )}
            </div>
        </div>
    );
}
