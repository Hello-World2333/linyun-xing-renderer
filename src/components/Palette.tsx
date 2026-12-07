import { useMemo, useState } from 'react';
import { Button, Empty, Input, Segmented, Tag, Typography } from 'antd';
import { AppstoreOutlined, ClockCircleOutlined, PlusOutlined, SearchOutlined } from '@ant-design/icons';
import { BASE_WORDS, WORDS, dictionary } from '../data';
import { searchWords } from '../xing/search';
import type { WordEntry } from '../xing/dictionary';
import { WordGlyph } from './Glyph';
import { getNotedGlyphs, searchNotedGlyphs } from '../xing/notedGlyphs';
import { NotedGlyphCard } from './NotedGlyphCard';

interface Props {
    recent: string[];
    notes: Record<string, string>;
    onSelect: (word: string) => void;
    onUse: (word: string) => void;
    onUseGlyph: (dsl: string) => void;
}

const { Text } = Typography;

export function Palette({ recent, notes, onSelect, onUse, onUseGlyph }: Props) {
    const [query, setQuery] = useState('');
    const [tab, setTab] = useState<'base' | 'noted' | 'all'>('base');

    const list = useMemo(() => {
        if (tab === 'noted') return [];
        // 搜索遵循当前分类；基础字页仅检索基础部件。
        const source = tab === 'base' ? BASE_WORDS : WORDS;
        const searchableNotes = Object.fromEntries(WORDS.map((entry) => [entry.word, `${entry.note} ${notes[entry.word] ?? ''}`]));
        return searchWords(query, source, searchableNotes)
            .slice(0, 200)
            .map((hit) => hit.entry);
    }, [tab, query, notes]);

    const notedGlyphs = useMemo(() => getNotedGlyphs(notes), [notes]);
    const notedResults = useMemo(
        () => tab !== 'base' ? searchNotedGlyphs(query, notedGlyphs).slice(0, 200) : [],
        [query, tab, notedGlyphs],
    );

    const recentEntries = useMemo(
        () =>
            recent
                .map((word) => dictionary.get(word))
                .filter((entry): entry is WordEntry => entry !== undefined)
                .slice(0, 12),
        [recent],
    );

    return (
        <div className="palette">
            <div className="panel-title">
                <span className="ui-label"><AppstoreOutlined aria-hidden="true" />部件库</span>
                <Tag color="default">{tab === 'base' ? BASE_WORDS.length : tab === 'noted' ? notedGlyphs.length : WORDS.length + notedGlyphs.length} 字</Tag>
            </div>

            <Input
                allowClear
                prefix={<SearchOutlined aria-hidden="true" />}
                aria-label="搜索部件库"
                placeholder="搜索文字..."
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                style={{ marginBottom: 8 }}
            />

            <Segmented
                block
                size="small"
                value={tab}
                onChange={(value) => setTab(value as 'base' | 'noted' | 'all')}
                options={[
                    { label: '基础字', value: 'base' },
                    { label: '备注字形', value: 'noted' },
                    { label: '全部', value: 'all' },
                ]}
                style={{ marginBottom: 8 }}
            />

            {tab !== 'noted' && recentEntries.length > 0 && query === '' ? (
                <div style={{ marginBottom: 8 }}>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                        <ClockCircleOutlined aria-hidden="true" /> 最近使用
                    </Text>
                    <div className="recent-row">
                        {recentEntries.map((entry) => (
                            <div key={entry.word} className="recent-item">
                                <button
                                    type="button"
                                    className="recent-chip"
                                    onClick={() => onSelect(entry.word)}
                                    title={`${entry.zh}（${entry.word}）`}
                                    aria-label={`查看${entry.zh}的详情`}
                                >
                                    <WordGlyph key={`${entry.word}`} word={entry.word} size={22} />
                                </button>
                                <Button
                                    className="recent-use"
                                    icon={<PlusOutlined aria-hidden="true" />}
                                    title={`使用${entry.zh}`}
                                    aria-label={`使用${entry.zh}`}
                                    onClick={() => onUse(entry.word)}
                                />
                            </div>
                        ))}
                    </div>
                </div>
            ) : null}

            <div className="palette-list">
                {list.length === 0 && notedResults.length === 0 ? (
                    <Empty
                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                        description={tab === 'noted' ? (notedGlyphs.length ? '没有匹配的备注字形' : '给自造字形添加备注后会显示在这里') : tab === 'all' ? '换个关键字试试' : '没有匹配的基础字'}
                    />
                ) : (
                    list.map((entry) => (
                        <div
                            key={entry.word}
                            className="palette-row"
                            data-word={entry.word}
                            draggable
                            onDragStart={(event) => {
                                event.dataTransfer.setData('text/xing-word', entry.word);
                                event.dataTransfer.setData('text/plain', entry.word);
                                event.dataTransfer.effectAllowed = 'copy';
                            }}
                            onClick={() => onSelect(entry.word)}
                            onDoubleClick={() => onUse(entry.word)}
                            title={`${entry.zh}（${entry.word}）\n${entry.gloss}`}
                        >
                            <WordGlyph key={`${entry.word}`} word={entry.word} size={34} />
                            <div className="palette-row-text">
                                <span className="palette-zh">{entry.zh}</span>
                                <span className="palette-en">{entry.word}</span>
                            </div>
                            <Button
                                className="palette-row-use"
                                icon={<PlusOutlined aria-hidden="true" />}
                                title={`使用${entry.zh}`}
                                aria-label={`使用${entry.zh}`}
                                draggable={false}
                                style={{ marginLeft: 'auto', flexShrink: 0, minHeight: 40 }}
                                onClick={(event) => {
                                    event.stopPropagation();
                                    onUse(entry.word);
                                }}
                            >
                                使用
                            </Button>
                        </div>
                    ))
                )}
                {notedResults.map((glyph) => (
                    <NotedGlyphCard key={glyph.key} glyph={glyph} variant="row" onUseGlyph={onUseGlyph} />
                ))}
                {list.length === 200 || notedResults.length === 200 ? (
                    <Text type="secondary" style={{ fontSize: 12 }}>
                        每类最多显示 200 条，继续输入以缩小范围
                    </Text>
                ) : null}
            </div>
        </div>
    );
}
