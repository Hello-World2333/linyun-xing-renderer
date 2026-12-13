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
import { useT, type MessageKey } from '../i18n';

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
    const t = useT();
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
                    aria-label={t('dictionary.useEntry', { name: entry.zh })}
                    title={t('dictionary.useEntry', { name: entry.zh })}
                    onClick={(event) => {
                        event.stopPropagation();
                        onUse(entry.word);
                    }}
                >{t('common.use')}</Button>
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
    const t = useT();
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
                    <BookOutlined aria-hidden="true" /> {t('dictionary.title')}
                    <Text type="secondary" style={{ fontSize: 12 }}>
                        {' '}
                        · {selected}
                    </Text>
                </span>
                <Tag color="default">{t('dictionary.wordCount', { count: WORDS.length })}</Tag>
            </div>


            <div className="match-box">
                {!ready ? (
                    <Text type="secondary" style={{ fontSize: 12 }}>
                        {t('dictionary.indexing')}
                    </Text>
                ) : match === null ? (
                    <Text type="secondary" style={{ fontSize: 12 }}>
                        {t('dictionary.selectCellHint')}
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
                                    <Button size="small" type="primary" icon={<PlusOutlined aria-hidden="true" />} title={t('dictionary.writeToSelectedCell')} aria-label={t('dictionary.useEntry', { name: exact.zh })} onClick={() => onUse(exact.word)}>{t('common.use')}</Button>
                                    <Button size="small" icon={<InfoCircleOutlined aria-hidden="true" />} title={t('dictionary.viewEntry')} aria-label={t('dictionary.viewEntry')} onClick={() => onOpen(exact.word)}>{t('dictionary.viewEntry')}</Button>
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
                            title={t('dictionary.noExactMatch')}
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
                        <EditOutlined /> {t('dictionary.localNotes')}{noteKey === null ? '' : ` · ${noteKey}`}
                    </Text>
                    <Space size={4}>
                        <Button size="small" type="text" icon={<DownloadOutlined aria-hidden="true" />} aria-label={t('dictionary.exportNotes')} title={t('dictionary.exportNotes')} onClick={onExportNotes}>
                            {t('common.export')}
                        </Button>
                        <Button
                            size="small"
                            type="text"
                            icon={<UploadOutlined aria-hidden="true" />}
                            aria-label={t('dictionary.importNotes')}
                            title={t('dictionary.importNotes')}
                            onClick={() => importRef.current?.click()}
                        >
                            {t('common.import')}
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
                    aria-label={t('dictionary.localNotes')}
                    value={noteDraft}
                    onChange={(event) => setNoteDraft(event.target.value)}
                    onBlur={() => {
                        if (noteKey !== null) onSaveNote(noteKey, noteDraft.trim());
                    }}
                    placeholder={
                        noteKey === null
                            ? t('dictionary.notePlaceholderNoSelection')
                            : t('dictionary.notePlaceholder')
                    }
                    autoSize={{ minRows: 1, maxRows: 3 }}
                    disabled={noteKey === null}
                    style={{ marginTop: 6 }}
                />
            </div>

            <Input
                allowClear
                prefix={<SearchOutlined aria-hidden="true" />}
                aria-label={t('dictionary.searchAria')}
                placeholder={t('dictionary.searchPlaceholder')}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                style={{ marginTop: 10 }}
            />

            <div className="dict-results">
                {query.trim() === '' ? (
                    <Text type="secondary" style={{ fontSize: 12 }}>
                        {t('dictionary.searchHint', { words: WORDS.length, noted: notedGlyphs.length })}
                    </Text>
                ) : resultCount === 0 ? (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('dictionary.noResults')} />
                ) : (
                    <>
                        <Text type="secondary" style={{ fontSize: 12 }}>
                            {t(wordCount === 40 || notedCount === 40 ? 'dictionary.resultCountCapped' : 'dictionary.resultCount', { count: resultCount })}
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
    const t = useT();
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
                            {t('dictionary.gloss')}
                        </Text>
                        <Paragraph style={{ marginBottom: 0, fontSize: 15 }}>{entry.gloss}</Paragraph>
                    </div>

                    <div>
                        <Text type="secondary" style={{ fontSize: 12 }}>
                            {t('dictionary.originalText')}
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
                        {entry.num !== null ? <Tag color="blue">{t('dictionary.numericValue', { value: entry.num })}</Tag> : null}
                        {entry.mod ? <Tag color="orange">{t('dictionary.modifier', { modifier: entry.mod })}</Tag> : null}
                    </Space>

                    <div>
                        <Text type="secondary">{t('dictionary.composition')}</Text>
                        <Paragraph style={{ marginBottom: 6 }}>{entry.comp}</Paragraph>
                        <Space wrap className="word-components" style={{ maxWidth: '100%' }}>
                            {dictionary.componentNames(entry).map((component) => (
                                <Button
                                    key={component.word}
                                    size="small"
                                    style={{ maxWidth: '100%', height: 'auto', minHeight: 36, whiteSpace: 'normal', overflowWrap: 'anywhere' }}
                                    onClick={() => onOpen(component.word)}
                                >
                                    {t('dictionary.componentButton', { zh: component.zh, word: component.word })}
                                </Button>
                            ))}
                        </Space>
                    </div>

                    <Space wrap className="word-drawer-actions">
                        <Button type="primary" icon={<PlusOutlined aria-hidden="true" />} onClick={() => onUse(entry.word)}>
                            {t('dictionary.writeToSelectedCell')}
                        </Button>
                        <Button icon={<ApartmentOutlined aria-hidden="true" />} onClick={() => onExpand(entry.word)}>{t('dictionary.expandToComponents')}</Button>
                    </Space>
                </Space>
            )}
        </Drawer>
    );
}

