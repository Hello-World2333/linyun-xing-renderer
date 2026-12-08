import { useEffect, useMemo, useRef, useImperativeHandle, type Ref } from 'react';
import { flushSync } from 'react-dom';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightSpecialChars, drawSelection } from '@codemirror/view';
import { bracketMatching, indentOnInput, StreamLanguage, syntaxHighlighting, HighlightStyle } from '@codemirror/language';
import { defaultKeymap, history, historyKeymap, indentWithTab, toggleTabFocusMode } from '@codemirror/commands';
import { acceptCompletion, autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap, startCompletion } from '@codemirror/autocomplete';
import { search, selectNextOccurrence } from '@codemirror/search';
import { EditorTools, type EditorToolsHandle } from './EditorTools';
import { setDiagnostics } from '@codemirror/lint';
import { tags } from '@lezer/highlight';
import { dictionary, WORDS } from '../data';
import { BIN_OPS, UN_OPS, MODIFIER_FLAGS } from '../xing/geometry';
import type { DslError } from '../xing/dsl';
import { getNoteCompletions } from '../xing/notedGlyphs';

const functions = new Set<string>([...BIN_OPS, ...UN_OPS, 'exp', 'line']);
const modifiers = new Set(Object.keys(MODIFIER_FLAGS));
const wordOptions = [
    ...[...functions].map((label) => ({ label, type: 'function', apply: `${label}()`, info: '结构函数' })),
    ...[...modifiers].map((label) => ({ label, type: 'keyword' })),
    ...WORDS.map((entry) => ({ label: entry.word, displayLabel: `${entry.word} · ${entry.zh}`, type: 'variable', info: entry.gloss })),
];
const language = StreamLanguage.define({
    token(stream) {
        if (stream.eatSpace()) return null;
        if (stream.match(/[()]/)) return 'bracket';
        if (stream.match('|')) return 'separator';
        if (stream.match(/[+-]\d+(?:\.\d+)?/)) return 'number';
        const word = stream.match(/[A-Za-z0-9_.]+/);
        if (word) {
            const name = typeof word === 'object' ? word[0] : stream.current();
            if (functions.has(name) && stream.peek() === '(') return 'keyword';
            if (modifiers.has(name)) return 'modifier';
            return dictionary.get(name) ? 'variableName' : 'invalid';
        }
        stream.next();
        return 'invalid';
    },
    languageData: { closeBrackets: { brackets: ['('] } },
});
const colors = HighlightStyle.define([
    { tag: tags.keyword, color: '#d9a7ff' },
    { tag: tags.variableName, color: '#ffe6b3' },
    { tag: tags.modifier, color: '#83d8cf' },
    { tag: tags.number, color: '#91caff' },
    { tag: tags.bracket, color: '#e4e4ed' },
    { tag: tags.separator, color: '#a2a2b3' },
    { tag: tags.invalid, color: '#ff9393' },
]);

export interface DslEditorHandle {
    focusAt: (pos: number, end?: number) => void;
    focus: () => void;
    search: () => void;
    gotoLine: () => void;
    complete: () => void;
    toggleTabFocus: () => void;
    format: () => void;
    insertText: (text: string) => void;
}
interface Props {
    value: string;
    onChange: (value: string, cursor: number) => void;
    onFormat: () => void;
    onCursorChange?: (cursor: number, text: string) => void;
    error: DslError | null;
    notes: Record<string, string>;
    ref?: Ref<DslEditorHandle>;
}

