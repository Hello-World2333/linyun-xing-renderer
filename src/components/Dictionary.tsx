import { useState } from 'react';
import {
    Alert,
    Button,
    Drawer,
    Empty,
    Input,
    List,
    Progress,
    Space,
    Table,
    Tag,
    Typography,
} from 'antd';
import { dictionary, WORDS } from '../data';
import type { WordEntry } from '../xing/dictionary';
import { WordGlyph } from './Glyph';

const { Text, Paragraph } = Typography;

export interface MatchResult {
    exact: WordEntry[];
    structural: WordEntry[];
    similar: { entry: WordEntry; score: number }[];
}

/** 字典卡片：兴语字形在上，翻译注释在下（和游戏里的字典一样）。 */
function EntryCard({
    entry,
    score,
    onOpen,
    onUse,
}: {
    entry: WordEntry;
    score?: number;
    onOpen: (word: string) => void;
    onUse: (word: string) => void;
}) {
    return (
        <div className="entry-card" onClick={() => onOpen(entry.word)}>
            <div className="entry-card-glyph">
                <WordGlyph word={entry.word} size={58} background="#0d0d10" />
            </div>
            <div className="entry-card-zh">{entry.zh}</div>
            <div className="entry-card-en">{entry.word}</div>
            {score !== undefined ? (
                <div className="entry-card-score">
                    <Progress
                        percent={Math.round(score * 100)}
                        size="small"
                        showInfo={false}
                        strokeColor={score > 0.9 ? '#95de64' : score > 0.7 ? '#ffd666' : '#8c8c8c'}
                    />
                </div>
            ) : null}
            <Button
                size="small"
                type="link"
                className="entry-card-use"
                onClick={(event) => {
                    event.stopPropagation();
                    onUse(entry.word);
                }}
            >
                用
            </Button>
        </div>
    );
}

interface PanelProps {
    match: MatchResult | null;
    ready: boolean;
    selected: string;
    onOpen: (word: string) => void;
    onUse: (word: string) => void;
}

