import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Alert, Button, Collapse, Empty, Input, Modal, Segmented, Select, Tag, Typography } from 'antd';
import { dictionary, WORDS } from '../data';
import { DICTIONARY_ARTICLE_TYPES, generateDictionaryArticle } from '../xing/dictionaryArticles';
import { isSingleGlyph, parseDsl } from '../xing/dsl';
import { evaluateUserNode } from '../xing/glyphValidation';
import { getNotedGlyphs, searchGlyphs } from '../xing/notedGlyphs';
import { Glyph, WordGlyph } from './Glyph';

export interface DictionaryArticleGeneratorProps {
    open: boolean;
    onClose: () => void;
    /** 将生成的条目覆盖到当前文章。 */
    onGenerate: (dsl: string) => void;
    /** 将生成的条目另存为新文章。 */
    onSaveAs: (dsl: string) => void;
    initialDsl: string | null;
    notes: Record<string, string>;
}

export function DictionaryArticleGenerator({
    open,
    onClose,
    onGenerate,
    onSaveAs,
    initialDsl,
    notes,
}: DictionaryArticleGeneratorProps) {
    const [dsl, setDsl] = useState(initialDsl ?? WORDS[0]?.word ?? '');
    const [type, setType] = useState('noun');
    const [query, setQuery] = useState('');
    const [category, setCategory] = useState('all');
    const [activeIndex, setActiveIndex] = useState(0);
    const [advancedKeys, setAdvancedKeys] = useState<string[]>([]);
    const listRef = useRef<HTMLDivElement>(null);
    const id = useId();
    const listId = `${id}-results`;
    const hintId = `${id}-hint`;

    useEffect(() => {
        if (open) {
            setDsl(initialDsl ?? WORDS[0]?.word ?? '');
            setType('noun');
            setQuery('');
            setCategory('all');
            setActiveIndex(0);
            setAdvancedKeys([]);
        }
    }, [open, initialDsl]);

    const notedGlyphs = useMemo(() => getNotedGlyphs(notes), [notes]);
    const results = useMemo(() => searchGlyphs(
        query,
        category === 'noted' ? [] : WORDS,
        category === 'builtin' ? [] : notedGlyphs,
        notes,
        60,
    ), [query, category, notedGlyphs, notes]);
    const selectedIndex = results.length ? Math.min(activeIndex, results.length - 1) : -1;

    useEffect(() => {
        if (open && selectedIndex >= 0) {
            listRef.current?.children[selectedIndex]?.scrollIntoView({ block: 'nearest' });
        }
    }, [open, query, category, selectedIndex]);

    const selected = useMemo(() => {
        const entry = dictionary.get(dsl);
        const noted = notedGlyphs.find(glyph => glyph.dsl === dsl || glyph.key === dsl);
        let shape = null;
        try {
            const nodes = parseDsl(dsl, dictionary);
            if (isSingleGlyph(nodes)) shape = evaluateUserNode(nodes[0], dictionary);
        } catch { /* Generation preview below reports invalid input. */ }
        return { shape, label: entry?.zh || noted?.note || '自定义字形', note: notes[dsl] || noted?.note || entry?.note };
    }, [dsl, notedGlyphs, notes]);

    const preview = useMemo(() => {
        if (!open) return { dsl: '', error: '' };
        try {
            return { dsl: generateDictionaryArticle(dsl, type, dictionary), error: '' };
        } catch (error) {
            return { dsl: '', error: error instanceof Error ? error.message : '无法生成字典条目' };
        }
    }, [open, dsl, type]);

    function selectResult(index: number) {
        const hit = results[index];
        if (hit) setDsl(hit.kind === 'word' ? hit.entry.word : hit.glyph.dsl);
    }

    function applyPreview(onApply: (dsl: string) => void) {
        if (!preview.dsl || preview.error) return;
        onApply(preview.dsl);
        onClose();
    }

    const previewInvalid = !preview.dsl || Boolean(preview.error);

    if (!open) return null;
    return (
        <Modal
            title="快速生成字典条目"
            open={open}
            onCancel={onClose}
            footer={[
                <Button key="cancel" onClick={onClose}>取消</Button>,
                <Button key="save-as" disabled={previewInvalid} onClick={() => applyPreview(onSaveAs)}>另存为</Button>,
                <Button key="overwrite" type="primary" disabled={previewInvalid} onClick={() => applyPreview(onGenerate)}>覆盖到当前文章</Button>,
            ]}
            width={720}
        >
            <div style={{ display: 'grid', gap: 12 }}>
                <label htmlFor={`${id}-search`}>内置文字或备注字形</label>
                <Input
                    id={`${id}-search`}
                    aria-label="搜索内置文字或备注字形"
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={open}
                    aria-controls={listId}
                    aria-activedescendant={selectedIndex >= 0 ? `${id}-option-${selectedIndex}` : undefined}
                    aria-describedby={hintId}
                    placeholder="搜索词名、中文释义或备注"
                    value={query}
                    allowClear
                    onChange={event => { setQuery(event.target.value); setActiveIndex(0); }}
                    onKeyDown={event => {
                        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                            event.preventDefault();
                            if (results.length) setActiveIndex((selectedIndex + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length);
                        } else if (event.key === 'Enter') {
                            event.preventDefault();
                            event.stopPropagation();
                            selectResult(selectedIndex);
                        }
                    }}
                />
                <Segmented
                    block
                    aria-label="选字分类"
                    value={category}
                    options={[
                        { label: '全部', value: 'all' },
                        { label: '内置文字', value: 'builtin' },
                        { label: '备注字形', value: 'noted' },
                    ]}
                    onChange={value => { setCategory(value); setActiveIndex(0); }}
                />
                <div
                    ref={listRef}
                    id={listId}
                    role="listbox"
                    aria-label="字形搜索结果"
                    className="source-command-list"
                    style={{ maxHeight: 240, margin: 0 }}
                >
                    {results.map((hit, index) => {
                        const value = hit.kind === 'word' ? hit.entry.word : hit.glyph.dsl;
                        const label = hit.kind === 'word' ? hit.entry.zh || hit.entry.word : hit.glyph.note;
                        const note = hit.kind === 'word' ? notes[hit.entry.word] || hit.entry.note : undefined;
                        return (
                            <button
                                key={hit.kind === 'word' ? `word:${hit.entry.word}` : `noted:${hit.glyph.key}`}
                                id={`${id}-option-${index}`}
                                type="button"
                                role="option"
                                aria-selected={value === dsl}
                                tabIndex={-1}
                                className={`source-command-item${index === selectedIndex ? ' is-active' : ''}`}
                                onMouseDown={event => event.preventDefault()}
                                onMouseEnter={() => setActiveIndex(index)}
                                onClick={() => selectResult(index)}
                            >
                                <span className="source-command-glyph" aria-hidden="true">
                                    {hit.kind === 'word' ? <WordGlyph word={value} size={40} /> : <Glyph shape={hit.glyph.shape} size={40} />}
                                </span>
                                <span className="source-command-text">
                                    <span className="source-command-label"><Tag>{hit.kind === 'word' ? '内置' : '备注'}</Tag>{label}</span>
                                    <span className="source-command-detail">{value}</span>
                                    {note && <span className="source-command-note">备注：{note}</span>}
                                </span>
                                {value === dsl && <Tag color="gold">已选</Tag>}
                            </button>
                        );
                    })}
                </div>
                {!results.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={category === 'noted' && !notedGlyphs.length ? '暂无备注字形，可在高级区输入自定义 XCL' : '没有匹配结果，换个关键词试试'} />}
                <div id={hintId} className="source-command-hint">↑ ↓ 浏览 · Enter 选中 · 每类最多显示 60 条，输入关键词可缩小范围</div>
                <div role="status" aria-label="已选字形" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 12, border: '1px solid #d9b36c', borderRadius: 6 }}>
                    {selected.shape && <Glyph shape={selected.shape} size={64} style={{ flexShrink: 0 }} />}
                    <div className="source-command-text">
                        <Typography.Text type="secondary">已选字形</Typography.Text>
                        <span className="source-command-label">{selected.label}</span>
                        <span className="source-command-detail">{dsl || '尚未选择'}</span>
                        {selected.note && <span className="source-command-note">备注：{selected.note}</span>}
                    </div>
                </div>
                <Collapse
                    size="small"
                    activeKey={advancedKeys}
                    onChange={keys => setAdvancedKeys(typeof keys === 'string' ? [keys] : keys)}
                    items={[{
                        key: 'custom',
                        label: '高级：自定义 XCL',
                        children: <div style={{ display: 'grid', gap: 8 }}>
                            <label htmlFor={`${id}-dsl`}>完整 XCL 单字</label>
                            <Input
                                id={`${id}-dsl`}
                                aria-label="完整 XCL 单字"
                                value={dsl}
                                onChange={event => setDsl(event.target.value)}
                                placeholder="输入内置词名或自定义组合的完整 XCL"
                                spellCheck={false}
                                status={preview.error ? 'error' : undefined}
                            />
                            <Typography.Text type="secondary">修改后直接更新已选字形与生成预览。</Typography.Text>
                        </div>,
                    }]}
                />
                <label htmlFor="dictionary-article-type">条目类型</label>
                <Select
                    id="dictionary-article-type"
                    aria-label="条目类型"
                    value={type}
                    options={DICTIONARY_ARTICLE_TYPES.map(item => ({ value: item.value, label: item.label }))}
                    onChange={setType}
                    style={{ width: '100%' }}
                />
                {preview.error && <Alert type="error" showIcon title={preview.error} />}
                <Typography.Text type="secondary">“覆盖到当前文章”将替换当前文章内容；“另存为”将新建文章。</Typography.Text>
                <label htmlFor="dictionary-article-preview">预览 XCL</label>
                <Input.TextArea
                    id="dictionary-article-preview"
                    aria-label="预览 XCL"
                    value={preview.dsl}
                    readOnly
                    autoSize={{ minRows: 7, maxRows: 16 }}
                    spellCheck={false}
                    placeholder="生成的字典条目 XCL 将显示在这里"
                />
            </div>
        </Modal>
    );
}
