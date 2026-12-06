import { useMemo, useState } from 'react';
import { Button, Empty, Input, Segmented, Tag, Typography } from 'antd';
import { BASE_WORDS, WORDS, dictionary, userDictionary } from '../data';
import { useDictionaryRevision } from './UserDictionaryEditor';
import { searchWords } from '../xing/search';
import type { WordEntry } from '../xing/dictionary';
import { WordGlyph } from './Glyph';

interface Props {
    recent: string[];
    notes: Record<string, string>;
    onSelect: (word: string) => void;
    onUse: (word: string) => void;
}

const { Text } = Typography;

export function Palette({ recent, notes, onSelect, onUse }: Props) {
    const revision = useDictionaryRevision();
    const [query, setQuery] = useState('');
    const [tab, setTab] = useState<'base' | 'all'>('base');

    const list = useMemo(() => {
        // 输入搜索时检索全部词条，确保默认“基础字”页也能找到自造字。
        const source = query.trim() ? WORDS : tab === 'base' ? BASE_WORDS : WORDS;
        const searchableNotes = Object.fromEntries(WORDS.map((entry) => [entry.word, `${entry.note} ${notes[entry.word] ?? ''}`]));
        return searchWords(query, source, searchableNotes)
            .slice(0, 200)
            .map((hit) => hit.entry);
    }, [tab, query, notes, revision]);

    const recentEntries = useMemo(
        () =>
            recent
                .map((word) => dictionary.get(word))
                .filter((entry): entry is WordEntry => entry !== undefined)
                .slice(0, 12),
        [recent, revision],
    );

    return (
        <div className="palette">
            <div className="panel-title">
                <span>部件库</span>
                <Tag color="default">{tab === 'base' ? BASE_WORDS.length : WORDS.length} 字</Tag>
            </div>

            <Input
                allowClear
                placeholder="搜索文字..."
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                style={{ marginBottom: 8 }}
            />

            <Segmented
                block
                size="small"
                value={tab}
                onChange={(value) => setTab(value as 'base' | 'all')}
                options={[
                    { label: '基础字', value: 'base' },
                    { label: '全部', value: 'all' },
                ]}
                style={{ marginBottom: 8 }}
            />

            {recentEntries.length > 0 && query === '' ? (
                <div style={{ marginBottom: 8 }}>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                        最近使用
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
                                    <WordGlyph key={`${entry.word}:${revision}`} word={entry.word} size={22} />
                                </button>
                                <Button
                                    className="recent-use"
                                    aria-label={`使用${entry.zh}`}
                                    onClick={() => onUse(entry.word)}
                                >
                                    使用
                                </Button>
                            </div>
                        ))}
                    </div>
                </div>
            ) : null}

            <div className="palette-list">
                {list.length === 0 ? (
                    <Empty
                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                        description={tab === 'all' ? '换个关键字试试' : '没有匹配的基础字'}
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
                            <WordGlyph key={`${entry.word}:${revision}`} word={entry.word} size={34} />
                            <div className="palette-row-text">
                                <span className="palette-zh">{entry.zh}{userDictionary.isUser(entry.word) ? <Tag style={{ marginInlineStart: 4 }}>{userDictionary.isBuiltin(entry.word) ? '覆盖' : '自造'}</Tag> : null}</span>
                                <span className="palette-en">{entry.word}</span>
                            </div>
                            <Button
                                className="palette-row-use"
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
                {list.length === 200 ? (
                    <Text type="secondary" style={{ fontSize: 12 }}>
                        只显示前 200 条，继续输入以缩小范围
                    </Text>
                ) : null}
            </div>
        </div>
    );
}
