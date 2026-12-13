import { memo, useMemo, useState } from 'react';
import { Button, Empty, Input, Segmented, Tag, Typography } from 'antd';
import { AppstoreOutlined, ClockCircleOutlined, PlusOutlined, SearchOutlined } from '@ant-design/icons';
import { BASE_WORDS, WORDS, dictionary } from '../data';
import type { WordEntry } from '../xing/dictionary';
import { WordGlyph } from './Glyph';
import { getNotedGlyphs, searchGlyphs } from '../xing/notedGlyphs';
import { NotedGlyphCard } from './NotedGlyphCard';
import { OpenDictionaryArticleButton } from './OpenDictionaryArticleButton';
import { useT } from '../i18n';

interface Props {
    recent: string[];
    notes: Record<string, string>;
    onSelect: (word: string) => void;
    onUse: (word: string) => void;
    onUseGlyph: (dsl: string) => void;
}

const { Text } = Typography;

interface WordRowProps {
    entry: WordEntry;
    active: boolean;
    onSelect: Props['onSelect'];
    onUse: Props['onUse'];
}

// Search hits are recreated for each query; dictionary entries and callbacks stay stable.
const PaletteWordRow = memo(function PaletteWordRow({ entry, active, onSelect, onUse }: WordRowProps) {
    const t = useT();
    return (
        <div
            className={`palette-row${active ? ' keyboard-active' : ''}`}
            data-word={entry.word}
            draggable
            onDragStart={(event) => {
                event.dataTransfer.setData('text/xing-word', entry.word);
                event.dataTransfer.setData('text/plain', entry.word);
                event.dataTransfer.effectAllowed = 'copy';
            }}
            onClick={() => onSelect(entry.word)}
            onDoubleClick={() => onUse(entry.word)}
            title={t('palette.rowTooltip', { zh: entry.zh, word: entry.word, gloss: entry.gloss })}
        >
            <WordGlyph key={`${entry.word}`} word={entry.word} size={34} />
            <div className="palette-row-text">
                <span className="palette-zh">{entry.zh}</span>
                <span className="palette-en">{entry.word}</span>
            </div>
            <div className="palette-row-actions">
                <OpenDictionaryArticleButton node={{ kind: 'word', word: entry.word }} compact />
                <Button
                    className="palette-row-use"
                    icon={<PlusOutlined aria-hidden="true" />}
                    title={t('dictionary.useEntry', { name: entry.zh })}
                    aria-label={t('dictionary.useEntry', { name: entry.zh })}
                    draggable={false}
                    style={{ flexShrink: 0, width: 40, minWidth: 40, height: 40, padding: 0 }}
                    onClick={(event) => {
                        event.stopPropagation();
                        onUse(entry.word);
                    }}
                />
            </div>
        </div>
    );
});

export const Palette = memo(function Palette({ recent, notes, onSelect, onUse, onUseGlyph }: Props) {
    const t = useT();
    const [query, setQuery] = useState('');
    const [activeResult, setActiveResult] = useState(0);
    const [tab, setTab] = useState<'base' | 'noted' | 'all'>('base');

    const notedGlyphs = useMemo(() => getNotedGlyphs(notes), [notes]);
    const results = useMemo(() => {
        // 分类限定检索来源；全部页将词条和备注字形按同一分数混排。
        const source = tab === 'noted' ? [] : tab === 'base' ? BASE_WORDS : WORDS;
        return searchGlyphs(query, source, tab === 'base' ? [] : notedGlyphs, notes, 200);
    }, [tab, query, notes, notedGlyphs]);
    const wordCount = results.filter(hit => hit.kind === 'word').length;
    const notedCount = results.length - wordCount;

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
                <span className="ui-label"><AppstoreOutlined aria-hidden="true" />{t('palette.title')}</span>
                <Tag color="default">{t('palette.charCount', { count: tab === 'base' ? BASE_WORDS.length : tab === 'noted' ? notedGlyphs.length : WORDS.length + notedGlyphs.length })}</Tag>
            </div>

            <Input
                allowClear
                prefix={<SearchOutlined aria-hidden="true" />}
                aria-label={t('palette.searchAria')}
                placeholder={t('palette.searchPlaceholder')}
                value={query}
                onChange={(event) => { setQuery(event.target.value); setActiveResult(0); }}
                onKeyDown={(event) => {
                    if (event.nativeEvent.isComposing || !results.length) return;
                    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                        event.preventDefault();
                        const next = (activeResult + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length;
                        setActiveResult(next);
                        event.currentTarget.closest('.palette')?.querySelectorAll('.palette-list > [data-word], .palette-list > [data-noted-glyph]').item(next)?.scrollIntoView({ block: 'nearest' });
                    } else if (event.key === 'Enter') {
                        event.preventDefault();
                        const hit = results[activeResult] ?? results[0];
                        if (hit.kind === 'noted') onUseGlyph(hit.glyph.dsl);
                        else if (event.shiftKey) onSelect(hit.entry.word);
                        else onUse(hit.entry.word);
                    }
                }}
                style={{ marginBottom: 8 }}
            />

            <Segmented
                block
                size="small"
                value={tab}
                onChange={(value) => setTab(value as 'base' | 'noted' | 'all')}
                options={[
                    { label: t('palette.tabBase'), value: 'base' },
                    { label: t('palette.tabNoted'), value: 'noted' },
                    { label: t('palette.tabAll'), value: 'all' },
                ]}
                style={{ marginBottom: 8 }}
            />

            {tab !== 'noted' && recentEntries.length > 0 && query === '' ? (
                <div style={{ marginBottom: 8 }}>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                        <ClockCircleOutlined aria-hidden="true" /> {t('palette.recent')}
                    </Text>
                    <div className="recent-row">
                        {recentEntries.map((entry) => (
                            <div key={entry.word} className="recent-item">
                                <button
                                    type="button"
                                    className="recent-chip"
                                    onClick={() => onSelect(entry.word)}
                                    title={t('palette.wordTitle', { zh: entry.zh, word: entry.word })}
                                    aria-label={t('palette.viewDetails', { name: entry.zh })}
                                >
                                    <WordGlyph key={`${entry.word}`} word={entry.word} size={22} />
                                </button>
                                <Button
                                    className="recent-use"
                                    icon={<PlusOutlined aria-hidden="true" />}
                                    title={t('dictionary.useEntry', { name: entry.zh })}
                                    aria-label={t('dictionary.useEntry', { name: entry.zh })}
                                    onClick={() => onUse(entry.word)}
                                />
                            </div>
                        ))}
                    </div>
                </div>
            ) : null}

            <div className="palette-list">
                {results.length === 0 ? (
                    <Empty
                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                        description={tab === 'noted' ? (notedGlyphs.length ? t('palette.noNotedMatch') : t('palette.notedEmpty')) : tab === 'all' ? t('palette.tryAnotherKeyword') : t('palette.noBaseMatch')}
                    />
                ) : (
                    results.map((hit) => hit.kind === 'noted' ? (
                        <NotedGlyphCard key={`noted:${hit.glyph.key}`} glyph={hit.glyph} variant="row" onUseGlyph={onUseGlyph} />
                    ) : (
                        <PaletteWordRow
                            key={hit.entry.word}
                            entry={hit.entry}
                            active={results[activeResult] === hit}
                            onSelect={onSelect}
                            onUse={onUse}
                        />
                    ))
                )}
                {wordCount === 200 || notedCount === 200 ? (
                    <Text type="secondary" style={{ fontSize: 12 }}>
                        {t('palette.limitHint')}
                    </Text>
                ) : null}
            </div>
        </div>
    );
});
