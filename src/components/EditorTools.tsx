import { useImperativeHandle, useRef, useState, type Ref, type RefObject } from 'react';
import { Button, Checkbox, ConfigProvider, Flex, Input, Typography, theme, type InputRef } from 'antd';
import type { EditorView } from '@codemirror/view';
import { EditorView as CMView } from '@codemirror/view';
import { closeSearchPanel, findNext, findPrevious, getSearchQuery, openSearchPanel, replaceAll, replaceNext, SearchQuery, setSearchQuery } from '@codemirror/search';
import { useT } from '../i18n';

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
    const t = useT();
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
        setMessage(found ? '' : t('editor.findNoMatch'));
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
        if (!match) { setMessage(t('editor.gotoInvalid')); return; }
        const lineNumber = Number(match[1]);
        if (!Number.isSafeInteger(lineNumber) || lineNumber > view.state.doc.lines) { setMessage(t('editor.gotoLineOutOfRange', { max: view.state.doc.lines })); return; }
        const line = view.state.doc.line(lineNumber);
        const column = Number(match[2] ?? 1);
        if (!Number.isSafeInteger(column) || column > line.length + 1) { setMessage(t('editor.gotoColumnOutOfRange', { line: lineNumber, max: line.length + 1 })); return; }
        const at = line.from + column - 1;
        view.dispatch({ selection: { anchor: at }, effects: CMView.scrollIntoView(at, { y: 'center' }), userEvent: 'select' });
        close();
    };
    const replace = (all: boolean) => {
        const view = editor.current;
        if (!view || !query.valid || view.state.readOnly) return;
        const changed = (all ? replaceAll : replaceNext)(view);
        setMessage(changed ? (all ? t('editor.replacedAll') : '') : t('editor.replaceNoMatch'));
    };
    return <ConfigProvider componentSize="middle" theme={{ token: { fontSize: 14, controlHeight: 32 } }}>
        <section className={`editor-tools editor-tools-${mode}`} aria-label={mode === 'goto' ? t('editor.gotoAria') : t('editor.findReplace')} style={{ padding: 12, fontSize: 14, color: token.colorText, background: token.colorBgContainer, border: `1px solid ${token.colorBorder}`, borderRadius: token.borderRadius, marginBottom: 8 }} onKeyDown={(event) => {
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
                    <Typography.Text strong>{mode === 'goto' ? t('editor.gotoTitle') : mode === 'replace' ? t('editor.findReplace') : t('editor.find')}</Typography.Text>
                    <Button onClick={close} style={{ minHeight: 32 }} aria-label={t('editor.closePanelAria')}>{t('common.close')} Esc</Button>
                </Flex>
                {mode === 'goto' ? <>
                    <Flex gap={8} wrap>
                        <Input ref={gotoInput} aria-label={t('editor.gotoInput')} placeholder={t('editor.gotoPlaceholder')} value={position} status={message ? 'error' : undefined} onChange={(event) => { setPosition(event.target.value); setMessage(''); }} style={{ flex: '1 1 200px', minHeight: 32 }} />
                        <Button type="primary" onClick={go} style={{ minHeight: 32 }}>{t('editor.go')}</Button>
                    </Flex>
                    <Typography.Text type="secondary">{t('editor.gotoHint')}</Typography.Text>
                </> : <>
                    <Flex gap={8} wrap>
                        <Input ref={searchInput} aria-label={t('editor.findContent')} placeholder={t('editor.findContent')} value={query.search} status={invalidQuery ? 'error' : undefined} onChange={(event) => patchQuery({ search: event.target.value })} style={{ flex: '1 1 200px', minHeight: 32 }} />
                        <Button disabled={!query.valid} onClick={() => find(true)} style={{ minHeight: 32 }}>{t('editor.previousMatch')}</Button>
                        <Button disabled={!query.valid} onClick={() => find()} style={{ minHeight: 32 }}>{t('editor.nextMatch')}</Button>
                        <Button onClick={() => { changeMode(mode === 'replace' ? 'search' : 'replace'); }} style={{ minHeight: 32 }}>{mode === 'replace' ? t('editor.hideReplace') : t('editor.showReplace')}</Button>
                    </Flex>
                    {mode === 'replace' && <Flex gap={8} wrap>
                        <Input aria-label={t('editor.replaceWith')} placeholder={t('editor.replacePlaceholder')} value={query.replace} onChange={(event) => patchQuery({ replace: event.target.value })} style={{ flex: '1 1 200px', minHeight: 32 }} />
                        <Button disabled={!query.valid || editor.current?.state.readOnly} onClick={() => replace(false)} style={{ minHeight: 32 }}>{t('common.replace')}</Button>
                        <Button disabled={!query.valid || editor.current?.state.readOnly} onClick={() => replace(true)} style={{ minHeight: 32 }}>{t('editor.replaceAll')}</Button>
                    </Flex>}
                    <Flex gap={16} wrap align="center">
                        <Checkbox checked={query.caseSensitive} onChange={(event) => patchQuery({ caseSensitive: event.target.checked })} style={{ minHeight: 32, alignItems: 'center' }}>{t('editor.matchCase')}</Checkbox>
                        <Checkbox checked={query.wholeWord} onChange={(event) => patchQuery({ wholeWord: event.target.checked })} style={{ minHeight: 32, alignItems: 'center' }}>{t('editor.wholeWord')}</Checkbox>
                        <Checkbox checked={query.regexp} onChange={(event) => patchQuery({ regexp: event.target.checked })} style={{ minHeight: 32, alignItems: 'center' }}>{t('editor.regexp')}</Checkbox>
                    </Flex>
                    <Typography.Text type="secondary">{t('editor.findHint')}</Typography.Text>
                </>}
                {(invalidQuery || message) && <Typography.Text role="status" aria-live="polite" type={invalidQuery || mode === 'goto' ? 'danger' : 'secondary'}>{invalidQuery ? t('editor.invalidRegexp') : message}</Typography.Text>}
            </Flex>
        </section>
    </ConfigProvider>;
}
