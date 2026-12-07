import { useImperativeHandle, useRef, useState, type Ref, type RefObject } from 'react';
import { Button, Checkbox, ConfigProvider, Flex, Input, Typography, theme, type InputRef } from 'antd';
import type { EditorView } from '@codemirror/view';
import { EditorView as CMView } from '@codemirror/view';
import { closeSearchPanel, findNext, findPrevious, getSearchQuery, openSearchPanel, replaceAll, replaceNext, SearchQuery, setSearchQuery } from '@codemirror/search';

export interface EditorToolsHandle {
    search: (replace?: boolean) => boolean;
    gotoLine: () => boolean;
    find: (previous?: boolean) => boolean;
    close: () => boolean;
}
interface Props {
    editor: RefObject<EditorView | null>;
    ref?: Ref<EditorToolsHandle>;
}

/** The React controls are siblings of the CM host; CM only owns search state/highlights. */
export function EditorTools({ editor, ref }: Props) {
    const { token } = theme.useToken();
    const [mode, setMode] = useState<'search' | 'replace' | 'goto' | null>(null);
    const modeRef = useRef(mode);
    const [query, setQuery] = useState(() => new SearchQuery({ search: '', literal: true }));
    const [position, setPosition] = useState('');
    const [message, setMessage] = useState('');
    const searchInput = useRef<InputRef>(null);
    const gotoInput = useRef<InputRef>(null);
    const focusInput = (input: RefObject<InputRef | null>) => {
        // Wait for React to mount/show the requested field.
        requestAnimationFrame(() => input.current?.focus({ cursor: 'all' }));
    };
    const changeMode = (next: typeof mode) => { modeRef.current = next; setMode(next); setMessage(''); };
    const updateQuery = (next: SearchQuery) => {
        setQuery(next);
        setMessage('');
        editor.current?.dispatch({ effects: setSearchQuery.of(next) });
    };
    const showSearch = (replace = false) => {
        const view = editor.current;
        if (!view) return false;
        const current = getSearchQuery(view.state);
        const selection = view.state.selection.main;
        const selected = view.state.sliceDoc(selection.from, selection.to);
        const next = new SearchQuery({ ...current, search: selected && !selected.includes('\n') ? selected : current.search, literal: true });
        openSearchPanel(view);
        updateQuery(next);
        changeMode(replace ? 'replace' : 'search');
        focusInput(searchInput);
        return true;
    };
    const close = () => {
        if (!modeRef.current) return false;
        changeMode(null);
        if (editor.current) { closeSearchPanel(editor.current); editor.current.focus(); }
        return true;
    };
    const showGoto = () => {
        const view = editor.current;
        if (!view) return false;
        closeSearchPanel(view);
        const { head } = view.state.selection.main;
        const line = view.state.doc.lineAt(head);
        setPosition(`${line.number}:${head - line.from + 1}`);
        changeMode('goto');
        focusInput(gotoInput);
        return true;
    };
    const find = (previous = false) => {
        const view = editor.current;
        if (!view) return false;
        if (!getSearchQuery(view.state).valid) return showSearch(modeRef.current === 'replace');
        const found = (previous ? findPrevious : findNext)(view);
        setMessage(found ? '' : '未找到匹配项');
        // Consume F3 even when there is no match, so browser search never opens.
        return true;
    };
    useImperativeHandle(ref, () => ({ search: showSearch, gotoLine: showGoto, find, close }));
    if (!mode) return null;
    const invalidQuery = !!query.search && !query.valid;
    const patchQuery = (patch: Partial<Pick<SearchQuery, 'search' | 'replace' | 'caseSensitive' | 'wholeWord' | 'regexp'>>) => updateQuery(new SearchQuery({ ...query, ...patch }));
    const go = () => {
        const view = editor.current;
        if (!view) return;
        const match = /^\s*([1-9]\d*)(?:\s*:\s*([1-9]\d*))?\s*$/.exec(position);
        if (!match) { setMessage('请输入正整数行号或「行:列」，例如 12:3'); return; }
        const lineNumber = Number(match[1]);
        if (!Number.isSafeInteger(lineNumber) || lineNumber > view.state.doc.lines) { setMessage(`行号应在 1–${view.state.doc.lines} 之间`); return; }
        const line = view.state.doc.line(lineNumber);
        const column = Number(match[2] ?? 1);
        if (!Number.isSafeInteger(column) || column > line.length + 1) { setMessage(`第 ${lineNumber} 行的列号应在 1–${line.length + 1} 之间`); return; }
        const at = line.from + column - 1;
        view.dispatch({ selection: { anchor: at }, effects: CMView.scrollIntoView(at, { y: 'center' }), userEvent: 'select' });
        close();
    };
    const replace = (all: boolean) => {
        const view = editor.current;
        if (!view || !query.valid || view.state.readOnly) return;
        const changed = (all ? replaceAll : replaceNext)(view);
        setMessage(changed ? (all ? '已替换全部匹配项' : '') : '未找到可替换的匹配项');
    };
    return <ConfigProvider componentSize="middle" theme={{ token: { fontSize: 14, controlHeight: 32 } }}>
        <section className={`editor-tools editor-tools-${mode}`} aria-label={mode === 'goto' ? '跳转到行' : '查找和替换'} style={{ padding: 12, fontSize: 14, color: token.colorText, background: token.colorBgContainer, border: `1px solid ${token.colorBorder}`, borderRadius: token.borderRadius, marginBottom: 8 }} onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
            const key = event.key.toLowerCase();
            if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
            else if ((event.ctrlKey || event.metaKey) && ['f', 'h', 'g'].includes(key)) {
                event.preventDefault(); event.stopPropagation();
                if (key === 'g') showGoto(); else showSearch(key === 'h');
            } else if (event.key === 'F3' || (event.key === 'Enter' && mode !== 'goto' && event.target instanceof HTMLInputElement && event.target.type !== 'checkbox')) {
                event.preventDefault(); event.stopPropagation(); find(event.shiftKey);
            } else if (event.key === 'Enter' && mode === 'goto') { event.preventDefault(); event.stopPropagation(); go(); }
            else if ((event.ctrlKey || event.metaKey) && ['z', 'y'].includes(key)) event.stopPropagation();
        }}>
            <Flex vertical gap={8}>
                <Flex justify="space-between" align="center" gap={8}>
                    <Typography.Text strong>{mode === 'goto' ? '跳转到行 / 列' : mode === 'replace' ? '查找和替换' : '查找'}</Typography.Text>
                    <Button onClick={close} style={{ minHeight: 32 }} aria-label="关闭面板并聚焦编辑器">关闭 Esc</Button>
                </Flex>
                {mode === 'goto' ? <>
                    <Flex gap={8} wrap>
                        <Input ref={gotoInput} aria-label="行号或行:列" placeholder="行号或行:列，例如 12:3" value={position} status={message ? 'error' : undefined} onChange={(event) => { setPosition(event.target.value); setMessage(''); }} style={{ flex: '1 1 200px', minHeight: 32 }} />
                        <Button type="primary" onClick={go} style={{ minHeight: 32 }}>跳转</Button>
                    </Flex>
                    <Typography.Text type="secondary">行号和列号从 1 开始，Enter 跳转</Typography.Text>
                </> : <>
                    <Flex gap={8} wrap>
                        <Input ref={searchInput} aria-label="查找内容" placeholder="查找内容" value={query.search} status={invalidQuery ? 'error' : undefined} onChange={(event) => patchQuery({ search: event.target.value })} style={{ flex: '1 1 200px', minHeight: 32 }} />
                        <Button disabled={!query.valid} onClick={() => find(true)} style={{ minHeight: 32 }}>上一项</Button>
                        <Button disabled={!query.valid} onClick={() => find()} style={{ minHeight: 32 }}>下一项</Button>
                        <Button onClick={() => { changeMode(mode === 'replace' ? 'search' : 'replace'); }} style={{ minHeight: 32 }}>{mode === 'replace' ? '收起替换' : '展开替换'}</Button>
                    </Flex>
                    {mode === 'replace' && <Flex gap={8} wrap>
                        <Input aria-label="替换为" placeholder="替换为（留空表示删除）" value={query.replace} onChange={(event) => patchQuery({ replace: event.target.value })} style={{ flex: '1 1 200px', minHeight: 32 }} />
                        <Button disabled={!query.valid || editor.current?.state.readOnly} onClick={() => replace(false)} style={{ minHeight: 32 }}>替换</Button>
                        <Button disabled={!query.valid || editor.current?.state.readOnly} onClick={() => replace(true)} style={{ minHeight: 32 }}>全部替换</Button>
                    </Flex>}
                    <Flex gap={16} wrap align="center">
                        <Checkbox checked={query.caseSensitive} onChange={(event) => patchQuery({ caseSensitive: event.target.checked })} style={{ minHeight: 32, alignItems: 'center' }}>区分大小写</Checkbox>
                        <Checkbox checked={query.wholeWord} onChange={(event) => patchQuery({ wholeWord: event.target.checked })} style={{ minHeight: 32, alignItems: 'center' }}>全字匹配</Checkbox>
                        <Checkbox checked={query.regexp} onChange={(event) => patchQuery({ regexp: event.target.checked })} style={{ minHeight: 32, alignItems: 'center' }}>正则表达式</Checkbox>
                    </Flex>
                    <Typography.Text type="secondary">Enter / F3 下一项，Shift+Enter / Shift+F3 上一项</Typography.Text>
                </>}
                {(invalidQuery || message) && <Typography.Text role="status" aria-live="polite" type={invalidQuery || mode === 'goto' ? 'danger' : 'secondary'}>{invalidQuery ? '正则表达式无效，请检查语法' : message}</Typography.Text>}
            </Flex>
        </section>
    </ConfigProvider>;
}
