import { memo, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
    Alert,
    Button,
    Drawer,
    Empty,
    Input,
    List,
    Modal,
    Progress,
    Space,
    Table,
    Tag,
    Typography,
} from 'antd';
import { ApartmentOutlined, BookOutlined, CodeOutlined, DownloadOutlined, EditOutlined, InfoCircleOutlined, PlusOutlined, SearchOutlined, UploadOutlined } from '@ant-design/icons';
import { dictionary, WORDS } from '../data';
import { nodeKey, type Node } from '../xing/dsl';
import { builtInDictionaryArticle } from '../xing/dictionaryArticles';
import { DictionaryArticleData, DictionaryArticlesContext } from './DictionaryArticleData';
import type { Shape } from '../xing/geometry';
import type { WordEntry } from '../xing/dictionary';
import { WordGlyph } from './Glyph';
import { getNotedGlyphs, searchGlyphs, type NotedGlyph } from '../xing/notedGlyphs';
import { NotedGlyphCard } from './NotedGlyphCard';
import { OpenDictionaryArticleButton } from './OpenDictionaryArticleButton';

const { Text, Paragraph, Title } = Typography;

export interface MatchResult {
    exact: WordEntry[];
    noted?: NotedGlyph[];
    structural: WordEntry[];
    similar: { entry: WordEntry; score: number }[];
}

/** 字典卡片：兴语字形在上，翻译注释在下（和游戏里的字典一样）。 */
const EntryCard = memo(function EntryCard({
    entry,
    score,
    note,
    onOpen,
    onUse,
}: {
    entry: WordEntry;
    score?: number;
    note?: string;
    onOpen: (word: string) => void;
    onUse: (word: string) => void;
}) {
    return (
        <div className="entry-card" onClick={() => onOpen(entry.word)}>
            <div className="entry-card-glyph">
                <WordGlyph key={`${entry.word}`} word={entry.word} size={58} background="#0d0d10" />
            </div>
            <div className="entry-card-zh">{entry.zh}</div>
            <div className="entry-card-en">{entry.word}</div>
            {note !== undefined && note !== '' ? (
                <div className="entry-card-note" title={note}>
                    ✎ {note}
                </div>
            ) : null}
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
            <div className="dictionary-card-actions">
                <OpenDictionaryArticleButton node={{ kind: 'word', word: entry.word }} />
                <Button
                    size="small"
                    type="link"
                    className="entry-card-use"
                    icon={<PlusOutlined aria-hidden="true" />}
                    aria-label={`使用${entry.zh}`}
                    title={`使用${entry.zh}`}
                    onClick={(event) => {
                        event.stopPropagation();
                        onUse(entry.word);
                    }}
                >使用</Button>
            </div>
        </div>
    );
});

interface PanelProps {
    /** App 应传选中格的完整根节点，不能传局部构件；也可直接传求值后的 shape。 */
    selectedNode?: Node | null;
    selectedShape?: Shape | null;
    match: MatchResult | null;
    ready: boolean;
    selected: string;
    notes: Record<string, string>;
    /** 当前选中格对应的备注键（没有就 null）。 */
    noteKey: string | null;
    onSaveNote: (key: string, text: string) => void;
    onExportNotes: () => void;
    onImportNotes: (file: File) => void;
    onOpen: (word: string) => void;
    onUse: (word: string) => void;
    onUseGlyph: (dsl: string) => void;
}

