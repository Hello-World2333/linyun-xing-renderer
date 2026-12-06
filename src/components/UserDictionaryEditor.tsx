import { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Alert, Button, Input, Modal, Space, Typography } from 'antd';
import { dictionary, userDictionary } from '../data';
import { isSingleGlyph, parseDsl, type Node } from '../xing/dsl';
import type { Shape } from '../xing/geometry';
import { evaluateUserNode } from '../data/userDictionary';
import { Glyph } from './Glyph';

export const useDictionaryRevision = () => useSyncExternalStore(userDictionary.subscribe, userDictionary.getRevision, userDictionary.getRevision);
export function UserDictionaryError() {
    useDictionaryRevision();
    const error = userDictionary.getError();
    return error ? <Alert type="error" showIcon title={error} style={{ marginBottom: 8 }} /> : null;
}

export function UserDictionaryEditor({ word, node, shape, onClose }: {
    /** undefined 为新增；已存在的词名不能修改，避免悬空引用。 */
    word?: string; node?: Node | null; shape?: Shape | null; onClose: () => void;
}) {
    const original = word ? dictionary.get(word) : undefined;
    const [name, setName] = useState(word ?? '');
    const [zh, setZh] = useState(original?.zh ?? '');
    const [gloss, setGloss] = useState(original?.gloss ?? '');
    const [note, setNote] = useState(original?.note ?? '');
    const [dsl, setDsl] = useState('');
    const [error, setError] = useState<string | null>(null);
    const preview = useMemo(() => {
        try {
            if (dsl.trim()) {
                const nodes = parseDsl(dsl, dictionary);
                if (!isSingleGlyph(nodes)) throw new Error('必须是一个完整字形');
                return { shape: evaluateUserNode(nodes[0], dictionary), error: null };
            }
            return { shape: shape ?? (node ? evaluateUserNode(node, dictionary) : word ? dictionary.shape(word) : null), error: null };
        } catch (error) { return { shape: null, error: error instanceof Error ? error.message : String(error) }; }
    }, [dsl, node, shape, word]);
    const save = () => {
        try {
            if (!word && userDictionary.isBuiltin(name.trim())) throw new Error('该词名属于内置词条，请从词条详情中编辑覆盖');
            if (!word && userDictionary.isUser(name.trim())) throw new Error('该词名已存在，请从词条详情中编辑');
            userDictionary.save({ word: name, zh, gloss, note,
                ...(dsl.trim() ? { dsl } : !word && shape ? { shape } : !word && node ? { node } : {}) });
            onClose();
        } catch (error) { setError(error instanceof Error ? error.message : String(error)); }
    };
    return <Modal open onCancel={onClose} onOk={save} okText="保存到本地字典" title={word ? `编辑词条 · ${word}` : '添加自造字'} width={560}>
        <Space direction="vertical" style={{ width: '100%' }} size={10}>
            <Typography.Text type="secondary">内置词条修改保存为本地覆盖，可随时取消。字形使用完整快照，之后不随来源词条变化。</Typography.Text>
            {error ? <Alert type="error" showIcon title={error} /> : null}
            <label style={{ width: '100%' }}>词名（DSL 标识符）<Input value={name} disabled={!!word} onChange={(event) => setName(event.target.value)} placeholder="my_word" /></label>
            <label style={{ width: '100%' }}>中文名称<Input value={zh} onChange={(event) => setZh(event.target.value)} /></label>
            <label style={{ width: '100%' }}>释义<Input.TextArea value={gloss} onChange={(event) => setGloss(event.target.value)} autoSize={{ minRows: 2, maxRows: 5 }} /></label>
            <label style={{ width: '100%' }}>词条注释<Input.TextArea value={note} onChange={(event) => setNote(event.target.value)} autoSize={{ minRows: 2, maxRows: 5 }} /></label>
            <label style={{ width: '100%' }}>新字形 DSL（一个完整字形）<Input.TextArea value={dsl} onChange={(event) => setDsl(event.target.value)} placeholder={word ? '留空保留当前字形；例如 lr(heart think)' : shape || node ? '留空保存选中完整字形；也可输入 DSL' : '例如 lr(heart think)'} autoSize={{ minRows: 2, maxRows: 5 }} /></label>
            {preview.error ? <Alert type="warning" title={preview.error} /> : <Glyph shape={preview.shape} size={100} />}
        </Space>
    </Modal>;
}

export function UserDictionaryTools({ node, shape }: { node?: Node | null; shape?: Shape | null }) {
    const [open, setOpen] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const fileRef = useRef<HTMLInputElement>(null);
    const exportFile = () => {
        const url = URL.createObjectURL(new Blob([userDictionary.exportJson()], { type: 'application/json' }));
        const link = document.createElement('a'); link.href = url; link.download = 'xing-user-dictionary.json'; link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    return <div style={{ marginBottom: 8 }}>
        <UserDictionaryError />
        {error ? <Alert type="error" title={error} closable onClose={() => setError(null)} /> : null}
        {notice ? <Alert type="success" title={notice} closable onClose={() => setNotice(null)} /> : null}
        <Space wrap size={4}>
            <Button size="small" onClick={() => setOpen(true)}>{node || shape ? '选中字形加入字典' : '添加自造字（DSL）'}</Button>
            <Button size="small" onClick={exportFile}>导出字典</Button>
            <Button size="small" onClick={() => fileRef.current?.click()}>导入字典</Button>
        </Space>
        <input ref={fileRef} type="file" accept="application/json,.json" style={{ display: 'none' }} onChange={async (event) => {
            const file = event.target.files?.[0]; event.target.value = '';
            if (!file) return;
            try {
                if (file.size > 10_000_000) throw new Error('字典文件超过 10 MB');
                userDictionary.importJson(await file.text()); setError(null); setNotice('用户字典已导入并保存；同名用户条目已覆盖。');
            } catch (error) { setError(error instanceof Error ? error.message : String(error)); }
        }} />
        {open ? <UserDictionaryEditor node={node} shape={shape} onClose={() => setOpen(false)} /> : null}
    </div>;
}
