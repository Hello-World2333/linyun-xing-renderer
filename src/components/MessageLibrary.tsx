import { useMemo, useRef, useState } from 'react';
import { Alert, Button, Empty, Input, Modal, Popconfirm, Space, Tooltip, Typography } from 'antd';
import { CheckCircleFilled, ClockCircleOutlined, CopyOutlined, DeleteOutlined, DownloadOutlined, FileAddOutlined, FolderOpenOutlined, ImportOutlined, SafetyOutlined, BookOutlined } from '@ant-design/icons';
import { dictionary } from '../data';
import { evalNode, nodeToDsl } from '../xing/dsl';
import { Glyph } from './Glyph';
import { exportMessages, importMessages, messageTitle, type XingMessage } from '../xing/messages';
import { inspectDictionaryArticle } from '../xing/dictionaryArticles';
import { useT } from '../i18n';
import './MessageLibrary.css';

interface Props {
    open: boolean;
    messages: XingMessage[];
    activeId: string | null;
    error: string | null;
    onClose: () => void;
    onOpen: (item: XingMessage) => void;
    onNew: () => void;
    onGenerate: () => void;
    onDelete: (id: string) => void;
    onImport: (items: XingMessage[]) => void;
}

function download(text: string, name: string, type: string) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function MessageTitle({ dsl }: { dsl: string }) {
    const t = useT();
    const nodes = useMemo(() => {
        try { return messageTitle(dsl, dictionary); } catch { return []; }
    }, [dsl]);
    return <div className="message-title" aria-label={t('library.titleAria')} title={nodes.map(nodeToDsl).join(' ')}>
        {nodes.map((node, index) => {
            let shape = null;
            try { shape = evalNode(node, dictionary); } catch { /* 草稿仍可导出 */ }
            return <Glyph key={index} shape={shape} size={36} style={{ flexShrink: 0 }} />;
        })}
        {!nodes.length && <Typography.Text type="secondary">{t('library.draftTitle')}</Typography.Text>}
    </div>;
}

export function MessageLibrary({ open, messages, activeId, error, onClose, onOpen, onNew, onGenerate, onDelete, onImport }: Props) {
    const t = useT();
    const fileInput = useRef<HTMLInputElement>(null);
    const [importError, setImportError] = useState<string | null>(null);
    const [query, setQuery] = useState('');
    const sorted = useMemo(() => open ? [...messages].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .filter(item => item.dsl.toLowerCase().includes(query.trim().toLowerCase())) : [], [messages, query, open]);
    if (!open) return null;
    return <Modal title={<Space><FolderOpenOutlined />{t('library.title')} <Typography.Text type="secondary">{t('library.count', { count: messages.length })}</Typography.Text></Space>}
        open={open} onCancel={onClose} footer={null} width={760}>
        <div className="library-toolbar">
            <Button type="primary" icon={<FileAddOutlined />} onClick={onNew} disabled={!!error}>{t('library.newMessage')}</Button>
            <Space wrap>
                <Button icon={<BookOutlined />} onClick={onGenerate} disabled={!!error}>{t('library.generateEntry')}</Button>
                <Button icon={<ImportOutlined />} onClick={() => fileInput.current?.click()}>{t('common.import')}</Button>
                <Button icon={<DownloadOutlined />} disabled={!messages.length} onClick={() => download(exportMessages(messages), 'xing-messages.json', 'application/json')}>{t('library.backupAll')}</Button>
            </Space>
        </div>
        <div className="library-status"><SafetyOutlined /><span>{t('library.status')}</span><Tooltip title={t('library.backupHint')}><DownloadOutlined /></Tooltip></div>
        <Input.Search aria-label={t('library.searchAria')} placeholder={t('library.searchPlaceholder')} allowClear value={query} onChange={event => setQuery(event.target.value)} style={{ marginBottom: 12 }} />
        <input hidden ref={fileInput} type="file" multiple accept=".json,.xcl,.dsl,.txt,text/plain,application/json" aria-label={t('library.importAria')} onChange={event => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = '';
            void Promise.all(files.map(file => file.text().then(text => importMessages(text, dictionary))))
                .then(groups => { onImport(groups.flat()); setImportError(null); })
                .catch(reason => setImportError(reason instanceof Error ? reason.message : t('library.importFailed')));
        }} />
        {(error || importError) && <Alert showIcon type="error" title={error || importError} style={{ marginBottom: 12 }} />}
        {!sorted.length ? <Empty description={query ? t('library.noMatch') : t('library.empty')} /> : <div className="message-list">
            {sorted.map(item => <article key={item.id} className={`message-item${item.id === activeId ? ' is-active' : ''}`}>
                <Tooltip title={item.id === activeId ? t('library.current') : t('library.open')}>
                    <span className="message-state" aria-label={item.id === activeId ? t('library.current') : t('library.savedState')}>
                        {item.id === activeId ? <CheckCircleFilled /> : <FolderOpenOutlined />}
                    </span>
                </Tooltip>
                <button type="button" className="message-open" aria-label={item.id === activeId ? t('library.continueEditing') : t('library.open')} onClick={() => onOpen(item)} disabled={!!error}>
                    <MessageTitle dsl={item.dsl} />
                    {inspectDictionaryArticle(item.dsl, dictionary)?.article && <Typography.Text type="secondary">{t('library.articleBadge')}</Typography.Text>}
                    {inspectDictionaryArticle(item.dsl, dictionary)?.warning && <Typography.Text type="warning">{t('library.articleWarning')}</Typography.Text>}
                    <span className="message-time"><ClockCircleOutlined /> {new Date(item.updatedAt).toLocaleString()}</span>
                </button>
                <Space className="message-actions" size={2}>
                    <Tooltip title={t('library.copyAsNew')}><Button type="text" icon={<CopyOutlined />} aria-label={t('library.copyAsNew')} disabled={!!error} onClick={() => {
                        const now = new Date().toISOString();
                        onImport([{ ...item, id: crypto.randomUUID(), createdAt: now, updatedAt: now }]);
                    }} /></Tooltip>
                    <Tooltip title={t('library.exportXcl')}><Button type="text" icon={<DownloadOutlined />} aria-label={t('library.exportXcl')} onClick={() => download(item.dsl, `xing-message-${item.id.slice(0, 8)}.xcl`, 'text/plain')} /></Tooltip>
                    <Popconfirm title={t('library.deleteConfirm')} okText={t('common.delete')} cancelText={t('common.cancel')} onConfirm={() => onDelete(item.id)}>
                        <Button type="text" danger icon={<DeleteOutlined />} aria-label={t('library.deleteAria')} title={t('library.deleteAria')} />
                    </Popconfirm>
                </Space>
            </article>)}
        </div>}
    </Modal>;
}