/** CodeMirror keeps its own editing history; external paper edits arrive as transactions. */
export function DslEditor({ value, onChange, onFormat, onCursorChange, error, notes, ref }: Props) {
    const host = useRef<HTMLDivElement>(null);
    const view = useRef<EditorView | null>(null);
    const tools = useRef<EditorToolsHandle>(null);
    const callbacks = useRef({ onChange, onFormat, onCursorChange });
    callbacks.current = { onChange, onFormat, onCursorChange };
    const noteOptions = useMemo(() => [
        ...wordOptions,
        ...getNoteCompletions(notes).map(({ label, dsl, note }) => ({
            label, displayLabel: `${label} · 备注`, type: 'text', apply: dsl,
            detail: dsl, info: note,
        })),
    ], [notes]);
    const completionOptions = useRef(noteOptions);
    completionOptions.current = noteOptions;
    const external = useRef(false);
    const hasDiagnostics = useRef(false);
    const publishedValue = useRef(value);
    const publishDraft = useRef<() => void>(() => {});
    const cancelDraft = useRef<() => void>(() => {});
    useImperativeHandle(ref, () => ({
        focus() { view.current?.focus(); },
        toggleTabFocus() { if (view.current) { view.current.focus(); toggleTabFocusMode(view.current); } },
        search() { tools.current?.search(); },
        gotoLine() { tools.current?.gotoLine(); },
        complete() { if (view.current) { view.current.focus(); startCompletion(view.current); } },
        focusAt(pos, end = pos) {
            const editor = view.current;
            if (!editor) return;
            const at = Math.max(0, Math.min(pos, editor.state.doc.length));
            editor.dispatch({ selection: { anchor: at, head: Math.max(at, Math.min(end, editor.state.doc.length)) }, effects: EditorView.scrollIntoView(at) });
            editor.focus();
        },
        insertText(text) {
            const editor = view.current;
            if (!editor) return;
            const { from, to } = editor.state.selection.main;
            const before = editor.state.doc.sliceString(Math.max(0, from - 1), from);
            const after = editor.state.doc.sliceString(to, to + 1);
            const insert = `${before && /[\w.)]/.test(before) ? ' ' : ''}${text}${after && /[\w.(]/.test(after) ? ' ' : ''}`;
            editor.dispatch(editor.state.replaceSelection(insert), { scrollIntoView: true, userEvent: 'input' });
            editor.focus();
        },
        format() { flushSync(() => publishDraft.current()); callbacks.current.onFormat(); },
    }), []);
    useEffect(() => {
        if (!host.current) return;
        // Keep React parsing, matching and preview work outside the input transaction.
        // The editor owns the live document; publish the latest draft after a short pause.
        let publishTimer: ReturnType<typeof setTimeout> | undefined;
        let pending = false;
        const publish = () => {
            clearTimeout(publishTimer);
            if (!pending) return;
            pending = false;
            const text = editor.state.doc.toString();
            const cursor = editor.state.selection.main.head;
            publishedValue.current = text;
            callbacks.current.onChange(text, cursor);
            callbacks.current.onCursorChange?.(cursor, text);
        };
        publishDraft.current = publish;
        cancelDraft.current = () => { clearTimeout(publishTimer); pending = false; };
        const nativeSelection = window.matchMedia('(pointer: coarse)').matches;
        const editor = new EditorView({
            parent: host.current,
            state: EditorState.create({ doc: value, extensions: [
                lineNumbers(), highlightActiveLine(), highlightSpecialChars(),
                nativeSelection ? [] : drawSelection(),
                EditorView.domEventHandlers({
                    blur: () => { publish(); },
                    compositionstart: () => { clearTimeout(publishTimer); },
                    compositionend: () => { publishTimer = setTimeout(publish, 120); },
                }),
                history(), indentOnInput(), bracketMatching(), closeBrackets(),
                search({ top: true, literal: true, createPanel: () => {
                    // Keep CM's search state/highlighter active. React owns the visible tools.
                    const dom = document.createElement('div');
                    dom.hidden = true;
                    return { dom, top: true };
                } }),
                EditorState.phrases.of({
                    'Find': '查找', 'Replace': '替换', 'next': '下一个', 'previous': '上一个',
                    'all': '全选匹配', 'match case': '区分大小写', 'by word': '全字匹配',
                    'regexp': '正则表达式', 'replace': '替换', 'replace all': '全部替换',
                    'close': '关闭', 'Go to line': '跳转到行', 'go': '跳转',
                }),
                language, syntaxHighlighting(colors), EditorView.lineWrapping,
                autocompletion({ interactionDelay: 0, override: [(context) => {
                    const match = context.matchBefore(/[A-Za-z0-9_.]*/);
                    if (!match || (!context.explicit && match.from === match.to)) return null;
                    const options = completionOptions.current;
                    return { from: match.from, options,
                        validFor: (text) => options === completionOptions.current && /^[A-Za-z0-9_.]*$/.test(text),
                    };
                }] }),
                keymap.of([
                    { key: 'Ctrl-Enter', run: (editor) => {
                        editor.dispatch(editor.state.replaceSelection('line()\n'), { scrollIntoView: true, userEvent: 'input' });
                        return true;
                    } },
                    { key: 'Shift-Alt-f', run: () => {
                        // Leave the current CM transaction before React applies formatted text.
                        queueMicrotask(() => { flushSync(publish); callbacks.current.onFormat(); });
                        return true;
                    } },
                    // Fall through to indentation only when no completion can be accepted.
                    { key: 'Tab', run: acceptCompletion },
                    { key: 'Mod-f', run: () => tools.current?.search() ?? false },
                    { key: 'Mod-h', run: () => tools.current?.search(true) ?? false },
                    { key: 'Mod-g', run: () => tools.current?.gotoLine() ?? false },
                    { key: 'Mod-Alt-g', run: () => tools.current?.gotoLine() ?? false },
                    { key: 'F3', run: () => tools.current?.find() ?? false, shift: () => tools.current?.find(true) ?? false },
                    { key: 'Escape', run: () => tools.current?.close() ?? false },
                    { key: 'Mod-d', run: selectNextOccurrence },
                    ...completionKeymap, ...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab,
                ]),
                EditorView.updateListener.of((update) => {
                    if (update.docChanged && !external.current) {
                        pending = true;
                        clearTimeout(publishTimer);
                        if (!update.view.composing) publishTimer = setTimeout(publish, 120);
                    } else if ((update.docChanged || update.selectionSet) && !pending) {
                        callbacks.current.onCursorChange?.(update.state.selection.main.head, update.state.doc.toString());
                    }
                }),
                EditorView.contentAttributes.of({ 'aria-label': '兴语 XCL 编辑器', spellcheck: 'false' }),
                EditorView.theme({
                    '&': { backgroundColor: '#141419', color: '#e4e4ed', border: '1px solid #3b3b49', borderRadius: '6px', fontSize: '13px' },
                    '&.cm-focused': { outline: '1px solid #d9b36c' },
                    '.cm-scroller': { maxHeight: '260px', overflow: 'auto', fontFamily: 'ui-monospace, monospace' },
                    '.cm-content': { minHeight: '76px', caretColor: '#ffe6b3', padding: '8px 0' },
                    '.cm-gutters': { backgroundColor: '#101014', color: '#777786', border: 'none' },
                    '.cm-activeLine': { backgroundColor: '#ffffff05' },
                    '.cm-matchingBracket': { backgroundColor: '#d9b36c40', outline: '1px solid #d9b36c' },
                    '.cm-tooltip': { backgroundColor: '#23232c', color: '#e4e4ed', border: '1px solid #464654' },
                    '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': { backgroundColor: '#56507080' },
                }, { dark: true }),
            ] }),
        });
        view.current = editor;
        callbacks.current.onCursorChange?.(editor.state.selection.main.head, editor.state.doc.toString());
        const flushPage = () => { flushSync(publish); };
        const flushVisibility = () => { if (document.visibilityState === 'hidden') flushPage(); };
        // Capture runs before the storage hooks flush their pending snapshots.
        window.addEventListener('pagehide', flushPage, true);
        document.addEventListener('visibilitychange', flushVisibility, true);
        return () => {
            publish();
            window.removeEventListener('pagehide', flushPage, true);
            document.removeEventListener('visibilitychange', flushVisibility, true);
            editor.destroy(); view.current = null;
        };
    }, []);
    useEffect(() => {
        const editor = view.current;
        if (!editor) return;
        // An acknowledgement of an earlier draft must not replace newer local input.
        if (value === publishedValue.current) return;
        publishedValue.current = value;
        cancelDraft.current();
        if (editor.state.doc.toString() === value) return;
        external.current = true;
        const old = editor.state.doc.toString();
        let start = 0;
        while (start < old.length && start < value.length && old[start] === value[start]) start++;
        let end = old.length;
        let newEnd = value.length;
        while (end > start && newEnd > start && old[end - 1] === value[newEnd - 1]) { end--; newEnd--; }
        editor.dispatch({ changes: { from: start, to: end, insert: value.slice(start, newEnd) } });
        external.current = false;
    }, [value]);
    useEffect(() => {
        const editor = view.current;
        if (!editor) return;
        if (!error && !hasDiagnostics.current) return;
        hasDiagnostics.current = !!error;
        const length = editor.state.doc.length;
        editor.dispatch(setDiagnostics(editor.state, (error?.errors ?? []).map((item) => ({
            from: Math.max(0, Math.min(item.pos, length)),
            to: Math.max(0, Math.min(item.end, length)),
            severity: 'error', message: item.message,
        }))));
    }, [error, value]);
    return <div className="dsl-editor" onKeyDown={(event) => {
        // Keep CodeMirror's undo and input keys out of the paper's global shortcuts.
        if ((event.ctrlKey || event.metaKey) && ['z', 'y'].includes(event.key.toLowerCase())) event.stopPropagation();
    }}>
        <EditorTools ref={tools} editor={view} />
        <div className="dsl-input" ref={host} />
    </div>;
}