const DSL_ROWS: { code: string; textKey: MessageKey }[] = [
    { code: 'lr(a b)', textKey: 'dictionary.help.dsl.lr' },
    { code: 'ud(a b)', textKey: 'dictionary.help.dsl.ud' },
    { code: 'oi(a b)', textKey: 'dictionary.help.dsl.oi' },
    { code: 'ou/od/ol/or(a b)', textKey: 'dictionary.help.dsl.align' },
    { code: 'our/oul/odr/odl(a b)', textKey: 'dictionary.help.dsl.corner' },
    { code: 'over(a b)', textKey: 'dictionary.help.dsl.over' },
    { code: 'd(a) / vd(a)', textKey: 'dictionary.help.dsl.twin' },
    { code: 't(a) / q(a)', textKey: 'dictionary.help.dsl.multi' },
    { code: 'shrink(a)', textKey: 'dictionary.help.dsl.shrink' },
    { code: 'flr/fud/fb(a)', textKey: 'dictionary.help.dsl.mirror' },
    { code: 'exp(a +3)', textKey: 'dictionary.help.dsl.exp' },
];

const MOD_ROWS: { codeKey: MessageKey; textKey: MessageKey }[] = [
    { codeKey: 'dictionary.help.mod.binCode', textKey: 'dictionary.help.mod.binText' },
    { codeKey: 'dictionary.help.mod.nestCode', textKey: 'dictionary.help.mod.nestText' },
];

const SYNTAX_ROWS: { ruleKey: MessageKey; detailKey: MessageKey }[] = [
    { ruleKey: 'dictionary.help.syntax.spaceRule', detailKey: 'dictionary.help.syntax.spaceDetail' },
    { ruleKey: 'dictionary.help.syntax.wordRule', detailKey: 'dictionary.help.syntax.wordDetail' },
    { ruleKey: 'dictionary.help.syntax.functionRule', detailKey: 'dictionary.help.syntax.functionDetail' },
    { ruleKey: 'dictionary.help.syntax.cellRule', detailKey: 'dictionary.help.syntax.cellDetail' },
    { ruleKey: 'dictionary.help.syntax.blankRule', detailKey: 'dictionary.help.syntax.blankDetail' },
    { ruleKey: 'dictionary.help.syntax.lineRule', detailKey: 'dictionary.help.syntax.lineDetail' },
    { ruleKey: 'dictionary.help.syntax.indentRule', detailKey: 'dictionary.help.syntax.indentDetail' },
    { ruleKey: 'dictionary.help.syntax.expRule', detailKey: 'dictionary.help.syntax.expDetail' },
];