export function DictionaryPanel({ match, ready, selected, onOpen, onUse }: PanelProps) {
    const [query, setQuery] = useState('');

    const results =
        query.trim() === ''
            ? []
            : WORDS.filter((entry) => {
                  const q = query.trim().toLowerCase();
                  return (
                      entry.word.toLowerCase().includes(q) ||
                      entry.zh.includes(query.trim()) ||
                      entry.en.toLowerCase().includes(q) ||
                      entry.gloss.includes(query.trim())
                  );
              }).slice(0, 40);

    const exact = match?.exact[0];

    return (
        <div className="dict-panel">
            <div className="panel-title">
                <span>
                    字典
                    <Text type="secondary" style={{ fontSize: 12 }}>
                        {' '}
                        · {selected}
                    </Text>
                </span>
                <Tag color="default">{WORDS.length} 词</Tag>
            </div>

            <div className="match-box">
                {!ready ? (
                    <Text type="secondary" style={{ fontSize: 12 }}>
                        正在建立字形索引…
                    </Text>
                ) : match === null ? (
                    <Text type="secondary" style={{ fontSize: 12 }}>
                        选中一个已经写好的格子之后，这里显示字典里对应的词条和相似字。
                    </Text>
                ) : exact !== undefined ? (
                    <div className="exact-card">
                        <WordGlyph word={exact.word} size={116} background="#0d0d10" />
                        <div className="exact-title">{exact.zh}</div>
                        <div className="exact-gloss">{exact.gloss}</div>
                        <Space size={6}>
                            <Button size="small" type="primary" onClick={() => onUse(exact.word)}>
                                用这个字
                            </Button>
                            <Button size="small" onClick={() => onOpen(exact.word)}>
                                查看词条
                            </Button>
                        </Space>
                    </div>
                ) : (
                    <>
                        <Alert
                            type="warning"
                            showIcon
                            title="字典里没有完全一样的字形"
                            description={
                                match.structural.length > 0
                                    ? `结构相同：${match.structural[0].zh}`
                                    : '下面是字形最接近的几个'
                            }
                            style={{ marginBottom: 8 }}
                        />
                        <div className="entry-grid">
                            {(match.similar.length > 0 ? match.similar : match.structural.map((e) => ({ entry: e, score: undefined }))).map(
                                (item) => (
                                    <EntryCard
                                        key={item.entry.word}
                                        entry={item.entry}
                                        score={item.score}
                                        onOpen={onOpen}
                                        onUse={onUse}
                                    />
                                ),
                            )}
                        </div>
                    </>
                )}
            </div>

            <Input
                allowClear
                placeholder="搜索：中文 / 英文键名 / 释义"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                style={{ marginTop: 10 }}
            />

            <div className="dict-results">
                {query.trim() === '' ? (
                    <Text type="secondary" style={{ fontSize: 12 }}>
                        输入关键字搜索 {WORDS.length} 个词条
                    </Text>
                ) : results.length === 0 ? (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有找到" />
                ) : (
                    <>
                        <Text type="secondary" style={{ fontSize: 12 }}>
                            找到 {results.length >= 40 ? '40+' : results.length} 条
                        </Text>
                        <div className="entry-grid">
                            {results.map((entry) => (
                                <EntryCard key={entry.word} entry={entry} onOpen={onOpen} onUse={onUse} />
                            ))}
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}

interface DrawerProps {
    word: string | null;
    onClose: () => void;
    onUse: (word: string) => void;
    onExpand: (word: string) => void;
    onOpen: (word: string) => void;
}

export function WordDrawer({ word, onClose, onUse, onExpand, onOpen }: DrawerProps) {
    const entry = word === null ? undefined : dictionary.get(word);

    return (
        <Drawer
            open={entry !== undefined}
            onClose={onClose}
            size={520}
            title={entry === undefined ? '' : entry.zh}
        >
            {entry === undefined ? null : (
                <Space direction="vertical" size={16} style={{ width: '100%' }}>
                    <div className="drawer-glyph">
                        <WordGlyph word={entry.word} size={220} background="#0d0d10" />
                    </div>

                    <div>
                        <Text type="secondary" style={{ fontSize: 12 }}>
                            中文释义
                        </Text>
                        <Paragraph style={{ marginBottom: 0, fontSize: 15 }}>{entry.gloss}</Paragraph>
                    </div>

                    <div>
                        <Text type="secondary" style={{ fontSize: 12 }}>
                            游戏原文（英文键名 / 释义）
                        </Text>
                        <Paragraph style={{ marginBottom: 4 }}>
                            <Text code>{entry.word}</Text> — {entry.en}
                        </Paragraph>
                        {entry.note ? (
                            <Text type="secondary" style={{ fontSize: 12 }}>
                                {entry.note}
                            </Text>
                        ) : null}
                    </div>

                    <Space wrap>
                        <Tag color="gold">{entry.type}</Tag>
                        {entry.cat ? <Tag>{entry.cat}</Tag> : null}
                        {entry.num !== null ? <Tag color="blue">数值 {entry.num}</Tag> : null}
                        {entry.mod ? <Tag color="orange">修饰符 {entry.mod}</Tag> : null}
                    </Space>

                    <div>
                        <Text type="secondary">造字拆解</Text>
                        <Paragraph style={{ marginBottom: 6 }}>{entry.comp}</Paragraph>
                        <Space wrap>
                            {dictionary.componentNames(entry).map((component) => (
                                <Button
                                    key={component.word}
                                    size="small"
                                    onClick={() => onOpen(component.word)}
                                >
                                    {component.zh}（{component.word}）
                                </Button>
                            ))}
                        </Space>
                    </div>

                    <Space>
                        <Button type="primary" onClick={() => onUse(entry.word)}>
                            写到选中格
                        </Button>
                        <Button onClick={() => onExpand(entry.word)}>展开成构件</Button>
                    </Space>
                </Space>
            )}
        </Drawer>
    );
}

const DSL_ROWS = [
    ['lr(a b)', '左右拼接，两件等高，宽度按宽高比分配'],
    ['ud(a b)', '上下拼接，两件等宽'],
    ['oi(a b)', '内嵌：a 铺满，b 按比例缩在中间'],
    ['ou/od/ol/or(a b)', '内嵌并让 b 靠上/下/左/右'],
    ['our/oul/odr/odl(a b)', '内嵌并让 b 靠角'],
    ['over(a b)', '完全重叠'],
    ['d(a) / vd(a)', '左右双联 / 上下双联'],
    ['t(a) / q(a)', '三联 / 四联'],
    ['shrink(a)', '缩小'],
    ['flr/fud/fb(a)', '左右镜像 / 上下镜像 / 旋转 180°'],
    ['exp(a +3)', '指数：在 a 上方加三条横线'],
    ['line()', '换行（整句排版时用）'],
    ['|', '空一格'],
];

const MOD_ROWS = [
    ['lr / ud', 'eq 等大、first 前半更大、second 后半更大、spaced 间距大、tight 间距小、tighter 间距最小'],
    ['oi 等内嵌', 'more 内层更大、less 内层更小、tiny 内层最小'],
];

export function HelpDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
    return (
        <Drawer open={open} onClose={onClose} size={640} title="DSL 与结构">
            <Paragraph>
                兴语是「部件 + 结构」拼出来的：每个词有自己的字形，词与词按关系拼成新字。
                下面的写法和渲染器完全一致，空格分隔参数（不是逗号）。
            </Paragraph>

            <Table
                size="small"
                pagination={false}
                rowKey={(row) => row[0]}
                dataSource={DSL_ROWS}
                columns={[
                    { title: '写法', dataIndex: 0, width: 200 },
                    { title: '含义', dataIndex: 1 },
                ]}
            />

            <Paragraph style={{ marginTop: 16 }}>
                <Text strong>修饰符</Text>（写在最后一个参数，可选一个）
            </Paragraph>
            <List
                size="small"
                dataSource={MOD_ROWS}
                renderItem={(row) => (
                    <List.Item>
                        <Text code style={{ marginRight: 8 }}>
                            {row[0]}
                        </Text>
                        {row[1]}
                    </List.Item>
                )}
            />

            <Paragraph style={{ marginTop: 16 }}>
                <Text strong>在编辑器里怎么用</Text>
            </Paragraph>
            <Paragraph>
                <Text code>ud(oi(head loop tiny) think)</Text> —— 心（头里嵌循环）+ 想 = 爱
            </Paragraph>
        </Drawer>
    );
}
