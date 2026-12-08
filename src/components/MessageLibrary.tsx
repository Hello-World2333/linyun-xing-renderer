import { useMemo, useRef, useState } from 'react';
import { Alert, Button, Empty, Input, Modal, Popconfirm, Space, Tooltip, Typography } from 'antd';
import { CheckCircleFilled, ClockCircleOutlined, CopyOutlined, DeleteOutlined, DownloadOutlined, FileAddOutlined, FolderOpenOutlined, ImportOutlined, SafetyOutlined, BookOutlined } from '@ant-design/icons';
import { dictionary } from '../data';
import { evalNode, nodeToDsl } from '../xing/dsl';
import { Glyph } from './Glyph';
import { exportMessages, importMessages, messageTitle, type XingMessage } from '../xing/messages';
import { inspectDictionaryArticle } from '../xing/dictionaryArticles';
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
    const nodes = useMemo(() => {
        try { return messageTitle(dsl, dictionary); } catch { return []; }
    }, [dsl]);
    return <div className="message-title" aria-label="文章标题（第一行兴语）" title={nodes.map(nodeToDsl).join(' ')}>
        {nodes.map((node, index) => {
            let shape = null;
            try { shape = evalNode(node, dictionary); } catch { /* 草稿仍可导出 */ }
            return <Glyph key={index} shape={shape} size={36} style={{ flexShrink: 0 }} />;
        })}
        {!nodes.length && <Typography.Text type="secondary">编辑中的草稿</Typography.Text>}
    </div>;
}

export function MessageLibrary({ open, messages, activeId, error, onClose, onOpen, onNew, onGenerate, onDelete, onImport }: Props) {
    const fileInput = useRef<HTMLInputElement>(null);
    const [importError, setImportError] = useState<string | null>(null);
    const [query, setQuery] = useState('');
    const sorted = useMemo(() => open ? [...messages].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .filter(item => item.dsl.toLowerCase().includes(query.trim().toLowerCase())) : [], [messages, query, open]);
    if (!open) return null;
    return <Modal title={<Space><FolderOpenOutlined />文章库 <Typography.Text type="secondary">{messages.length} 篇</Typography.Text></Space>}
        open={open} onCancel={onClose} footer={null} width={760}>
        <div className="library-toolbar">
            <Button type="primary" icon={<FileAddOutlined />} onClick={onNew} disabled={!!error}>新建文章</Button>
            <Space wrap>
                <Button icon={<BookOutlined />} onClick={onGenerate} disabled={!!error}>快速生成字典条目</Button>
                <Button icon={<ImportOutlined />} onClick={() => fileInput.current?.click()}>导入</Button>
                <Button icon={<DownloadOutlined />} disabled={!messages.length} onClick={() => download(exportMessages(messages), 'xing-messages.json', 'application/json')}>备份全部</Button>
            </Space>
        </div>
        <div className="library-status"><SafetyOutlined /><span>自动保存在此浏览器 · 首行字形作为标题</span><Tooltip title="导出备份可转移到其他浏览器，并保留未完成草稿。"><DownloadOutlined /></Tooltip></div>
        <Input.Search aria-label="搜索文章 XCL" placeholder="搜索文章 XCL…" allowClear value={query} onChange={event => setQuery(event.target.value)} style={{ marginBottom: 12 }} />
        <input hidden ref={fileInput} type="file" multiple accept=".json,.xcl,.dsl,.txt,text/plain,application/json" aria-label="导入文章文件" onChange={event => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = '';
            void Promise.all(files.map(file => file.text().then(text => importMessages(text, dictionary))))
                .then(groups => { onImport(groups.flat()); setImportError(null); })
                .catch(reason => setImportError(reason instanceof Error ? reason.message : '无法读取文章文件'));
        }} />
        {(error || importError) && <Alert showIcon type="error" title={error || importError} style={{ marginBottom: 12 }} />}
        {!sorted.length ? <Empty description={query ? '没有匹配的文章' : '开始书写即可自动收录，也可以导入 XCL 文件'} /> : <div className="message-list">
            {sorted.map(item => <article key={item.id} className={`message-item${item.id === activeId ? ' is-active' : ''}`}>
                <Tooltip title={item.id === activeId ? '当前文章' : '打开文章'}>
                    <span className="message-state" aria-label={item.id === activeId ? '当前文章' : '已保存文章'}>
                        {item.id === activeId ? <CheckCircleFilled /> : <FolderOpenOutlined />}
                    </span>
                </Tooltip>
                <button type="button" className="message-open" aria-label={item.id === activeId ? '继续编辑当前文章' : '打开文章'} onClick={() => onOpen(item)} disabled={!!error}>
                    <MessageTitle dsl={item.dsl} />
                    {inspectDictionaryArticle(item.dsl, dictionary)?.article && <Typography.Text type="secondary">字典条目</Typography.Text>}
                    {inspectDictionaryArticle(item.dsl, dictionary)?.warning && <Typography.Text type="warning">字典条目格式警告</Typography.Text>}
                    <span className="message-time"><ClockCircleOutlined /> {new Date(item.updatedAt).toLocaleString()}</span>
                </button>
                <Space className="message-actions" size={2}>
                    <Tooltip title="复制为新文章"><Button type="text" icon={<CopyOutlined />} aria-label="复制为新文章" disabled={!!error} onClick={() => {
                        const now = new Date().toISOString();
                        onImport([{ ...item, id: crypto.randomUUID(), createdAt: now, updatedAt: now }]);
                    }} /></Tooltip>
                    <Tooltip title="导出 XCL"><Button type="text" icon={<DownloadOutlined />} aria-label="导出 XCL" onClick={() => download(item.dsl, `xing-message-${item.id.slice(0, 8)}.xcl`, 'text/plain')} /></Tooltip>
                    <Popconfirm title="删除这篇本地文章？" okText="删除" cancelText="取消" onConfirm={() => onDelete(item.id)}>
                        <Button type="text" danger icon={<DeleteOutlined />} aria-label="删除文章" title="删除文章" />
                    </Popconfirm>
                </Space>
            </article>)}
        </div>}
    </Modal>;
}
