import { Button, Dropdown, Empty, InputNumber, Select, Tag, Tooltip, Typography } from 'antd';
import type { MenuProps } from 'antd';
import { WordGlyph } from './Glyph';
import type { EditorNode } from '../xing/editor';
import { BIN_OPS, UN_OPS, type BinOp, type Modifier, type UnOp } from '../xing/geometry';
import { dictionary } from '../data';

const { Text } = Typography;

export const BIN_LABELS: Record<BinOp, string> = {
    lr: '左右拼接',
    ud: '上下拼接',
    oi: '内嵌',
    ou: '内嵌·上靠',
    od: '内嵌·下靠',
    ol: '内嵌·左靠',
    or: '内嵌·右靠',
    our: '内嵌·右上',
    oul: '内嵌·左上',
    odr: '内嵌·右下',
    odl: '内嵌·左下',
    over: '完全重叠',
};

export const UN_LABELS: Record<UnOp, string> = {
    d: '左右双联',
    vd: '上下双联',
    t: '三联',
    q: '四联',
    shrink: '缩小',
    flr: '左右镜像',
    fud: '上下镜像',
    fb: '旋转 180°',
};

export const MODIFIER_LABELS: Record<Modifier, string> = {
    eq: '等大',
    first: '前半更大',
    second: '后半更大',
    spaced: '间距大',
    tight: '间距小',
    tighter: '间距最小',
    more: '内层更大',
    less: '内层更小',
    tiny: '内层最小',
};

const SPLIT_MODS: Modifier[] = ['eq', 'first', 'second', 'spaced', 'tight', 'tighter'];
const INNER_MODS: Modifier[] = ['more', 'less', 'tiny'];

function modifiersOf(op: string): Modifier[] {
    if (op === 'lr' || op === 'ud') return SPLIT_MODS;
    if (BIN_OPS.includes(op as BinOp) && op !== 'over') return INNER_MODS;
    return [];
}

const wrapItems: MenuProps['items'] = [
    {
        type: 'group',
        label: '拼接',
        children: [
            { key: 'bin:lr', label: BIN_LABELS.lr },
            { key: 'bin:ud', label: BIN_LABELS.ud },
        ],
    },
    {
        type: 'group',
        label: '内嵌',
        children: (['oi', 'ou', 'od', 'ol', 'or', 'our', 'oul', 'odr', 'odl'] as BinOp[]).map(
            (op) => ({ key: `bin:${op}`, label: BIN_LABELS[op] }),
        ),
    },
    {
        type: 'group',
        label: '其它结构',
        children: [
            { key: 'bin:over', label: BIN_LABELS.over },
            ...(['d', 'vd', 't', 'q', 'shrink'] as UnOp[]).map((op) => ({
                key: `un:${op}`,
                label: UN_LABELS[op],
            })),
            ...(['flr', 'fud', 'fb'] as UnOp[]).map((op) => ({
                key: `un:${op}`,
                label: UN_LABELS[op],
            })),
            { key: 'exp', label: '指数（加横线）' },
        ],
    },
];

function wrapNode(node: EditorNode, key: string): EditorNode {
    if (key === 'exp') return { kind: 'exp', a: node, power: 1 };
    const [kind, op] = key.split(':');
    if (kind === 'bin') {
        return { kind: 'bin', op: op as BinOp, a: node, b: { kind: 'empty' } };
    }
    return { kind: 'un', op: op as UnOp, a: node };
}

const WORD_MIME = 'text/xing-word';

function readWord(event: React.DragEvent): string | null {
    const word = event.dataTransfer.getData(WORD_MIME) || event.dataTransfer.getData('text/plain');
    return word && word.trim() !== '' ? word.trim() : null;
}

interface NodeViewProps {
    node: EditorNode;
    path: number[];
    onEdit: (path: number[], update: (node: EditorNode) => EditorNode) => void;
}