export function HelpModal({ open, onClose }: { open: boolean; onClose: () => void }) {
    const t = useT();
    if (!open) return null;
    return (
        <Modal
            open={open}
            onCancel={onClose}
            footer={null}
            width="min(860px, calc(100vw - 24px))"
            className="dsl-help-modal"
            title={<span className="ui-label"><CodeOutlined aria-hidden="true" />{t('dictionary.help.title')}</span>}
            styles={{ body: { maxHeight: '72dvh', overflowY: 'auto', overflowWrap: 'anywhere' } }}
        >
            <Paragraph>{t('dictionary.help.intro')}</Paragraph>

            <Title level={5}>{t('dictionary.help.syntaxTitle')}</Title>
            <Table
                size="small"
                pagination={false}
                rowKey={(row) => row.ruleKey}
                dataSource={SYNTAX_ROWS}
                scroll={{ x: 520 }}
                columns={[
                    { title: t('dictionary.help.ruleColumn'), dataIndex: 'ruleKey', width: 180, render: (key: MessageKey) => t(key) },
                    { title: t('dictionary.help.descriptionColumn'), dataIndex: 'detailKey', render: (key: MessageKey) => t(key) },
                ]}
            />
            <Paragraph style={{ marginTop: 12 }}>
                {t('dictionary.help.examplePrefix')}<Text code>lr(fb(to) person)</Text>{t('dictionary.help.exampleSuffix')}
            </Paragraph>

            <Title level={5}>{t('dictionary.help.structuresTitle')}</Title>
            <Table
                size="small"
                pagination={false}
                rowKey={(row) => row.code}
                dataSource={DSL_ROWS}
                scroll={{ x: 520 }}
                columns={[
                    { title: t('dictionary.help.syntaxColumn'), dataIndex: 'code', width: 200 },
                    { title: t('dictionary.help.meaningColumn'), dataIndex: 'textKey', render: (key: MessageKey) => t(key) },
                ]}
            />

            <Title level={5}>{t('dictionary.help.modifiersTitle')}</Title>
            <Paragraph type="secondary" style={{ marginBottom: 8 }}>
                {t('dictionary.help.modifiersIntro')}
            </Paragraph>
            <List
                size="small"
                dataSource={MOD_ROWS}
                renderItem={(row) => (
                    <List.Item>
                        <Text code style={{ marginRight: 8 }}>
                            {t(row.codeKey)}
                        </Text>
                        {t(row.textKey)}
                    </List.Item>
                )}
            />

            <Paragraph>
                {t('dictionary.help.numberWordsPrefix')}{' '}<Text code>1e1</Text>{t('dictionary.help.numberWordsFirst')}{' '}<Text code>1en1</Text>{t('dictionary.help.numberWordsSecond')}{' '}<Text code>n</Text>{' '}{t('dictionary.help.numberWordsNegative')}{' '}<Text code>meter_1</Text>{t('dictionary.help.numberWordsEnd')}
            </Paragraph>
            <Title level={5}>{t('dictionary.help.layoutTitle')}</Title>
            <Paragraph>
                {t('dictionary.help.layoutIntro')}{' '}<Text code>|</Text>{' '}{t('dictionary.help.layoutPipe')}{' '}<Text code>line()</Text>{' '}{t('dictionary.help.layoutLine')}
            </Paragraph>
            <Paragraph>
                <Text code>lr(fb(to) person) ud(oi(head loop tiny) think) line() 1 oi(eq same) 2</Text>
            </Paragraph>
            <Paragraph type="secondary" style={{ fontSize: 12 }}>
                {t('dictionary.help.lookup')}
            </Paragraph>
        </Modal>
    );
}