export const DictionaryPanel = memo(function DictionaryPanel({
    match,
    ready,
    selected,
    notes,
    noteKey,
    onSaveNote,
    onExportNotes,
    onImportNotes,
    onOpen,
    onUse,
    onUseGlyph,
}: PanelProps) {
    const [query, setQuery] = useState('');
    const [noteDraft, setNoteDraft] = useState('');
    const importRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        setNoteDraft(noteKey === null ? '' : (notes[noteKey] ?? ''));
    }, [noteKey, notes]);

    const notedGlyphs = useMemo(() => getNotedGlyphs(notes), [notes]);
    const results = useMemo(
        () => query.trim() ? searchGlyphs(query, WORDS, notedGlyphs, notes, 40) : [],
        [query, notedGlyphs, notes],
    );
    const articles = useContext(DictionaryArticlesContext);
    const exact = match?.exact[0];
    const exactArticle = useMemo(() => exact
        ? articles.get(nodeKey({ kind: 'word', word: exact.word }, dictionary)) ?? builtInDictionaryArticle(exact, dictionary)
        : null, [exact, articles]);
    const notedMatches = match?.noted ?? [];
    const resultCount = results.length;
    const wordCount = results.filter(hit => hit.kind === 'word').length;
    const notedCount = resultCount - wordCount;

    return (
        <div className="dict-panel">
            <div className="panel-title">
                <span>
                    <BookOutlined aria-hidden="true" /> 字典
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
                ) : exact !== undefined || notedMatches.length > 0 ? (
                    <>
                        {exact !== undefined ? (
                            <div className="exact-card">
                                <WordGlyph key={`${exact.word}`} word={exact.word} size={116} background="#0d0d10" />
                                <div className="exact-title">{exact.zh}</div>
                                <div className="exact-gloss">{exact.gloss}</div>
                                {exactArticle && <DictionaryArticleData article={exactArticle} fallbackBody={exact.en} />}
                                {notes[exact.word] !== undefined && notes[exact.word] !== '' ? (
                                    <div className="exact-note">✎ {notes[exact.word]}</div>
                                ) : null}
                                <div className="dictionary-card-actions">
                                    <Button size="small" type="primary" icon={<PlusOutlined aria-hidden="true" />} title="写到选中格" aria-label={`使用${exact.zh}`} onClick={() => onUse(exact.word)}>使用</Button>
                                    <Button size="small" icon={<InfoCircleOutlined aria-hidden="true" />} title="查看词条" aria-label="查看词条" onClick={() => onOpen(exact.word)}>查看词条</Button>
                                    <OpenDictionaryArticleButton node={{ kind: 'word', word: exact.word }} />
                                </div>
                            </div>
                        ) : null}
                        {notedMatches.map((glyph) => (
                            <NotedGlyphCard key={glyph.key} glyph={glyph} variant="exact" onUseGlyph={onUseGlyph} />
                        ))}
                    </>
                ) : (
                    <>
                        <Alert
                            type="warning"
                            showIcon
                            title="未找到完全一致的字形"
                            style={{ marginBottom: 8 }}
                        />
                        <div className="entry-grid">
                            {(match.similar.length > 0 ? match.similar : match.structural.map((e) => ({ entry: e, score: undefined }))).map(
                                (item) => (
                                    <EntryCard
                                        key={item.entry.word}
                                        entry={item.entry}
                                        score={item.score}
                                        note={notes[item.entry.word]}
                                        onOpen={onOpen}
                                        onUse={onUse}
                                    />
                                ),
                            )}
                        </div>
                    </>
                )}
            </div>

            <div className="note-box">
                <div className="note-head">
                    <Text type="secondary" style={{ fontSize: 12 }}>
                        <EditOutlined /> 本地备注{noteKey === null ? '' : ` · ${noteKey}`}
                    </Text>
                    <Space size={4}>
                        <Button size="small" type="text" icon={<DownloadOutlined aria-hidden="true" />} aria-label="导出本地备注" title="导出本地备注" onClick={onExportNotes}>
                            导出
                        </Button>
                        <Button
                            size="small"
                            type="text"
                            icon={<UploadOutlined aria-hidden="true" />}
                            aria-label="导入本地备注"
                            title="导入本地备注"
                            onClick={() => importRef.current?.click()}
                        >
                            导入
                        </Button>
                        <input
                            ref={importRef}
                            type="file"
                            accept="application/json,.json"
                            style={{ display: 'none' }}
                            onChange={(event) => {
                                const file = event.target.files?.[0];
                                if (file !== undefined) onImportNotes(file);
                                event.target.value = '';
                            }}
                        />
                    </Space>
                </div>
                <Input.TextArea
                    aria-label="本地备注"
                    value={noteDraft}
                    onChange={(event) => setNoteDraft(event.target.value)}
                    onBlur={() => {
                        if (noteKey !== null) onSaveNote(noteKey, noteDraft.trim());
                    }}
                    placeholder={
                        noteKey === null
                            ? '请选择一个文字以添加备注'
                            : '在此添加备注，备注会参与搜索'
                    }
                    autoSize={{ minRows: 1, maxRows: 3 }}
                    disabled={noteKey === null}
                    style={{ marginTop: 6 }}
                />
            </div>

            <Input
                allowClear
                prefix={<SearchOutlined aria-hidden="true" />}
                aria-label="搜索字典和备注字形"
                placeholder="在字典中搜索……"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                style={{ marginTop: 10 }}
            />

            <div className="dict-results">
                {query.trim() === '' ? (
                    <Text type="secondary" style={{ fontSize: 12 }}>
                        输入关键字搜索 {WORDS.length} 个词条和 {notedGlyphs.length} 个备注字形
                    </Text>
                ) : resultCount === 0 ? (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有找到" />
                ) : (
                    <>
                        <Text type="secondary" style={{ fontSize: 12 }}>
                            找到 {resultCount} 条{wordCount === 40 || notedCount === 40 ? '（继续输入可缩小范围）' : ''}
                        </Text>
                        <div className="entry-grid">
                            {results.map((hit) => hit.kind === 'noted' ? (
                                <NotedGlyphCard key={`noted:${hit.glyph.key}`} glyph={hit.glyph} onUseGlyph={onUseGlyph} />
                            ) : (
                                <EntryCard
                                    key={hit.entry.word}
                                    entry={hit.entry}
                                    note={notes[hit.entry.word]}
                                    onOpen={onOpen}
                                    onUse={onUse}
                                />
                            ))}
                        </div>
                    </>
                )}
            </div>
        </div>
    );
});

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
            size="min(520px, 100vw)"
            rootClassName="word-drawer"
            styles={{
                body: { padding: 'clamp(12px, 4vw, 24px)', overflowWrap: 'anywhere' },
            }}
            title={entry === undefined ? '' : entry.zh}
        >
            {entry === undefined ? null : (
                <Space direction="vertical" size={16} style={{ width: '100%' }}>
                    <div className="drawer-glyph">
                        <WordGlyph
                            key={`${entry.word}`}
                            word={entry.word}
                            size={220}
                            background="#0d0d10"
                            style={{ maxWidth: '100%', height: 'auto' }}
                        />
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
                        <Space wrap className="word-components" style={{ maxWidth: '100%' }}>
                            {dictionary.componentNames(entry).map((component) => (
                                <Button
                                    key={component.word}
                                    size="small"
                                    style={{ maxWidth: '100%', height: 'auto', minHeight: 36, whiteSpace: 'normal', overflowWrap: 'anywhere' }}
                                    onClick={() => onOpen(component.word)}
                                >
                                    {component.zh}（{component.word}）
                                </Button>
                            ))}
                        </Space>
                    </div>

                    <Space wrap className="word-drawer-actions">
                        <Button type="primary" icon={<PlusOutlined aria-hidden="true" />} onClick={() => onUse(entry.word)}>
                            写到选中格
                        </Button>
                        <Button icon={<ApartmentOutlined aria-hidden="true" />} onClick={() => onExpand(entry.word)}>展开成构件</Button>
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
];

const MOD_ROWS = [
    ['lr / ud', 'eq 等大、first 前半更大、second 后半更大、spaced 间距大、tighter 间距小、tight 间距最小'],
    ['oi 等内嵌', 'more 内层更大、less 内层更小、tiny 内层最小'],
];

const SYNTAX_ROWS = [
    ['空格 = 分隔参数', 'lr(a b) 是两个参数；lr(a,b) 会报错——逗号不被接受。'],
    ['词 = 数据', '数据是字典里的词（1、love、head、hand……），直接写名字就是它本身。'],
    ['函数 = 结构', '函数名后面跟括号，括号里放参数；参数也可以是函数，所以能无限嵌套。'],
    ['每格一个表达式', '书写板上一格 = 一个完整的字。格与格在 XCL 里用空格隔开。'],
    ['| = 空格子', '这一格还空着。空格子是合法的，会被保存下来。'],
    ['line() = 换行', '把句子分成多行，渲染时自动留出行距。'],
    ['缩进 / 换行', 'XCL 内部可以随意换行缩进，不影响结果（只有 | 和 line() 有排版含义）。'],
    ['指数写法', 'exp(a +3)：+3 表示 a 上方加三条横线；-1 表示下方一条。'],
];

export function HelpModal({ open, onClose }: { open: boolean; onClose: () => void }) {
    if (!open) return null;
    return (
        <Modal
            open={open}
            onCancel={onClose}
            footer={null}
            width="min(860px, calc(100vw - 24px))"
            className="dsl-help-modal"
            title={<span className="ui-label"><CodeOutlined aria-hidden="true" />兴语 XCL 说明</span>}
            styles={{ body: { maxHeight: '72dvh', overflowY: 'auto', overflowWrap: 'anywhere' } }}
        >
            <Paragraph>
                兴语是「部件 + 结构」拼出来的：字典里每个词都有自己的字形，词与词按关系组合成新字。
                XCL（Xing Composition Language）用一套前缀写法描述这种组合，本项目的渲染器和编辑器用的是同一套语法。
            </Paragraph>

            <Title level={5}>1. 基本语法</Title>
            <Table
                size="small"
                pagination={false}
                rowKey={(row) => row[0]}
                dataSource={SYNTAX_ROWS}
                scroll={{ x: 520 }}
                columns={[
                    { title: '规则', dataIndex: 0, width: 180 },
                    { title: '说明', dataIndex: 1 },
                ]}
            />
            <Paragraph style={{ marginTop: 12 }}>
                例子：<Text code>lr(fb(to) person)</Text> —— 把「to」翻转过来，和「person」左右拼在一起。
            </Paragraph>

            <Title level={5}>2. 结构函数</Title>
            <Table
                size="small"
                pagination={false}
                rowKey={(row) => row[0]}
                dataSource={DSL_ROWS}
                scroll={{ x: 520 }}
                columns={[
                    { title: '写法', dataIndex: 0, width: 200 },
                    { title: '含义', dataIndex: 1 },
                ]}
            />

            <Title level={5}>3. 修饰符</Title>
            <Paragraph type="secondary" style={{ marginBottom: 8 }}>
                写在参数后面，一个组合只能选一个；不写就是默认比例。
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

            <Paragraph>
                数字词使用 <Text code>1e1</Text>（七）和 <Text code>1en1</Text>（七分之一）等名字，
                其中 <Text code>n</Text> 表示负指数；词名不使用冒号或连字符。单位词的连接符使用下划线，例如 <Text code>meter_1</Text>。
            </Paragraph>
            <Title level={5}>4. 排版</Title>
            <Paragraph>
                每格一个表达式，格与格之间用空格分隔；<Text code>|</Text> 是空格子，
                <Text code>line()</Text> 换行。例如：
            </Paragraph>
            <Paragraph>
                <Text code>lr(fb(to) person) ud(oi(head loop tiny) think) line() 1 oi(eq same) 2</Text>
            </Paragraph>
            <Paragraph type="secondary" style={{ fontSize: 12 }}>
                反查：点纸面任意一格，右侧字典会告诉你这个字形对应哪个词；形状对不上时会按相似度推荐。
            </Paragraph>
        </Modal>
    );
}
