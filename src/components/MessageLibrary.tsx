import { useMemo, useRef, useState } from 'react';
import { Alert, Button, Empty, Modal, Popconfirm, Space, Tag, Typography } from 'antd';
import { dictionary } from '../data';
import { evalNode, nodeToDsl } from '../xing/dsl';
import { Glyph } from './Glyph';
import { exportMessages, importMessages, messageTitle, type XingMessage } from '../xing/messages';

interface Props {
    open: boolean;
    messages: XingMessage[];
    activeId: string | null;
    dirty: boolean;
    error: string | null;
    onClose: () => void;
    onSave: (copy?: boolean) => void;
    onOpen: (item: XingMessage) => void;
    onNew: () => void;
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
    return <div style={{ display: 'flex', overflowX: 'auto', minHeight: 40 }} aria-label="文章标题（第一行兴语）" title={nodes.map(nodeToDsl).join(' ')}>
        {nodes.map((node, index) => {
            let shape = null;
            try { shape = evalNode(node, dictionary); } catch { /* 错误存档仍可导出 */ }
            return <Glyph key={index} shape={shape} size={36} style={{ flexShrink: 0 }} />;
        })}
        {!nodes.length && <Typography.Text type="warning">无法读取标题</Typography.Text>}
    </div>;
}

export function MessageLibrary({ open, messages, activeId, dirty, error, onClose, onSave, onOpen, onNew, onDelete, onImport }: Props) {
    const fileInput = useRef<HTMLInputElement>(null);
    const [importError, setImportError] = useState<string | null>(null);
    const sorted = useMemo(() => [...messages].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [messages]);
    return <Modal title="文章库" open={open} onCancel={onClose} footer={null} width={760}>
        <Typography.Paragraph type="secondary">文章保存在当前浏览器。标题取内容第一行的兴语字形；使用 line() 换行。导出备份可转移到其他浏览器。</Typography.Paragraph>
        <Space wrap style={{ marginBottom: 16 }}>
            <Button type="primary" onClick={() => onSave()}>保存当前文章</Button>
            {activeId && <Button onClick={() => onSave(true)}>另存为新文章</Button>}
            <Popconfirm title="新建空白文章？" description="请先保存当前书写板中的改动。" onConfirm={onNew} okText="新建" cancelText="取消"><Button>新建文章</Button></Popconfirm>
            <Button onClick={() => fileInput.current?.click()}>导入文章</Button>
            <Button disabled={!messages.length} onClick={() => download(exportMessages(messages), 'xing-messages.json', 'application/json')}>导出全部</Button>
        </Space>
        <input hidden ref={fileInput} type="file" multiple accept=".json,.dsl,.txt,text/plain,application/json" aria-label="导入文章文件" onChange={event => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = '';
            void Promise.all(files.map(file => file.text().then(text => importMessages(text, dictionary))))
                .then(groups => { onImport(groups.flat()); setImportError(null); })
                .catch(reason => setImportError(reason instanceof Error ? reason.message : '无法读取文章文件'));
        }} />
        {(error || importError) && <Alert showIcon type="error" title={error || importError} style={{ marginBottom: 12 }} />}
        {activeId && <Typography.Paragraph type="secondary">{dirty ? '当前文章有未保存的改动' : '当前文章已保存'}</Typography.Paragraph>}
        {!sorted.length ? <Empty description="还没有文章，保存当前书写板或导入 DSL 文件即可开始" /> : <div style={{ maxHeight: '55vh', overflowY: 'auto' }}>
            {sorted.map(item => <article key={item.id} style={{ borderTop: '1px solid #ffffff20', padding: '12px 0' }}>
                <MessageTitle dsl={item.dsl} />
                <Space wrap style={{ marginTop: 6 }}>
                    {item.id === activeId && <Tag color="gold">当前文章</Tag>}
                    <Typography.Text type="secondary">{new Date(item.updatedAt).toLocaleString()}</Typography.Text>
                    <Popconfirm title="打开这篇文章？" description="会替换当前书写板，请先保存改动。" okText="打开" cancelText="取消" onConfirm={() => onOpen(item)}><Button size="small">打开</Button></Popconfirm>
                    <Button size="small" onClick={() => download(item.dsl, `xing-message-${item.id.slice(0, 8)}.dsl`, 'text/plain')}>导出 DSL</Button>
                    <Popconfirm title="删除这篇本地文章？" okText="删除" cancelText="取消" onConfirm={() => onDelete(item.id)}><Button size="small" danger>删除</Button></Popconfirm>
                </Space>
            </article>)}
        </div>}
    </Modal>;
}
