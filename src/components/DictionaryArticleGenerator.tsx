import { useEffect, useMemo, useState } from 'react';
import { Alert, Input, Modal, Select, Typography } from 'antd';
import { dictionary, WORDS } from '../data';
import { DICTIONARY_ARTICLE_TYPES, generateDictionaryArticle } from '../xing/dictionaryArticles';
import { getNotedGlyphs } from '../xing/notedGlyphs';

export interface DictionaryArticleGeneratorProps {
    open: boolean;
    onClose: () => void;
    onGenerate: (dsl: string) => void;
    initialDsl: string | null;
    notes: Record<string, string>;
}

export function DictionaryArticleGenerator({
    open,
    onClose,
    onGenerate,
    initialDsl,
    notes,
}: DictionaryArticleGeneratorProps) {
    const [dsl, setDsl] = useState(initialDsl ?? WORDS[0]?.word ?? '');
    const [type, setType] = useState('noun');

    useEffect(() => {
        if (open) {
            setDsl(initialDsl ?? WORDS[0]?.word ?? '');
            setType('noun');
        }
    }, [open, initialDsl]);

    const options = useMemo(() => [
        ...WORDS.map(entry => ({
            value: entry.word,
            label: `内置 · ${entry.zh} (${entry.word})`,
            searchText: `${entry.word} ${entry.zh} ${entry.gloss} ${entry.en} ${entry.note} ${notes[entry.word] ?? ''}`,
        })),
        ...getNotedGlyphs(notes).map(glyph => ({
            value: glyph.dsl,
            label: `备注 · ${glyph.note} (${glyph.dsl})`,
            searchText: `${glyph.note} ${glyph.key} ${glyph.dsl}`,
        })),
    ], [notes]);

    const preview = useMemo(() => {
        if (!open) return { dsl: '', error: '' };
        try {
            return { dsl: generateDictionaryArticle(dsl, type, dictionary), error: '' };
        } catch (error) {
            return { dsl: '', error: error instanceof Error ? error.message : '无法生成字典条目' };
        }
    }, [open, dsl, type]);

    return (
        <Modal
            title="快速生成字典条目"
            open={open}
            onCancel={onClose}
            okText="生成"
            cancelText="取消"
            okButtonProps={{ disabled: !preview.dsl || Boolean(preview.error) }}
            onOk={() => {
                if (!preview.dsl || preview.error) return;
                onGenerate(preview.dsl);
                onClose();
            }}
            width={720}
        >
            <div style={{ display: 'grid', gap: 12 }}>
                <label htmlFor="dictionary-article-word">内置文字或备注字形</label>
                <Select
                    id="dictionary-article-word"
                    aria-label="内置文字或备注字形"
                    showSearch
                    placeholder="搜索词名、中文释义或备注"
                    value={options.some(option => option.value === dsl) ? dsl : undefined}
                    options={options}
                    filterOption={(input, option) => (option?.searchText ?? '').toLowerCase().includes(input.toLowerCase())}
                    onChange={setDsl}
                    style={{ width: '100%' }}
                />
                <label htmlFor="dictionary-article-dsl">完整 XCL 单字</label>
                <Input
                    id="dictionary-article-dsl"
                    aria-label="完整 XCL 单字"
                    value={dsl}
                    onChange={event => setDsl(event.target.value)}
                    placeholder="输入内置词名或自定义组合的完整 XCL"
                    spellCheck={false}
                    status={preview.error ? 'error' : undefined}
                />
                <Typography.Text type="secondary">可选择已有文字，也可直接输入自定义组合。</Typography.Text>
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
