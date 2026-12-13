import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Alert, Button, Collapse, Empty, Input, Modal, Segmented, Select, Tag, Typography } from 'antd';
import { dictionary, WORDS } from '../data';
import { DICTIONARY_ARTICLE_TYPES, generateDictionaryArticle } from '../xing/dictionaryArticles';
import { isSingleGlyph, parseDsl } from '../xing/dsl';
import { evaluateUserNode } from '../xing/glyphValidation';
import { getNotedGlyphs, searchGlyphs } from '../xing/notedGlyphs';
import { Glyph, WordGlyph } from './Glyph';
import { useT } from '../i18n';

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
    const t = useT();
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
        return { shape, label: entry?.zh || noted?.note || t('articles.generator.customGlyph'), note: notes[dsl] || noted?.note || entry?.note };
    }, [dsl, notedGlyphs, notes, t]);

    const preview = useMemo(() => {
        if (!open) return { dsl: '', error: '' };
        try {
            return { dsl: generateDictionaryArticle(dsl, type, dictionary), error: '' };
        } catch (error) {
            return { dsl: '', error: error instanceof Error ? error.message : t('articles.generator.generateFailed') };
        }
    }, [open, dsl, type, t]);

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
            title={t('articles.generator.title')}
            open={open}
            onCancel={onClose}
            footer={[
                <Button key="cancel" onClick={onClose}>{t('common.cancel')}</Button>,
                <Button key="save-as" disabled={previewInvalid} onClick={() => applyPreview(onSaveAs)}>{t('articles.generator.saveAs')}</Button>,
                <Button key="overwrite" type="primary" disabled={previewInvalid} onClick={() => applyPreview(onGenerate)}>{t('articles.generator.overwrite')}</Button>,
            ]}
            width={720}
        >
            <div style={{ display: 'grid', gap: 12 }}>
                <label htmlFor={`${id}-search`}>{t('articles.generator.sourceLabel')}</label>
                <Input
                    id={`${id}-search`}
                    aria-label={t('articles.generator.searchAria')}
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={open}
                    aria-controls={listId}
                    aria-activedescendant={selectedIndex >= 0 ? `${id}-option-${selectedIndex}` : undefined}
                    aria-describedby={hintId}
                    placeholder={t('articles.generator.searchPlaceholder')}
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
                    aria-label={t('articles.generator.categoryAria')}
                    value={category}
                    options={[
                        { label: t('articles.generator.categoryAll'), value: 'all' },
                        { label: t('articles.generator.categoryBuiltin'), value: 'builtin' },
                        { label: t('articles.generator.categoryNoted'), value: 'noted' },
                    ]}
                    onChange={value => { setCategory(value); setActiveIndex(0); }}
                />
                <div
                    ref={listRef}
                    id={listId}
                    role="listbox"
                    aria-label={t('articles.generator.resultsAria')}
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
                                    <span className="source-command-label"><Tag>{hit.kind === 'word' ? t('articles.generator.badgeBuiltin') : t('articles.generator.badgeNoted')}</Tag>{label}</span>
                                    <span className="source-command-detail">{value}</span>
                                    {note && <span className="source-command-note">{t('articles.generator.noteLine', { note })}</span>}
                                </span>
                                {value === dsl && <Tag color="gold">{t('articles.generator.selected')}</Tag>}
                            </button>
                        );
                    })}
                </div>
                {!results.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={category === 'noted' && !notedGlyphs.length ? t('articles.generator.noNoted') : t('articles.generator.noResults')} />}
                <div id={hintId} className="source-command-hint">{t('articles.generator.hint')}</div>
                <div role="status" aria-label={t('articles.generator.selectedGlyph')} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 12, border: '1px solid #d9b36c', borderRadius: 6 }}>
                    {selected.shape && <Glyph shape={selected.shape} size={64} style={{ flexShrink: 0 }} />}
                    <div className="source-command-text">
                        <Typography.Text type="secondary">{t('articles.generator.selectedGlyph')}</Typography.Text>
                        <span className="source-command-label">{selected.label}</span>
                        <span className="source-command-detail">{dsl || t('articles.generator.notChosen')}</span>
                        {selected.note && <span className="source-command-note">{t('articles.generator.noteLine', { note: selected.note })}</span>}
                    </div>
                </div>
                <Collapse
                    size="small"
                    activeKey={advancedKeys}
                    onChange={keys => setAdvancedKeys(typeof keys === 'string' ? [keys] : keys)}
                    items={[{
                        key: 'custom',
                        label: t('articles.generator.advanced'),
                        children: <div style={{ display: 'grid', gap: 8 }}>
                            <label htmlFor={`${id}-dsl`}>{t('articles.generator.fullXcl')}</label>
                            <Input
                                id={`${id}-dsl`}
                                aria-label={t('articles.generator.fullXcl')}
                                value={dsl}
                                onChange={event => setDsl(event.target.value)}
                                placeholder={t('articles.generator.dslPlaceholder')}
                                spellCheck={false}
                                status={preview.error ? 'error' : undefined}
                            />
                            <Typography.Text type="secondary">{t('articles.generator.dslHint')}</Typography.Text>
                        </div>,
                    }]}
                />
                <label htmlFor="dictionary-article-type">{t('articles.generator.entryType')}</label>
                <Select
                    id="dictionary-article-type"
                    aria-label={t('articles.generator.entryType')}
                    value={type}
                    options={DICTIONARY_ARTICLE_TYPES.map(item => ({ value: item.value, label: t(item.key) }))}
                    onChange={setType}
                    style={{ width: '100%' }}
                />
                {preview.error && <Alert type="error" showIcon title={preview.error} />}
                <Typography.Text type="secondary">{t('articles.generator.footerHint')}</Typography.Text>
                <label htmlFor="dictionary-article-preview">{t('articles.generator.preview')}</label>
                <Input.TextArea
                    id="dictionary-article-preview"
                    aria-label={t('articles.generator.preview')}
                    value={preview.dsl}
                    readOnly
                    autoSize={{ minRows: 7, maxRows: 16 }}
                    spellCheck={false}
                    placeholder={t('articles.generator.previewPlaceholder')}
                />
            </div>
        </Modal>
    );
}
