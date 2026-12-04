import { useMemo, useState } from 'react';
import { Empty, Input, Segmented, Tag, Typography } from 'antd';
import { BASE_WORDS, WORDS, dictionary } from '../data';
import type { WordEntry } from '../xing/dictionary';
import { WordGlyph } from './Glyph';

interface Props {
    recent: string[];
    onSelect: (word: string) => void;
    onUse: (word: string) => void;
}

const { Text } = Typography;

function matches(entry: WordEntry, query: string): boolean {
    if (query === '') return true;
    const q = query.toLowerCase();
    return (
        entry.word.toLowerCase().includes(q) ||
        entry.zh.includes(query) ||
        entry.en.toLowerCase().includes(q) ||
        entry.gloss.includes(query) ||
        entry.cat.includes(query)
    );
}

export function Palette({ recent, onSelect, onUse }: Props) {
    const [query, setQuery] = useState('');
    const [tab, setTab] = useState<'base' | 'all'>('base');

    const list = useMemo(() => {
        const source = tab === 'base' ? BASE_WORDS : WORDS;
        return source.filter((entry) => matches(entry, query.trim())).slice(0, 160);
    }, [tab, query]);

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
                <span>部件库</span>
                <Tag color="default">{tab === 'base' ? BASE_WORDS.length : WORDS.length} 字</Tag>
            </div>

            <Input
                allowClear
                placeholder="搜中文 / 英文键名 / 释义"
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
                    { label: '全部词', value: 'all' },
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
                            <span
                                key={entry.word}
                                className="recent-chip"
                                onClick={() => onSelect(entry.word)}
                            onDoubleClick={() => onUse(entry.word)}
                                title={`${entry.zh}（${entry.word}）`}
                            >
                                <WordGlyph word={entry.word} size={22} />
                            </span>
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
                            <WordGlyph word={entry.word} size={34} />
                            <div className="palette-row-text">
                                <span className="palette-zh">{entry.zh}</span>
                                <span className="palette-en">{entry.word}</span>
                            </div>
                        </div>
                    ))
                )}
                {list.length === 160 ? (
                    <Text type="secondary" style={{ fontSize: 12 }}>
                        只显示前 160 条，继续输入以缩小范围
                    </Text>
                ) : null}
            </div>
        </div>
    );
}