function NodeView({ node, path, onEdit }: NodeViewProps) {
    const dropProps = {
        onDragOver: (event: React.DragEvent) => {
            event.preventDefault();
            event.stopPropagation();
        },
        onDrop: (event: React.DragEvent) => {
            event.preventDefault();
            event.stopPropagation();
            const word = readWord(event);
            if (word !== null && dictionary.get(word) !== undefined) {
                onEdit(path, () => ({ kind: 'word', word }));
            }
        },
    };

    if (node.kind === 'empty') {
        return (
            <div className="slot-empty" {...dropProps}>
                <span>拖入部件</span>
            </div>
        );
    }

    if (node.kind === 'word') {
        const entry = dictionary.get(node.word);
        return (
            <div className="node node-word" {...dropProps}>
                <div className="node-glyph">
                    <WordGlyph word={node.word} size={46} />
                </div>
                <div className="node-meta">
                    <Text strong style={{ fontSize: 13 }}>
                        {entry?.zh ?? node.word}
                    </Text>
                    <Text type="secondary" style={{ fontSize: 11 }}>
                        {node.word}
                    </Text>
                </div>
                <div className="node-actions">
                    <Dropdown
                        menu={{
                            items: wrapItems,
                            onClick: ({ key }) => onEdit(path, (current) => wrapNode(current, key)),
                        }}
                        trigger={['click']}
                    >
                        <Button size="small" type="text" data-testid="wrap">
                            包一层
                        </Button>
                    </Dropdown>
                    <Button size="small" type="text" onClick={() => onEdit(path, () => ({ kind: 'empty' }))}>
                        清除
                    </Button>
                </div>
            </div>
        );
    }

    if (node.kind === 'bin') {
        const mods = modifiersOf(node.op);
        return (
            <div className="node node-group">
                <div className="node-head">
                    <Select
                        size="small"
                        value={node.op}
                        style={{ width: 130 }}
                        options={BIN_OPS.map((op) => ({ value: op, label: BIN_LABELS[op] }))}
                        onChange={(op) =>
                            onEdit(path, (current) =>
                                current.kind === 'bin'
                                    ? {
                                          ...current,
                                          op,
                                          mod:
                                              current.mod !== undefined &&
                                              modifiersOf(op).includes(current.mod)
                                                  ? current.mod
                                                  : undefined,
                                          rawMod: undefined,
                                      }
                                    : current,
                            )
                        }
                    />
                    {mods.length > 0 ? (
                        <Select
                            size="small"
                            allowClear
                            placeholder="修饰符"
                            style={{ width: 118 }}
                            value={node.mod}
                            options={mods.map((mod) => ({ value: mod, label: MODIFIER_LABELS[mod] }))}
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
                        <Tooltip title="这个词在游戏里用了组合修饰符，DSL 关键字无法完整表达；改动任意字段会丢失该修饰符">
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

    if (node.kind === 'un') {
        return (
            <div className="node node-group">
                <div className="node-head">
                    <Select
                        size="small"
                        value={node.op}
                        style={{ width: 130 }}
                        options={UN_OPS.map((op) => ({ value: op, label: UN_LABELS[op] }))}
                        onChange={(op) =>
                            onEdit(path, (current) =>
                                current.kind === 'un' ? { ...current, op } : current,
                            )
                        }
                    />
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
        <div className="node node-group">
            <div className="node-head">
                <Text style={{ fontSize: 12 }}>指数</Text>
                <InputNumber
                    size="small"
                    value={node.power}
                    min={-6}
                    max={6}
                    step={1}
                    style={{ width: 74 }}
                    onChange={(value) =>
                        onEdit(path, (current) =>
                            current.kind === 'exp' ? { ...current, power: value ?? 0 } : current,
                        )
                    }
                />
                <Button
                    size="small"
                    type="text"
                    onClick={() => onEdit(path, (current) => (current.kind === 'exp' ? current.a : current))}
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

interface ComposerProps {
    tree: EditorNode | null;
    onEdit: (path: number[], update: (node: EditorNode) => EditorNode) => void;
}

export function Composer({ tree, onEdit }: ComposerProps) {
    if (tree === null) {
        return (
            <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="当前 DSL 不是一个字形（多字句子或解析失败），拼字台暂不可用"
            />
        );
    }

    return (
        <div className="composer">
            <NodeView node={tree} path={[]} onEdit={onEdit} />
        </div>
    );
}
