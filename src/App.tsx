import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Alert,
    App as AntApp,
    Button,
    ConfigProvider,
    Input,
    InputNumber,
    Dropdown,
    Drawer,
    Tabs,
    Modal,
    Popconfirm,
    Segmented,
    Select,
    Space,
    Tag,
    Tooltip,
    Typography,
    theme,
} from 'antd';
import {
    AppstoreOutlined,
    ArrowLeftOutlined,
    ArrowRightOutlined,
    BookOutlined,
    CalculatorOutlined,
    CheckCircleOutlined,
    CodeOutlined,
    FileImageOutlined,
    FolderOpenOutlined,
    FormOutlined,
    MoreOutlined,
    ScissorOutlined,
    ShareAltOutlined,
    ClearOutlined,
    CopyOutlined,
    DeleteOutlined,
    EditOutlined,
    DownloadOutlined,
    QuestionCircleOutlined,
    RedoOutlined,
    ReloadOutlined,
    UndoOutlined,
} from '@ant-design/icons';
import enUS from 'antd/locale/en_US';
import zhCN from 'antd/locale/zh_CN';
import { useI18n } from './i18n';
import { localizedMessage, XingError } from './i18n/errors';
import { LocaleMenu } from './components/LocaleMenu';
import { copyPng, svgToPng } from './xing/imageExport';
import './workspace.css';
import { dictionary, WORDS } from './data';
import {
    DslError,
    evalNode,
    isSingleGlyph,
    nodeFromWord,
    nodeKey,
    nodeToDsl,
    parseDsl,
    type Node,
} from './xing/dsl';
import {
    evalEditor,
    editorNodeToDsl,
    fromNode,
    toNode,
    updateAt,
    type EditorNode,
} from './xing/editor';
import { normalize, MODIFIER_FLAGS, type BinOp, type Modifier, type Shape } from './xing/geometry';
import { makeSignature, type Signature } from './xing/signature';
import { matchDictionary } from './xing/matching';
import { sentenceToSvg, shapeToSvg } from './xing/render';
import { layoutSentenceCell } from './xing/layout';
import { Palette } from './components/Palette';
import { useStableCallback } from './components/useStableCallback';
import { useDeferredSave } from './components/useDeferredSave';
import {
    FunctionMenu,
    GridEditor,
    RenderView,
    readPayload,
    type DropPayload,
    type NodeRef,
} from './components/GridEditor';
import { ClipboardEditor } from './components/ClipboardEditor';
import { Changelog } from './components/Changelog';
import { moveClipboardNode, moveClipboardNodes, placeClipboardNodes } from './components/clipboard';
import { DictionaryPanel, HelpModal, WordDrawer, type MatchResult } from './components/Dictionary';
import { HandwritingSearch } from './components/HandwritingSearch';
import { MODIFIER_LABEL_KEYS } from './components/labels';

import { encodeSpoilerDsl, decodeSpoilerDsl } from './xing/share';
import { canonicalWordName } from './xing/wordNames';
import { getNotedGlyphs } from './xing/notedGlyphs';
import { RenderSettingsPanel } from './components/RenderSettings';
import { loadRenderSettings, saveRenderSettings } from './xing/renderSettings';
import { UnitConverter } from './components/UnitConverter';
import { DslEditor, type DslEditorHandle } from './components/DslEditor';
import { SourceCommands } from './components/SourceCommands';
import { SourcePreview } from './components/SourcePreview';
import { dslCellAt, dslCellSpans } from './xing/dslPositions';
import { MessageLibrary } from './components/MessageLibrary';
import { DictionaryArticleGenerator } from './components/DictionaryArticleGenerator';
import { DictionaryArticlesContext } from './components/DictionaryArticleData';
import { DictionaryArticleNavigationContext } from './components/OpenDictionaryArticleButton';
import { inspectDictionaryArticle, createDictionaryArticleIndexer, type DictionaryArticle } from './xing/dictionaryArticles';
import { ACTIVE_MESSAGE_KEY, readMessages, writeMessages, updateMessageDraft, type XingMessage } from './xing/messages';
import { moveCellBatch, takeCellBatch, resolveCellBatch, type CellAddress, type CellBatch } from './components/multiselect';

const { Text } = Typography;

const DEFAULT_DSL = '|';
const APP_THEME = {
    algorithm: theme.darkAlgorithm,
    token: {
        colorPrimary: '#d9b36c', colorBgBase: '#0f0f12', borderRadius: 8,
        fontFamily: '-apple-system, "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif',
    },
};
const BUTTON_CONFIG = { autoInsertSpace: false };

/** 本地自动保存的键；改了数据结构就换版本号。 */
const STORAGE_KEY = 'linyun-xing-renderer.grid.v1';
const CLIP_KEY = 'linyun-xing-renderer.clip.v1';
const NOTES_KEY = 'linyun-xing-renderer.notes.v1';
/** 剪切板最多放这么多条。 */
const CLIP_LIMIT = 24;

const isEditorNode = (value: unknown): value is EditorNode => {
    if (value === null || typeof value !== 'object') return false;
    const kind = (value as { kind?: unknown }).kind;
    return kind === 'word' || kind === 'empty' || kind === 'bin' || kind === 'un' || kind === 'exp';
};

function loadStoredRows(): EditorNode[][] | null {
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw === null) return null;
        const parsed: unknown = JSON.parse(raw, (key, value: unknown) =>
            key === 'word' && typeof value === 'string' ? canonicalWordName(value) : value,
        );
        if (!Array.isArray(parsed) || parsed.length === 0) return null;
        const rows: EditorNode[][] = [];
        for (const row of parsed) {
            if (!Array.isArray(row) || row.length === 0) return null;
            if (!row.every(isEditorNode)) return null;
            rows.push(row as EditorNode[]);
        }
        return rows;
    } catch {
        return null;
    }
}

function loadClip(): EditorNode[] {
    try {
        const raw = window.localStorage.getItem(CLIP_KEY);
        if (raw === null) return [];
        const parsed: unknown = JSON.parse(raw, (key, value: unknown) =>
            key === 'word' && typeof value === 'string' ? canonicalWordName(value) : value,
        );
        if (!Array.isArray(parsed) || !parsed.every(isEditorNode)) return [];
        return parsed as EditorNode[];
    } catch {
        return [];
    }
}

function loadNotes(): Record<string, string> {
    try {
        const raw = window.localStorage.getItem(NOTES_KEY);
        if (raw === null) return {};
        const parsed: unknown = JSON.parse(raw);
        if (parsed === null || typeof parsed !== 'object') return {};
        const notes: Record<string, string> = {};
        for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
            if (typeof value === 'string' && value !== '') notes[dictionary.get(key)?.word ?? key] = value;
        }
        return notes;
    } catch {
        return {};
    }
}

function saveNotes(notes: Record<string, string>): void {
    try {
        window.localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
    } catch {
        /* 忽略 */
    }
}

function saveClip(clip: EditorNode[]): void {
    try {
        window.localStorage.setItem(CLIP_KEY, JSON.stringify(clip));
    } catch {
        /* 忽略配额问题 */
    }
}

/** 撤销/重做的一步：纸面 + 剪切板。 */
interface Snapshot {
    rows: EditorNode[][];
    clip: EditorNode[];
}

const isEmptyPayload = (payload: DropPayload): boolean =>
    payload.word === undefined && payload.dsl === undefined &&
    payload.fn === undefined &&
    payload.cell === undefined &&
    payload.node === undefined && payload.batch === undefined;

function cloneNode(node: EditorNode): EditorNode {
    return JSON.parse(JSON.stringify(node)) as EditorNode;
}

function saveRows(rows: EditorNode[][]): void {
    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(rows));
    } catch {
        /* 隐私模式 / 配额满：忽略即可 */
    }
}

const THEMES = {
    ink: { bg: '#0d0d10', fg: '#FFE6B3' },
    paper: { bg: '#f6f0e2', fg: '#1b1b1b' },
} as const;

type ThemeName = keyof typeof THEMES;
type Selection = { row: number; col: number; path: number[] };

function rowsFromDsl(text: string, previous?: EditorNode[][]): EditorNode[][] {
    const nodes = parseDsl(text, dictionary);
    const rows: EditorNode[][] = [[]];
    for (const node of nodes) {
        if (node.kind === 'line') rows.push([]);
        else rows[rows.length - 1].push(node.kind === 'blank' ? { kind: 'empty' } : fromNode(node));
    }
    if (!previous) return rows;
    return rows.map((row, r) => {
        const before = previous[r];
        if (!before) return row;
        const shared = row.map((cell, c) => before[c] && editorNodeToDsl(before[c]) === editorNodeToDsl(cell) ? before[c] : cell);
        return shared.length === before.length && shared.every((cell, c) => cell === before[c]) ? before : shared;
    });
}

function payloadExpression(payload: DropPayload): EditorNode | null {
    if (!payload.dsl) return null;
    try {
        const nodes = parseDsl(payload.dsl, dictionary);
        if (!isSingleGlyph(nodes)) return null;
        return fromNode(nodes[0]);
    } catch { return null; }
}

function rowsToDsl(rows: EditorNode[][]): string {
    return rows.map((row) => row.map(editorNodeToDsl).join(' ')).join(' line()\n');
}

function nodeAtPath(root: EditorNode, path: number[]): EditorNode | null {
    let node: EditorNode | null = root;
    for (const index of path) {
        if (node === null) return null;
        if (node.kind === 'bin') node = index === 0 ? node.a : node.b;
        else if (node.kind === 'un' || node.kind === 'exp') node = node.a;
        else return null;
    }
    return node;
}

function initialRows(): EditorNode[][] {
    try {
        return rowsFromDsl(DEFAULT_DSL);
    } catch {
        return [[{ kind: 'empty' }]];
    }
}

export default function App() {
    const { locale, t } = useI18n();
    const [selectedCells, setSelectedCells] = useState<CellAddress[]>([]);
    const [selectedClipCells, setSelectedClipCells] = useState<CellAddress[]>([]);
    const [rows, setRows] = useState<EditorNode[][]>(() => {
        try {
            const id = window.localStorage.getItem(ACTIVE_MESSAGE_KEY);
            return readMessages(window.localStorage).find(item => item.id === id)?.draftRows ?? loadStoredRows() ?? initialRows();
        } catch { return loadStoredRows() ?? initialRows(); }
    });
    const [selection, setSelection] = useState<Selection | null>({ row: 0, col: 0, path: [] });
    const [mobilePanel, setMobilePanel] = useState<'editor' | 'palette' | 'dictionary'>('editor');
    const [view, setView] = useState<'edit' | 'render' | 'source'>('edit');
    const [dsl, setDsl] = useState(() => {
        try {
            const id = window.localStorage.getItem(ACTIVE_MESSAGE_KEY);
            return readMessages(window.localStorage).find(item => item.id === id)?.dsl ?? rowsToDsl(loadStoredRows() ?? initialRows());
        } catch { return rowsToDsl(loadStoredRows() ?? initialRows()); }
    });
    const [saved, setSaved] = useState(false);
    const [clip, setClip] = useState<EditorNode[]>(() => loadClip());
    const [notes, setNotes] = useState<Record<string, string>>(() => loadNotes());
    const [hwOpen, setHwOpen] = useState(false);
    const [unitsOpen, setUnitsOpen] = useState(false);
    const [libraryOpen, setLibraryOpen] = useState(false);
    const [articleGeneratorOpen, setArticleGeneratorOpen] = useState(false);
    const [messageError, setMessageError] = useState<string | null>(null);
    const [messageLibrary] = useState(() => {
        try { return { items: readMessages(window.localStorage), error: null }; }
        catch (error) { return { items: [] as XingMessage[], error: localizedMessage(error, t) }; }
    });
    const [messages, setMessages] = useState(messageLibrary.items);
    const [activeMessageId, setActiveMessageId] = useState<string>(() => {
        try { return window.localStorage.getItem(ACTIVE_MESSAGE_KEY) ?? crypto.randomUUID(); }
        catch { return crypto.randomUUID(); }
    });
    const [shareOpen, setShareOpen] = useState(false);
    const [shareText, setShareText] = useState('');
    const [shareError, setShareError] = useState<string | null>(null);
    const [copyStatus, setCopyStatus] = useState<string | null>(null);
    const historyRef = useRef<{ past: Snapshot[]; future: Snapshot[] }>({
        past: [],
        future: [],
    });
    const [canUndo, setCanUndo] = useState(false);
    const [canRedo, setCanRedo] = useState(false);
    const dslEditorRef = useRef<DslEditorHandle>(null);
    const [sourceCursor, setSourceCursor] = useState(0);
    const sourceSpans = useMemo(() => dslCellSpans(dsl), [dsl]);
    const [sourceSidebarOpen, setSourceSidebarOpen] = useState(false);
    const [sourceSidebarTab, setSourceSidebarTab] = useState('palette');
    const [sourceCommandMode, setSourceCommandMode] = useState<'commands' | 'words' | null>(null);
    const [dslError, setDslError] = useState<DslError | null>(() => {
        try { parseDsl(dsl, dictionary); return null; }
        catch (error) { return DslError.wrap(error); }
    });
    const [themeName, setThemeName] = useState<ThemeName>('ink');
    const [renderSettings, setRenderSettings] = useState(() => loadRenderSettings({ stroke: THEMES.ink.fg, background: THEMES.ink.bg }));
    const [renderSaveError, setRenderSaveError] = useState(false);
    useEffect(() => { setRenderSaveError(!saveRenderSettings(renderSettings)); }, [renderSettings]);
    const [recent, setRecent] = useState<string[]>([]);
    const [drawerWord, setDrawerWord] = useState<string | null>(null);
    const [helpOpen, setHelpOpen] = useState(false);
    const [changelogOpen, setChangelogOpen] = useState(false);
    const [index, setIndex] = useState<Map<string, Signature> | null>(null);
    const [progress, setProgress] = useState(0);

    /* ---------- 自动保存到浏览器 ---------- */
    useDeferredSave(useCallback(() => { saveRows(rows); }, [rows]));

    useEffect(() => {
        saveClip(clip);
    }, [clip]);

    useEffect(() => {
        saveNotes(notes);
    }, [notes]);

    /* ---------- 字形索引 ---------- */
    useEffect(() => {
        let cancelled = false;
        setIndex(null);
        setProgress(0);
        const map = new Map<string, Signature>();
        let cursor = 0;

        const step = () => {
            if (cancelled) return;
            const started = performance.now();
            for (; cursor < WORDS.length; cursor += 1) {
                const entry = WORDS[cursor];
                try {
                    map.set(entry.word, makeSignature(dictionary.shape(entry.word)));
                } catch {
                    /* 跳过异常词 */
                }
                // Bound startup work by elapsed time, including on slower devices.
                if (performance.now() - started >= 4) { cursor += 1; break; }
            }
            if (cancelled) return;
            setProgress(cursor / WORDS.length);
            if (cursor < WORDS.length) setTimeout(step, 0);
            else setIndex(map);
        };

        step();
        return () => {
            cancelled = true;
        };
    }, []);

    /* ---------- 选中格子的字形与匹配 ---------- */
    const selectedCell =
        selection !== null ? (rows[selection.row]?.[selection.col] ?? null) : null;
    const selectedNode = useMemo<Node | null>(
        () => (selectedCell === null || selectedCell.kind === 'line' ? null : toNode(selectedCell)),
        [selectedCell],
    );

    const selectedShape = useMemo<Shape | null>(() => {
        if (selectedCell === null || selectedCell.kind === 'line') return null;
        if (selectedNode !== null) {
            try {
                return evalNode(selectedNode, dictionary);
            } catch {
                return null;
            }
        }
        return evalEditor(selectedCell, dictionary);
    }, [selectedCell, selectedNode]);

    const notedGlyphs = useMemo(() => getNotedGlyphs(notes), [notes]);
    const articleInspection = useMemo(() => inspectDictionaryArticle(dsl, dictionary), [dsl]);
    const indexArticles = useMemo(() => createDictionaryArticleIndexer(dictionary), []);
    const dictionaryArticles = useMemo(() => indexArticles(
        [...messages.filter(item => item.id !== activeMessageId), { dsl, updatedAt: new Date().toISOString() }],
    ), [messages, activeMessageId, dsl, indexArticles]);

    const match = useMemo<MatchResult | null>(() => {
        if (index === null || selectedShape === null || selectedNode === null) return null;

        let signature: Signature;
        try {
            signature = makeSignature(selectedShape);
        } catch {
            return null;
        }

        const matches = matchDictionary(selectedNode, signature, dictionary, index);
        const key = nodeKey(selectedNode, dictionary);
        const noted = notedGlyphs.filter(item => nodeKey(item.node, dictionary) === key);
        return { ...matches, noted };
    }, [index, selectedShape, selectedNode, notedGlyphs]);

    /* ---------- 本地备注 ---------- */

    /** 选中格对应的备注键：能对上字典词就用词名，否则用它的 DSL 写法。 */
    const selectedNoteKey = useMemo(() => {
        if (selectedNode === null) return null;
        if (match?.noted?.[0]) return match.noted[0].key;
        const exact = match?.exact[0];
        if (exact !== undefined) return exact.word;
        if (selectedNode.kind === 'word') return selectedNode.word;
        return nodeToDsl(selectedNode);
    }, [selectedNode, match]);

    const saveNote = useCallback((key: string, text: string) => {
        setNotes((current) => {
            const next = { ...current };
            if (text === '') delete next[key];
            else next[key] = text;
            return next;
        });
    }, []);

    const exportNotes = useCallback(() => {
        const payload = { version: 1, exportedAt: new Date().toISOString(), notes };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'xing-notes.json';
        link.click();
        URL.revokeObjectURL(url);
    }, [notes]);

    const importNotes = useCallback((file: File) => {
        void file.text().then((text) => {
            try {
                const data = JSON.parse(text) as { notes?: Record<string, unknown> };
                const incoming = data.notes ?? (data as Record<string, unknown>);
                const merged: Record<string, string> = {};
                for (const [key, value] of Object.entries(incoming)) {
                    if (typeof value === 'string' && value !== '') merged[dictionary.get(key)?.word ?? key] = value;
                }
                if (Object.keys(merged).length === 0) return;
                setNotes((current) => ({ ...current, ...merged }));
            } catch {
                /* 不是合法 JSON 就忽略 */
            }
        });
    }, []);

    /* ---------- 网格操作 ---------- */
    const syncHistoryFlags = useCallback(() => {
        setCanUndo(historyRef.current.past.length > 0);
        setCanRedo(historyRef.current.future.length > 0);
    }, []);

    const lastPushRef = useRef<{ time: number; kind: 'dsl' | 'other' }>({ time: 0, kind: 'other' });

    /**
     * 把「改动前」的状态压进撤销栈。
     * 连续在 DSL 里打字会合并成一步，按一次 Ctrl+Z 就能退掉一整段输入。
     */
    const pushHistory = useCallback(
        (snapshot: Snapshot, kind: 'dsl' | 'other' = 'other') => {
            const now = Date.now();
            const merge =
                kind === 'dsl' &&
                lastPushRef.current.kind === 'dsl' &&
                now - lastPushRef.current.time < 700;

            if (!merge) {
                const history = historyRef.current;
                history.past.push(snapshot);
                if (history.past.length > 80) history.past.shift();
                history.future = [];
            }
            lastPushRef.current = { time: now, kind };
            syncHistoryFlags();
        },
        [syncHistoryFlags],
    );

    /** 直接切换到某个快照（撤销/重做共用）。 */
    const applySnapshot = useCallback((next: EditorNode[][], nextClip?: EditorNode[]) => {
        setRows(next);
        setSelectedCells([]);
        setSelectedClipCells([]);
        setDslError(null);
        setDsl(rowsToDsl(next));
        if (nextClip !== undefined) setClip(nextClip);
    }, []);

    /** 只改剪切板的操作也记一步历史。 */
    const setClipWithHistory = useCallback(
        (next: EditorNode[]) => {
            pushHistory({ rows, clip });
            setClip(next);
            setSelectedClipCells([]);
        },
        [rows, clip, pushHistory],
    );

    /** 纸面至少保留一个空位，避免删空之后没法继续操作。 */
    const normalizeGrid = (next: EditorNode[][]): EditorNode[][] => {
        const grid = next.length === 0 ? [[{ kind: 'empty' } as EditorNode]] : next;
        const hasCell = grid.some((row) => row.length > 0);
        return hasCell ? grid : [[{ kind: 'empty' } as EditorNode]];
    };

    const commit = useCallback(
        (next: EditorNode[][]) => {
            pushHistory({ rows, clip });
            applySnapshot(normalizeGrid(next));
        },
        [rows, clip, pushHistory, applySnapshot],
    );

    const undo = useCallback(() => {
        const history = historyRef.current;
        if (history.past.length === 0) return;
        history.future.push({ rows, clip });
        const previous = history.past.pop();
        if (previous === undefined) return;
        applySnapshot(previous.rows, previous.clip);
        syncHistoryFlags();
    }, [rows, clip, applySnapshot, syncHistoryFlags]);

    const redo = useCallback(() => {
        const history = historyRef.current;
        if (history.future.length === 0) return;
        history.past.push({ rows, clip });
        const next = history.future.pop();
        if (next === undefined) return;
        applySnapshot(next.rows, next.clip);
        syncHistoryFlags();
    }, [rows, clip, applySnapshot, syncHistoryFlags]);

    // Ctrl/Cmd+Z 撤销，Ctrl/Cmd+Shift+Z 或 Ctrl+Y 重做
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (view === 'source' || changelogOpen) return;
            const target = event.target;
            if (target instanceof Element && target.closest('input, textarea, [contenteditable="true"]')) return;
            const modifier = event.ctrlKey || event.metaKey;
            if (!modifier) return;
            const key = event.key.toLowerCase();
            if (key === 'z') {
                event.preventDefault();
                if (event.shiftKey) redo();
                else undo();
            } else if (key === 'y') {
                event.preventDefault();
                redo();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [undo, redo, view, changelogOpen]);

    const updateCell = useCallback(
        (row: number, col: number, update: (node: EditorNode) => EditorNode) => {
            const next = rows.map((line, r) =>
                r === row ? line.map((cell, c) => (c === col ? update(cell) : cell)) : line,
            );
            commit(next);
        },
        [rows, commit],
    );

    const copyToClipboard = useCallback(
        (node: EditorNode) => {
            const next = [...clip, cloneNode(node)];
            setClipWithHistory(next.length > CLIP_LIMIT ? next.slice(next.length - CLIP_LIMIT) : next);
        },
        [clip, setClipWithHistory],
    );

    /** 从纸面上取下一个节点（源格子被搬空就删掉），返回新网格和删掉的行号。 */
    const takeNode = useCallback(
        (ref: { row: number; col: number; path: number[] }) => {
            const sourceCell = rows[ref.row]?.[ref.col];
            if (sourceCell === undefined) return null;
            const source = nodeAtPath(sourceCell, ref.path);
            if (source === null) return null;

            const cleared = updateAt(sourceCell, ref.path, () => ({ kind: 'empty' }));
            const grid = rows.map((line) => [...line]);
            grid[ref.row][ref.col] = cleared;

            let removedRow: number | null = null;
            if (cleared.kind === 'empty') {
                grid[ref.row].splice(ref.col, 1);
                if (grid[ref.row].length === 0 && grid.length > 1) {
                    grid.splice(ref.row, 1);
                    removedRow = ref.row;
                }
            }
            return { node: source, grid, removedRow };
        },
        [rows],
    );

    const moveNode = useCallback(
        (from: NodeRef, row: number, col: number, path: number[]) => {
            // 从剪切板拖出来的东西：直接复制一份放到目标位置，书写板其他格子不动
            if (from.from === 'clip') {
                const root = clip[from.col];
                if (root === undefined) return;
                // 拖的是剪切板里的某个参数，就只取那个参数
                const node = nodeAtPath(root, from.path);
                if (node === null) return;
                const grid = rows.map((line) => [...line]);
                if (grid[row]?.[col] === undefined) return;
                grid[row][col] = updateAt(grid[row][col], path, () => cloneNode(node));
                commit(grid);
                setSelection({ row, col, path });
                return;
            }

            const srcCell = rows[from.row]?.[from.col];
            const targetCell = rows[row]?.[col];
            if (srcCell === undefined || targetCell === undefined) return;

            const source = nodeAtPath(srcCell, from.path);
            if (source === null) return;

            if (from.row === row && from.col === col) {
                // 不能放进自己的子树里
                if (path.length >= from.path.length && from.path.every((value, i) => path[i] === value)) {
                    return;
                }
                // 同一个格子里拖参数：目标已经填了东西就交换，空着就搬过去
                if (from.path.length === 0) return;
                const targetNode = nodeAtPath(srcCell, path);
                if (targetNode !== null && !(targetNode.kind === 'empty')) {
                    const swapped = updateAt(srcCell, from.path, () => targetNode);
                    const updatedCell = updateAt(swapped, path, () => source);
                    const grid = rows.map((line) => [...line]);
                    grid[row][col] = updatedCell;
                    commit(grid);
                    setSelection({ row, col, path });
                    return;
                }
                const clearedCell = updateAt(srcCell, from.path, () => ({ kind: 'empty' }));
                const updatedCell = updateAt(clearedCell, path, () => source);
                const grid = rows.map((line) => [...line]);
                grid[row][col] = updatedCell;
                commit(grid);
                setSelection({ row, col, path });
                return;
            }

            const cleared = updateAt(srcCell, from.path, () => ({ kind: 'empty' }));
            const grid = rows.map((line) => [...line]);
            grid[from.row][from.col] = cleared;

            // 整个源格子被搬空了就把它删掉，别留下一个空格
            if (cleared.kind === 'empty') {
                grid[from.row].splice(from.col, 1);
                if (grid[from.row].length === 0 && grid.length > 1) grid.splice(from.row, 1);
            }

            // 删除会让行列下标变化，用对象引用把目标格找回来
            let targetRow = -1;
            let targetCol = -1;
            for (let r = 0; r < grid.length && targetRow < 0; r += 1) {
                const c = grid[r].indexOf(targetCell);
                if (c >= 0) {
                    targetRow = r;
                    targetCol = c;
                }
            }
            if (targetRow < 0) return;

            grid[targetRow][targetCol] = updateAt(grid[targetRow][targetCol], path, () => source);
            commit(grid);
            setSelection({ row: targetRow, col: targetCol, path });
        },
        [rows, clip, commit],
    );

    const moveBatch = useCallback((batch: CellBatch, target: { row: number; index?: number }) => {
        const next = moveCellBatch(rows, batch, target, cloneNode, clip);
        if (!next.selection) return;
        commit(next.rows);
        setSelection(next.selection);
        setSelectedCells(next.cells);
    }, [rows, clip, commit]);

    const copyCells = useCallback((cells: CellAddress[]) => {
        const nodes = resolveCellBatch(rows, clip, { cells }).map(cloneNode);
        if (nodes.length) setClipWithHistory([...clip, ...nodes].slice(-CLIP_LIMIT));
    }, [rows, clip, setClipWithHistory]);

    const applyPayloadAt = useCallback(
        (row: number, col: number, path: number[], payload: DropPayload): boolean => {
            if (payload.batch) { moveBatch(payload.batch, { row, index: col }); return true; }
            if (payload.cell) { moveBatch({ cells: [payload.cell], from: payload.cell.from, copy: payload.cell.copy }, { row, index: col }); return true; }
            if (payload.dsl) {
                const node = payloadExpression(payload);
                if (!node) return false;
                updateCell(row, col, cell => updateAt(cell, path, () => node));
                return true;
            }
            if (payload.word !== undefined) {
                if (dictionary.get(payload.word) === undefined) return false;
                const word = payload.word;
                updateCell(row, col, (cell) => updateAt(cell, path, () => ({ kind: 'word', word })));
                return true;
            }
            if (payload.fn !== undefined) {
                const fn = payload.fn;
                updateCell(row, col, (cell) =>
                    updateAt(cell, path, (current) => wrapWith(current, fn)),
                );
                return true;
            }
            if (payload.node !== undefined) {
                moveNode(payload.node, row, col, path);
                return true;
            }
            return false;
        },
        [updateCell, moveNode, moveBatch],
    );

    const handleDropAt = useCallback(
        (row: number, col: number, path: number[], payload: DropPayload) => {
            applyPayloadAt(row, col, path, payload);
        },
        [applyPayloadAt],
    );

    const handleDropCell = useCallback(
        (row: number, col: number, payload: DropPayload) => {
            applyPayloadAt(row, col, [], payload);
        },
        [applyPayloadAt],
    );

    const handleMoveCellTo = useCallback(
        (from: { row: number; col: number; from?: 'board' | 'clip' }, row: number, index: number) => {
            if (from.from === 'clip') {
                const node = clip[from.col];
                if (node === undefined) return;
                const grid = rows.map((line) => [...line]);
                const targetRow = Math.max(0, Math.min(row, grid.length - 1));
                const at = Math.max(0, Math.min(index, grid[targetRow].length));
                grid[targetRow].splice(at, 0, cloneNode(node));
                commit(grid);
                setSelection({ row: targetRow, col: at, path: [] });
                return;
            }
            const moving = rows[from.row]?.[from.col];
            if (moving === undefined) return;
            const next = rows.map((line) => [...line]);
            next[from.row].splice(from.col, 1);
            const target = from.row === row && from.col < index ? index - 1 : index;
            next[row].splice(Math.max(0, target), 0, moving);
            commit(next);
            setSelection({ row, col: Math.max(0, target), path: [] });
        },
        [rows, commit, clip],
    );

    const handleMoveCell = useCallback(
        (from: { row: number; col: number; from?: 'board' | 'clip' }, to: { row: number; col: number }) => {
            if (from.from === 'clip') {
                const node = clip[from.col];
                if (node === undefined) return;
                const grid = rows.map((line) => [...line]);
                if (grid[to.row]?.[to.col] === undefined) return;
                grid[to.row][to.col] = cloneNode(node);
                commit(grid);
                setSelection({ row: to.row, col: to.col, path: [] });
                return;
            }
            if (from.row === to.row && from.col === to.col) return;
            const moving = rows[from.row]?.[from.col];
            if (moving === undefined) return;
            const next = rows.map((line) => [...line]);
            next[from.row].splice(from.col, 1);
            next[to.row].splice(to.col, 0, moving);
            commit(next);
            setSelection({ row: to.row, col: to.col, path: [] });
        },
        [rows, commit, clip],
    );

    const handleAddCell = useCallback(
        (row: number, payload?: DropPayload) => {
            if (payload?.batch) { moveBatch(payload.batch, { row, index: rows[row]?.length ?? 0 }); return; }
            if (payload !== undefined && isEmptyPayload(payload)) return;
            if (payload?.node !== undefined && payload.node.from === 'clip') {
                const root = clip[payload.node.col];
                if (root === undefined) return;
                const node = nodeAtPath(root, payload.node.path);
                if (node === null) return;
                const grid = rows.map((line) => [...line]);
                const targetRow = Math.max(0, Math.min(row, grid.length - 1));
                grid[targetRow].push(cloneNode(node));
                commit(grid);
                setSelection({ row: targetRow, col: grid[targetRow].length - 1, path: [] });
                return;
            }
            // 拖已有的字/函数过来：直接把它放进新格子，而不是只建一个空格
            if (payload?.node !== undefined) {
                const taken = takeNode(payload.node);
                if (taken === null) return;
                let targetRow = taken.removedRow !== null && taken.removedRow < row ? row - 1 : row;
                targetRow = Math.max(0, Math.min(targetRow, taken.grid.length - 1));
                taken.grid[targetRow].push(taken.node);
                commit(taken.grid);
                setSelection({ row: targetRow, col: taken.grid[targetRow].length - 1, path: [] });
                return;
            }
            if (payload?.cell !== undefined) {
                handleMoveCellTo(payload.cell, row, rows[row]?.length ?? 0);
                return;
            }

            let cell: EditorNode = payload ? (payloadExpression(payload) ?? { kind: 'empty' }) : { kind: 'empty' };
            if (payload?.word !== undefined && dictionary.get(payload.word) !== undefined) {
                cell = { kind: 'word', word: payload.word };
            } else if (payload?.fn !== undefined) {
                cell = wrapWith({ kind: 'empty' }, payload.fn);
            }
            const next = rows.map((line, r) => (r === row ? [...line, cell] : line));
            commit(next);
            setSelection({ row, col: next[row].length - 1, path: [] });
        },
        [rows, commit, takeNode, handleMoveCellTo, clip, moveBatch],
    );

    /** 在指定行的上面插入一行（可以带内容）。 */
    const handleInsertRow = useCallback(
        (index: number, payload?: DropPayload) => {
            if (payload?.batch) { moveBatch(payload.batch, { row: index }); return; }
            let cell: EditorNode = payload ? (payloadExpression(payload) ?? { kind: 'empty' }) : { kind: 'empty' };
            if (payload !== undefined && !isEmptyPayload(payload)) {
                if (payload.node !== undefined) {
                    if (payload.node.from === 'clip') {
                        const root = clip[payload.node.col];
                        const node = root === undefined ? null : nodeAtPath(root, payload.node.path);
                        if (node === null) return;
                        cell = cloneNode(node);
                    } else {
                        const taken = takeNode(payload.node);
                        if (taken === null) return;
                        taken.grid.splice(
                            Math.max(0, Math.min(index, taken.grid.length)),
                            0,
                            [taken.node],
                        );
                        commit(taken.grid);
                        setSelection({ row: Math.min(index, taken.grid.length - 1), col: 0, path: [] });
                        return;
                    }
                } else if (payload.cell !== undefined) {
                    const moving = rows[payload.cell.row]?.[payload.cell.col];
                    if (moving === undefined) return;
                    const grid = rows.map((line) => [...line]);
                    grid[payload.cell.row].splice(payload.cell.col, 1);
                    if (grid[payload.cell.row].length === 0 && grid.length > 1) {
                        grid.splice(payload.cell.row, 1);
                    }
                    grid.splice(Math.max(0, Math.min(index, grid.length)), 0, [moving]);
                    commit(grid);
                    setSelection({ row: Math.min(index, grid.length - 1), col: 0, path: [] });
                    return;
                } else if (payload.word !== undefined && dictionary.get(payload.word) !== undefined) {
                    cell = { kind: 'word', word: payload.word };
                } else if (payload.fn !== undefined) {
                    cell = wrapWith({ kind: 'empty' }, payload.fn);
                }
            }

            const grid = rows.map((line) => [...line]);
            grid.splice(Math.max(0, Math.min(index, grid.length)), 0, [cell]);
            commit(grid);
            setSelection({ row: Math.min(index, grid.length - 1), col: 0, path: [] });
        },
        [rows, clip, commit, takeNode, moveBatch],
    );

    const handleAddRow = useCallback(
        (payload?: DropPayload) => {
            if (payload?.batch) { moveBatch(payload.batch, { row: rows.length }); return; }
            if (payload !== undefined && isEmptyPayload(payload)) return;
            if (payload?.node !== undefined && payload.node.from === 'clip') {
                const root = clip[payload.node.col];
                if (root === undefined) return;
                const node = nodeAtPath(root, payload.node.path);
                if (node === null) return;
                const grid = rows.map((line) => [...line]);
                grid.push([cloneNode(node)]);
                commit(grid);
                setSelection({ row: grid.length - 1, col: 0, path: [] });
                return;
            }
            if (payload?.node !== undefined) {
                const taken = takeNode(payload.node);
                if (taken === null) return;
                taken.grid.push([taken.node]);
                commit(taken.grid);
                setSelection({ row: taken.grid.length - 1, col: 0, path: [] });
                return;
            }
            if (payload?.cell !== undefined) {
                const moving = rows[payload.cell.row]?.[payload.cell.col];
                if (moving === undefined) return;
                const next = rows.map((line) => [...line]);
                next[payload.cell.row].splice(payload.cell.col, 1);
                if (next[payload.cell.row].length === 0 && next.length > 1) {
                    next.splice(payload.cell.row, 1);
                }
                next.push([moving]);
                commit(next);
                setSelection({ row: next.length - 1, col: 0, path: [] });
                return;
            }

            let cell: EditorNode = payload ? (payloadExpression(payload) ?? { kind: 'empty' }) : { kind: 'empty' };
            if (payload?.word !== undefined && dictionary.get(payload.word) !== undefined) {
                cell = { kind: 'word', word: payload.word };
            } else if (payload?.fn !== undefined) {
                cell = wrapWith({ kind: 'empty' }, payload.fn);
            }
            const next = [...rows.map((line) => [...line]), [cell]];
            commit(next);
            setSelection({ row: next.length - 1, col: 0, path: [] });
        },
        [rows, commit, takeNode, clip, moveBatch],
    );

    const handleDeleteCell = useCallback(
        (row: number, col: number) => {
            const next = rows.map((line, r) => (r === row ? line.filter((_, c) => c !== col) : line));

            if (next[row].length === 0) {
                if (next.length > 1) {
                    // 整行都删光了就把这一行也去掉
                    next.splice(row, 1);
                } else {
                    next[0] = [{ kind: 'empty' }];
                }
            }

            commit(next);
            if (selection?.row === row && selection?.col === col) {
                const targetRow = Math.min(row, next.length - 1);
                setSelection({ row: targetRow, col: Math.max(0, Math.min(col, next[targetRow].length - 1)), path: [] });
            }
        },
        [rows, commit, selection],
    );

    const handleInsertCell = useCallback(
        (row: number, index: number, payload: DropPayload) => {
            if (payload.batch) { moveBatch(payload.batch, { row, index }); return; }
            if (payload.cell) { moveBatch({ cells: [payload.cell], from: payload.cell.from, copy: payload.cell.copy }, { row, index }); return; }
            if (isEmptyPayload(payload)) return;
            let cell: EditorNode = payload ? (payloadExpression(payload) ?? { kind: 'empty' }) : { kind: 'empty' };
            if (payload.node !== undefined && payload.node.from === 'clip') {
                const root = clip[payload.node.col];
                if (root === undefined) return;
                const node = nodeAtPath(root, payload.node.path);
                if (node === null) return;
                const grid = rows.map((line) => [...line]);
                const targetRow = Math.max(0, Math.min(row, grid.length - 1));
                const at = Math.max(0, Math.min(index, grid[targetRow].length));
                grid[targetRow].splice(at, 0, cloneNode(node));
                commit(grid);
                setSelection({ row: targetRow, col: at, path: [] });
                return;
            }
            if (payload.node !== undefined) {
                const taken = takeNode(payload.node);
                if (taken === null) return;
                let targetRow = payload.node.row === row && taken.removedRow === null ? row : row;
                if (taken.removedRow !== null && taken.removedRow < targetRow) targetRow -= 1;
                targetRow = Math.max(0, Math.min(targetRow, taken.grid.length - 1));
                const index2 = Math.max(0, Math.min(index, taken.grid[targetRow].length));
                taken.grid[targetRow].splice(index2, 0, taken.node);
                commit(taken.grid);
                setSelection({ row: targetRow, col: index2, path: [] });
                return;
            }
            if (payload.word !== undefined && dictionary.get(payload.word) !== undefined) {
                cell = { kind: 'word', word: payload.word };
            } else if (payload.fn !== undefined) {
                cell = wrapWith({ kind: 'empty' }, payload.fn);
            }
            const next = rows.map((line, r) =>
                r === row ? [...line.slice(0, index), cell, ...line.slice(index)] : line,
            );
            commit(next);
            setSelection({ row, col: index, path: [] });
        },
        [rows, commit, clip, moveBatch],
    );

    const handleBlankDrop = useCallback(
        (payload: DropPayload) => {
            const row = Math.max(0, rows.length - 1);
            const index = rows[row]?.length ?? 0;
            if (payload.cell !== undefined) {
                handleMoveCellTo(payload.cell, row, index);
                return;
            }
            handleInsertCell(row, index, payload);
        },
        [rows, handleInsertCell, handleMoveCellTo],
    );

    const copyClipCells = useCallback((cells: CellAddress[]) => {
        const nodes = resolveCellBatch(rows, clip, { cells, from: 'clip' }).map(cloneNode);
        if (nodes.length) setClipWithHistory([...clip, ...nodes].slice(-CLIP_LIMIT));
    }, [rows, clip, setClipWithHistory]);

    /** Each drop updates the board and clipboard in one undoable operation. */
    const dropToClip = useCallback((index: number | undefined, path: number[], payload: DropPayload) => {
        let nextRows = rows;
        let nextClip = clip;
        const destination = index ?? clip.length;
        if (payload.batch?.from === 'clip') {
            nextClip = moveClipboardNodes(clip, payload.batch.cells.map(cell => cell.col), destination, payload.batch.copy);
        } else if (payload.node?.from === 'clip') {
            nextClip = moveClipboardNode(clip, payload.node, destination, path, payload.node.copy);
        } else if (payload.cell?.from === 'clip') {
            nextClip = moveClipboardNode(clip, { ...payload.cell, path: [] }, destination, path, payload.cell.copy);
        } else {
            let nodes: EditorNode[] = [];
            if (payload.batch) {
                nodes = resolveCellBatch(rows, clip, payload.batch).map(cloneNode);
                if (!payload.batch.copy) nextRows = takeCellBatch(rows, payload.batch).rows;
            } else if (payload.node) {
                const taken = takeNode(payload.node);
                if (!taken) return;
                nodes = [cloneNode(taken.node)];
                if (!payload.node.copy) nextRows = taken.grid;
            } else if (payload.cell) {
                const batch = { cells: [payload.cell], copy: payload.cell.copy };
                nodes = resolveCellBatch(rows, clip, batch).map(cloneNode);
                if (!batch.copy) nextRows = takeCellBatch(rows, batch).rows;
            } else if (payload.dsl) {
                const node = payloadExpression(payload);
                if (node) nodes = [node];
            } else if (payload.word && dictionary.get(payload.word)) nodes = [{ kind: 'word', word: payload.word }];
            else if (payload.fn) nodes = [wrapWith({ kind: 'empty' }, payload.fn)];
            if (!nodes.length) return;
            nextClip = placeClipboardNodes(clip, nodes, destination, path);
            if (nextClip === clip) return;
        }
        if (nextClip === clip) return;
        pushHistory({ rows, clip });
        applySnapshot(normalizeGrid(nextRows), nextClip.slice(-CLIP_LIMIT));
        if (nextRows !== rows) setSelection({ row: 0, col: 0, path: [] });
    }, [rows, clip, takeNode, pushHistory, applySnapshot]);

    /** 拖到删除区：从书写板或剪切板里删掉。 */
    const deleteByPayload = useCallback(
        (payload: DropPayload) => {
            if (payload.batch) {
                if (payload.batch.from === 'clip') {
                    const cols = new Set(payload.batch.cells.map((cell) => cell.col));
                    setClipWithHistory(clip.filter((_, index) => !cols.has(index)));
                } else {
                    commit(takeCellBatch(rows, { ...payload.batch, copy: false }).rows);
                    setSelection({ row: 0, col: 0, path: [] });
                }
                return;
            }
            if (payload.node !== undefined) {
                if (payload.node.from === 'clip') {
                    setClipWithHistory(clip.filter((_, index) => index !== payload.node?.col));
                    return;
                }
                const taken = takeNode(payload.node);
                if (taken !== null) commit(taken.grid);
                return;
            }
            if (payload.cell !== undefined) {
                if (payload.cell.from === 'clip') {
                    setClipWithHistory(clip.filter((_, index) => index !== payload.cell?.col));
                    return;
                }
                const grid = rows.map((line) => [...line]);
                grid[payload.cell.row].splice(payload.cell.col, 1);
                if (grid[payload.cell.row].length === 0 && grid.length > 1) {
                    grid.splice(payload.cell.row, 1);
                }
                commit(grid);
            }
        },
        [rows, clip, setClipWithHistory, commit, takeNode],
    );

    /* ---------- 选中路径上的编辑 ---------- */
    const selectedSubNode = useMemo<EditorNode | null>(() => {
        if (selection === null) return null;
        let node: EditorNode | null = rows[selection.row]?.[selection.col] ?? null;
        for (const index of selection.path) {
            if (node === null) return null;
            if (node.kind === 'bin') node = index === 0 ? node.a : node.b;
            else if (node.kind === 'un' || node.kind === 'exp') node = node.a;
            else return null;
        }
        return node;
    }, [rows, selection]);

    const selectedBin = selectedSubNode?.kind === 'bin' ? selectedSubNode : null;
    const selectedModifiers: Modifier[] =
        selectedBin === null
            ? []
            : selectedBin.op === 'lr' || selectedBin.op === 'ud'
              ? ['eq', 'first', 'second', 'spaced', 'tighter', 'tight']
              : (['oi', 'ou', 'od', 'ol', 'or', 'our', 'oul', 'odr', 'odl'] as BinOp[]).includes(
                    selectedBin.op,
                )
                ? ['more', 'less', 'tiny']
                : [];

    const clearAt = useCallback(() => {
        if (selection === null) return;
        updateCell(selection.row, selection.col, (cell) =>
            updateAt(cell, selection.path, () => ({ kind: 'empty' })),
        );
    }, [selection, updateCell]);

    const unwrapAt = useCallback(() => {
        if (selection === null) return;
        updateCell(selection.row, selection.col, (cell) =>
            updateAt(cell, selection.path, (node) =>
                node.kind === 'bin' || node.kind === 'un' || node.kind === 'exp' ? node.a : node,
            ),
        );
    }, [selection, updateCell]);

    const setExpPower = useCallback(
        (power: number) => {
            if (selection === null) return;
            const clamped = Math.max(-3, Math.min(6, power));
            updateCell(selection.row, selection.col, (cell) =>
                updateAt(cell, selection.path, (node) =>
                    node.kind === 'exp' ? { ...node, power: clamped } : node,
                ),
            );
        },
        [selection, updateCell],
    );

    const setModifier = useCallback(
        (mod: Modifier | undefined) => {
            if (selection === null) return;
            updateCell(selection.row, selection.col, (cell) =>
                updateAt(cell, selection.path, (node) =>
                    node.kind === 'bin' ? { ...node, mod, rawMod: undefined } : node,
                ),
            );
        },
        [selection, updateCell],
    );

    /* ---------- 词条 ---------- */
    const remember = useCallback((word: string) => {
        setRecent((current) => [word, ...current.filter((item) => item !== word)].slice(0, 16));
    }, []);

    const useWord = useCallback(
        (word: string) => {
            if (view === 'source') {
                dslEditorRef.current?.insertText(word);
                remember(word);
                return;
            }
            if (selection !== null) {
                updateCell(selection.row, selection.col, (cell) =>
                    updateAt(cell, selection.path, () => ({ kind: 'word', word })),
                );
            } else if (rows.length > 0) {
                updateCell(0, 0, () => ({ kind: 'word', word }));
            }
            remember(word);
        },
        [selection, updateCell, rows.length, remember, view],
    );

    const useGlyph = useCallback((text: string) => {
        if (view === 'source') { dslEditorRef.current?.insertText(text); return; }
        try {
            const nodes = parseDsl(text, dictionary);
            if (!isSingleGlyph(nodes)) return;
            const cell = fromNode(nodes[0]);
            if (selection !== null) updateCell(selection.row, selection.col, current => updateAt(current, selection.path, () => cell));
            else if (rows[0]?.[0]) updateCell(0, 0, () => cell);
            setMobilePanel('editor');
        } catch { /* Invalid imported notes are not usable. */ }
    }, [selection, rows, updateCell, view]);

    const expandWord = useCallback(
        (word: string) => {
            if (view === 'source') {
                dslEditorRef.current?.insertText(nodeToDsl(nodeFromWord(word, dictionary)));
                return;
            }
            const cell = fromNode(nodeFromWord(word, dictionary));
            if (selection !== null) {
                updateCell(selection.row, selection.col, () => cell);
            }
            remember(word);
        },
        [selection, updateCell, remember, view],
    );

    const randomWord = useCallback(() => {
        const entry = WORDS[Math.floor(Math.random() * WORDS.length)];
        if (entry) useWord(entry.word);
    }, [useWord]);

    const handleDslChange = useCallback((value: string, cursor = 0) => {
        setDsl(value);
        try {
            const next = rowsFromDsl(value, rows);
            pushHistory({ rows, clip }, 'dsl');
            setRows(next);
            setSelectedCells([]);
            setDslError(null);
            const at = dslCellAt(value, cursor);
            setSelection(at && next[at.row]?.[at.col]
                ? { ...at, path: [] }
                : { row: 0, col: 0, path: [] });
        } catch (error) {
            setDslError(DslError.wrap(error));
        }
    }, [rows, clip, pushHistory]);

    const persistMessages = useCallback((next: XingMessage[]): boolean => {
        if (messageLibrary.error) { setMessageError(messageLibrary.error); return false; }
        try {
            writeMessages(window.localStorage, next);
            setMessages(next);
            setMessageError(null);
            return true;
        } catch { setMessageError(t('app.error.saveLibraryFailed')); return false; }
    }, [messageLibrary.error, t]);

    // Keep the in-memory library current immediately; coalesce disk writes during typing.
    useDeferredSave(useCallback(() => {
        if (messageLibrary.error) return;
        try {
            window.localStorage.setItem(ACTIVE_MESSAGE_KEY, activeMessageId);
            const emptyDraft = !messages.some(item => item.id === activeMessageId) && dsl.trim() === '|'
                && rows.length === 1 && rows[0].length === 1 && rows[0][0].kind === 'empty';
            writeMessages(window.localStorage, emptyDraft ? messages : updateMessageDraft(messages, activeMessageId, dsl, rows));
            setMessageError(null);
            setSaved(true);
        } catch { setMessageError(t('app.error.saveLibraryFailed')); }
    }, [messages, activeMessageId, messageLibrary.error, dsl, rows, t]));
    useEffect(() => {
        if (!messages.some(item => item.id === activeMessageId) && dsl.trim() === '|'
            && rows.length === 1 && rows[0].length === 1 && rows[0][0].kind === 'empty') return;
        const next = updateMessageDraft(messages, activeMessageId, dsl, rows);
        if (next !== messages) { setSaved(false); setMessages(next); }
    }, [rows, dsl, activeMessageId, messages]);

    const openMessage = (item: XingMessage) => {
        try {
            const next = item.draftRows ?? rowsFromDsl(item.dsl);
            historyRef.current = { past: [], future: [] };
            syncHistoryFlags();
            applySnapshot(normalizeGrid(next));
            setDsl(item.dsl);
            try { parseDsl(item.dsl, dictionary); }
            catch (error) { setDslError(DslError.wrap(error)); }
            setSelection({ row: 0, col: 0, path: [] });
            setActiveMessageId(item.id);
            setMessageError(null);
            setLibraryOpen(false);
        } catch (error) { setMessageError(localizedMessage(error, t)); }
    };
    const openDictionaryArticle = useStableCallback((article: DictionaryArticle) => {
        if (articleInspection?.article?.key !== article.key) {
            const item = messages.filter(item => item.id !== activeMessageId)
                .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
                .find(item => inspectDictionaryArticle(item.dsl, dictionary)?.article?.key === article.key);
            if (!item) return;
            openMessage(item);
        }
        setView('source');
        setMobilePanel('editor');
        setSourceSidebarOpen(false);
    });

    const newMessage = () => {
        historyRef.current = { past: [], future: [] };
        syncHistoryFlags();
        applySnapshot(initialRows());
        setDsl(DEFAULT_DSL);
        setSelection({ row: 0, col: 0, path: [] });
        setActiveMessageId(crypto.randomUUID());
        setMessageError(null);
        setLibraryOpen(false);
    };
    const formatDsl = useCallback(() => {
        try {
            const next = rowsFromDsl(dsl);
            setDsl(rowsToDsl(next));
        } catch (error) {
            setDslError(DslError.wrap(error));
        }
    }, [dsl]);

    const dslErrors = useMemo(() => (dslError?.errors ?? []).map((error) => {
        const pos = Math.max(0, Math.min(error.pos, dsl.length));
        const end = Math.max(pos, Math.min(error.end, dsl.length));
        const before = dsl.slice(0, pos);
        const line = before.split('\n').length;
        const column = pos - before.lastIndexOf('\n');
        const endBefore = dsl.slice(0, end);
        const endLine = endBefore.split('\n').length;
        const endColumn = end - endBefore.lastIndexOf('\n');
        return { ...error, pos, end, line, column, endLine, endColumn };
    }), [dslError, dsl]);

    const saveBlob = (blob: Blob, filename: string) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        link.click();
        URL.revokeObjectURL(url);
    };

    const [imageBusy, setImageBusy] = useState(false);
    const [imageStatus, setImageStatus] = useState<{ error: boolean; text: string } | null>(null);
    const exportSentence = useCallback(async (format: 'svg' | 'png' | 'copy') => {
        setImageBusy(true);
        setImageStatus(null);
        try {
            const shapes = rows.map(row => row.map(cell => layoutSentenceCell(cell, dictionary).shape));
            const svg = sentenceToSvg(shapes, { cell: 256, padding: 40, ...renderSettings });
            if (format === 'svg') saveBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), 'xing-sentence.svg');
            else if (format === 'copy') {
                await copyPng(svg);
                setImageStatus({ error: false, text: t('app.copy.imageDone') });
            } else saveBlob(await svgToPng(svg), 'xing-sentence.png');
        } catch (error) {
            setImageStatus({ error: true, text: localizedMessage(error, t) });
        } finally { setImageBusy(false); }
    }, [rows, renderSettings, t]);

    const copyDsl = useCallback(async (spoiler = false) => {
        try {
            if (spoiler) parseDsl(dsl, dictionary);
            const text = spoiler ? encodeSpoilerDsl(dsl) : dsl;
            if (!navigator.clipboard) throw new XingError('app.error.clipboardUnavailable');
            await navigator.clipboard.writeText(text);
            setCopyStatus(spoiler ? t('app.copy.spoilerDone') : t('app.copy.xclDone'));
        } catch (error) {
            setCopyStatus(localizedMessage(error, t));
        }
    }, [dsl, t]);

    const pasteSpoilerDsl = () => {
        try {
            const decoded = decodeSpoilerDsl(shareText);
            const next = normalizeGrid(rowsFromDsl(decoded));
            pushHistory({ rows, clip });
            applySnapshot(next);
            setSelection({ row: 0, col: 0, path: [] });
            setView('edit');
            setMobilePanel('editor');
            setShareOpen(false);
            setShareText('');
            setShareError(null);
        } catch (error) {
            setShareError(localizedMessage(error, t));
        }
    };

    const exportSvg = useCallback(() => {
        if (selectedShape === null) return;
        const svg = shapeToSvg(normalize(selectedShape), {
            stroke: renderSettings.stroke,
            background: renderSettings.background,
            strokeWidth: renderSettings.strokeWidth,
        });
        const blob = new Blob([svg], { type: 'image/svg+xml' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'xing.svg';
        link.click();
        URL.revokeObjectURL(url);
    }, [selectedShape, renderSettings]);

    const palette = { fg: renderSettings.stroke, bg: renderSettings.background };
    const rowsCount = rows.length;
    const cellsCount = rows.reduce((sum, row) => sum + row.length, 0);

    const focusSource = () => { setSourceSidebarOpen(false); dslEditorRef.current?.focus(); };
    const focusPreview = () => document.querySelector<HTMLElement>('.source-preview-paper')?.focus();
    const openSourceSidebar = (tab: string) => {
        setSourceSidebarTab(tab);
        setSourceSidebarOpen(true);
    };
    const jumpProblem = (backwards = false) => {
        const errors = dslErrors;
        const target = backwards
            ? [...errors].reverse().find(item => item.pos < sourceCursor) ?? errors.at(-1)
            : errors.find(item => item.pos > sourceCursor) ?? errors[0];
        if (target) dslEditorRef.current?.focusAt(target.pos, target.end);
    };
    const sourceCommands = [
        { id: 'words', label: t('app.command.words'), shortcut: 'Ctrl+P', run: () => setSourceCommandMode('words') },
        { id: 'editor', label: t('app.command.editor'), shortcut: 'Ctrl+1', run: focusSource },
        { id: 'preview', label: t('app.command.preview'), shortcut: 'Ctrl+2', run: focusPreview },
        { id: 'dictionary', label: t('app.command.dictionary'), shortcut: 'Ctrl+Shift+D', run: () => openSourceSidebar('dictionary') },
        { id: 'sidebar', label: t('app.command.sidebar'), shortcut: 'Ctrl+B', run: () => setSourceSidebarOpen(value => !value) },
        { id: 'search', label: t('app.command.search'), shortcut: 'Ctrl+F / Ctrl+H', run: () => dslEditorRef.current?.search() },
        { id: 'line', label: t('app.command.line'), shortcut: 'Ctrl+G', run: () => dslEditorRef.current?.gotoLine() },
        { id: 'format', label: t('app.command.format'), shortcut: 'Shift+Alt+F', run: formatDsl },
        { id: 'complete', label: t('app.command.complete'), shortcut: 'Ctrl+Space', run: () => dslEditorRef.current?.complete() },
        { id: 'tabfocus', label: t('app.command.tabFocus'), shortcut: 'Ctrl+M', run: () => dslEditorRef.current?.toggleTabFocus() },
        { id: 'problem', label: t('app.command.problem'), shortcut: 'F8 / Shift+F8', run: () => jumpProblem() },
        { id: 'library', label: t('app.command.library'), shortcut: '', run: () => setLibraryOpen(true) },
        { id: 'settings', label: t('app.command.settings'), shortcut: '', run: () => document.querySelector<HTMLElement>('.source-preview-panel .ant-collapse-header')?.focus() },
    ];
    useEffect(() => {
        if (view !== 'source') return;
        dslEditorRef.current?.focus();
    }, [view]);
    useEffect(() => {
        if (view !== 'source') return;
        const onKey = (event: KeyboardEvent) => {
            if (event.isComposing) return;
            const mod = event.ctrlKey || event.metaKey;
            const key = event.key.toLowerCase();
            // Respect dialogs and nested word details; Escape belongs to the topmost surface.
            if (sourceCommandMode || drawerWord || libraryOpen || helpOpen || changelogOpen || hwOpen || unitsOpen || shareOpen) return;
            let action: (() => void) | undefined;
            if (mod && !event.altKey) {
                if (key === 'p') action = () => setSourceCommandMode(event.shiftKey ? 'commands' : 'words');
                else if (key === '1') action = focusSource;
                else if (key === '2') action = focusPreview;
                else if (key === 'b') action = () => setSourceSidebarOpen(value => !value);
                else if (key === 'd' && event.shiftKey) action = () => openSourceSidebar('dictionary');
            }
            if (event.key === 'F8') action = () => jumpProblem(event.shiftKey);
            if (event.key === 'F6') action = () => {
                const inEditor = document.activeElement?.closest('.source-editor-panel');
                if (inEditor) focusPreview(); else focusSource();
            };
            if (event.key === 'Escape' && sourceSidebarOpen) action = focusSource;
            if (action) { event.preventDefault(); event.stopPropagation(); action(); }
        };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    });

    const usePaletteWord = useStableCallback((word: string) => { useWord(word); setMobilePanel('editor'); });
    const usePaletteGlyph = useStableCallback(useGlyph);
    const palettePanel = (
        <Palette onUseGlyph={usePaletteGlyph} recent={recent} notes={notes}
            onSelect={setDrawerWord}
            onUse={usePaletteWord} />
    );
    const useDictionaryWord = useStableCallback((word: string) => {
        useWord(word); setMobilePanel('editor'); setDrawerWord(null);
    });
    const dictionaryPanel = (
        <>
            <DictionaryPanel onUseGlyph={usePaletteGlyph} match={match}
                selectedNode={selectedNode} selectedShape={selectedShape}
                ready={index !== null} notes={notes} noteKey={selectedNoteKey}
                onSaveNote={saveNote} onExportNotes={exportNotes} onImportNotes={importNotes}
                selected={selection === null ? t('app.dictionary.selectionEmpty') : t('app.dictionary.selectionCell', { row: selection.row + 1, col: selection.col + 1 })}
                onOpen={setDrawerWord}
                onUse={useDictionaryWord} />
            {index === null && <Text type="secondary" style={{ fontSize: 12 }}>
                {t('app.dictionary.indexing', { percent: Math.round(progress * 100) })}
            </Text>}
        </>
    );

    return (
        <DictionaryArticlesContext.Provider value={dictionaryArticles}>
        <DictionaryArticleNavigationContext.Provider value={openDictionaryArticle}>
        <ConfigProvider
            theme={APP_THEME}
            button={BUTTON_CONFIG}
            locale={locale === 'en' ? enUS : zhCN}
        >
            <AntApp>
                <div className="app">
                    <header className="app-header">
                        <div>
                            <div className="app-title">{t('app.title')}</div>
                            <div className="app-subtitle">
                                {t('app.subtitle')}
                                <span className="save-indicator" role="status"><CheckCircleOutlined /> {messageError ? t('app.save.failed') : saved ? t('app.save.saved') : t('app.save.pending')}</span>
                            </div>
                        </div>
                        <Space className="header-actions" wrap>
                            <Segmented
                                value={view}
                                onChange={(value) => {
                                    setView(value as 'edit' | 'render' | 'source');
                                    setMobilePanel('editor');
                                }}
                                options={[
                                    { label: <><FormOutlined /> {t('app.view.edit')}</>, value: 'edit' },
                                    { label: <><CodeOutlined /> {t('app.view.source')}</>, value: 'source' },
                                    { label: <><FileImageOutlined /> {t('app.view.render')}</>, value: 'render' },
                                ]}
                            />
                            {view === 'source' && <Button onClick={() => setSourceCommandMode('commands')} title="Ctrl+Shift+P">{t('app.commands')}</Button>}
                            {view === 'source' && <Button icon={<BookOutlined />} onClick={() => openSourceSidebar('palette')} title="Ctrl+B">{t('app.lookupShort')}</Button>}
                            <Button icon={<EditOutlined />} onClick={() => setHwOpen(true)}>
                                {t('app.handwriting')}
                            </Button>
                            <Button icon={<FolderOpenOutlined />} onClick={() => setLibraryOpen(true)}>{t('app.library')}</Button>
                            <Button icon={<CalculatorOutlined />} onClick={() => setUnitsOpen(true)}>{t('app.units')}</Button>
                            <Tooltip title={t('app.help.tooltip')}>
                                <Button
                                    icon={<QuestionCircleOutlined />}
                                    onClick={() => setHelpOpen(true)}
                                >
                                    {t('app.help')}
                                </Button>
                            </Tooltip>
                            <Dropdown menu={{ items: [
                                { key: 'changelog', icon: <BookOutlined />, label: t('app.menu.changelog'), onClick: () => setChangelogOpen(true) },
                                ...(view === 'source' ? [] : [
                                { key: 'random', icon: <ReloadOutlined />, label: t('app.menu.randomWord'), onClick: randomWord },
                                { type: 'divider' as const },
                                { key: 'clear', icon: <ClearOutlined />, label: t('app.menu.clearBoard'), danger: true, onClick: () => {
                                    pushHistory({ rows, clip }); applySnapshot(initialRows()); setDsl(DEFAULT_DSL);
                                } },
                                { key: 'reset', icon: <ReloadOutlined />, label: t('app.menu.resetBoard'), danger: true, onClick: () => {
                                    pushHistory({ rows, clip }); applySnapshot(initialRows(), []); setDsl(DEFAULT_DSL);
                                } },
                                ]),
                            ] }} trigger={['click']}>
                                <Button icon={<MoreOutlined />} aria-label={t('app.more')} title={t('app.more')} />
                            </Dropdown>
                            <LocaleMenu />
                        </Space>
                    </header>

                    {messageError && <Alert showIcon type="error" title={messageError} />}
                    {articleInspection?.warning && <Alert showIcon type="warning" style={{ margin: '14px 14px 0' }}
                        title={t('app.article.warning', { warning: articleInspection.warningKey ? t(articleInspection.warningKey, articleInspection.warningParams) : articleInspection.warning })}
                        description={<div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{t('app.article.expected', { expected: articleInspection.expectedKey ? t(articleInspection.expectedKey, articleInspection.expectedParams) : articleInspection.expected ?? '' })}</div>} />}
                    {articleInspection?.article && <Alert showIcon type="info" style={{ margin: '14px 14px 0' }}
                        title={t('app.article.entry', { type: articleInspection.article.typeKeys.map(key => t(key)).join(t('common.typeSeparator')) })} />}
                    <main className={`app-grid${view === 'source' ? ' source-workspace' : ''}`} data-mobile-panel={mobilePanel}>
                        <section className="col col-left" style={view === 'source' ? { display: 'none' } : undefined}>
                            {palettePanel}
                        </section>

                        <section className={`col col-center${view === 'source' ? ' source-columns' : ''}`}>
                            {view === 'edit' ? (
                                <div className="panel">
                                    <div className="panel-title">
                                        <span className="panel-heading">
                                            <FormOutlined /> {t('app.editor.title')}
                                            <Text type="secondary" style={{ fontSize: 12 }}>
                                                {' '}
                                                · {t('app.editor.counts', { rows: rowsCount, cells: cellsCount })}
                                            </Text>
                                        </span>
                                        <Space wrap>
                                            <Button
                                                size="small"
                                                icon={<UndoOutlined />}
                                                disabled={!canUndo}
                                                onClick={undo}
                                                title={t('app.editor.undoTitle')}
                                            >
                                                {t('app.editor.undo')}
                                            </Button>
                                            <Button
                                                size="small"
                                                icon={<RedoOutlined />}
                                                disabled={!canRedo}
                                                onClick={redo}
                                                title={t('app.editor.redoTitle')}
                                            >
                                                {t('app.editor.redo')}
                                            </Button>
                                            <Button size="small" icon={<CopyOutlined />} onClick={() => void copyDsl()}>
                                                {t('app.editor.copyDsl')}
                                            </Button>
                                            <Button
                                                size="small"
                                                icon={<DownloadOutlined />}
                                                onClick={exportSvg}
                                                disabled={selectedShape === null}
                                            >
                                                {t('app.editor.exportSelected')}
                                            </Button>
                                        </Space>
                                    </div>

                                    <div className="fn-menu-wrap">
                                        <Text type="secondary" style={{ fontSize: 12 }}>
                                            {t('app.editor.functions')}
                                        </Text>
                                        <FunctionMenu
                                            onApply={(key) => {
                                                if (selection === null) return;
                                                updateCell(selection.row, selection.col, (cell) =>
                                                    updateAt(cell, selection.path, (current) =>
                                                        wrapWith(current, key),
                                                    ),
                                                );
                                            }}
                                        />
                                    </div>

                                    <GridEditor
                                        selectedCells={selectedCells}
                                        onSelectedCellsChange={(cells) => { setSelectedCells(cells); setSelectedClipCells([]); }}
                                        onCopyCells={copyCells}
                                        rows={rows}
                                        selection={selection}
                                        onSelectCell={(row, col) =>
                                            { setSelection({ row, col, path: [] }); setSelectedClipCells([]); }
                                        }
                                        onSelectPath={(row, col, path) =>
                                            { setSelection({ row, col, path }); setSelectedClipCells([]); }
                                        }
                                        onDropAt={handleDropAt}
                                        onDropCell={handleDropCell}
                                        onMoveCell={handleMoveCell}
                                        onAddCell={handleAddCell}
                                        onAddRow={handleAddRow}
                                        onDeleteCell={handleDeleteCell}
                                        onInsertCell={handleInsertCell}
                                        onMoveCellTo={handleMoveCellTo}
                                        onBlankDrop={handleBlankDrop}
                                        onInsertRow={handleInsertRow}
                                        onCopyNode={(row, col, path) => {
                                            const cell = rows[row]?.[col];
                                            if (cell === undefined) return;
                                            const node = nodeAtPath(cell, path);
                                            if (node !== null) copyToClipboard(node);
                                        }}
                                    />

                                    {selection !== null && selectedSubNode !== null ? (
                                        <div className="selection-bar">
                                            <Text type="secondary" style={{ fontSize: 12 }}>
                                                {t('app.editor.selection', { row: selection.row + 1, col: selection.col + 1 })}
                                                {selection.path.length > 0
                                                    ? t('app.editor.path', { path: selection.path.join('.') })
                                                    : ''}
                                            </Text>
                                            <Space wrap>
                                                {selectedSubNode?.kind === 'exp' ? (
                                                    <Space size={6}>
                                                        <Text type="secondary" style={{ fontSize: 12 }}>
                                                            {t('app.editor.exponent')}
                                                        </Text>
                                                        <Space.Compact>
                                                            <Button
                                                                size="small"
                                                                onClick={() => setExpPower(selectedSubNode.power - 1)}
                                                            >
                                                                −
                                                            </Button>
                                                            <InputNumber
                                                                size="small"
                                                                min={-3}
                                                                max={6}
                                                                controls={false}
                                                                value={selectedSubNode.power}
                                                                onChange={(value) => {
                                                                    if (typeof value === 'number') {
                                                                        setExpPower(value);
                                                                    }
                                                                }}
                                                                style={{ width: 56 }}
                                                            />
                                                            <Button
                                                                size="small"
                                                                onClick={() => setExpPower(selectedSubNode.power + 1)}
                                                            >
                                                                +
                                                            </Button>
                                                        </Space.Compact>
                                                    </Space>
                                                ) : null}
                                                {selectedModifiers.length > 0 ? (
                                                    <Select
                                                        size="small"
                                                        allowClear
                                                        placeholder={t('app.editor.modifierPlaceholder')}
                                                        style={{ width: 132 }}
                                                        value={selectedBin?.mod}
                                                        options={selectedModifiers.map((mod) => ({
                                                            value: mod,
                                                            label: t(MODIFIER_LABEL_KEYS[mod]),
                                                        }))}
                                                        onChange={setModifier}
                                                    />
                                                ) : null}
                                                <Button size="small" icon={<CopyOutlined />} onClick={() => selectedCells.length ? copyCells(selectedCells) : copyToClipboard(selectedSubNode)}>
                                                    {selectedCells.length ? t('app.editor.copySelectedCount', { count: selectedCells.length }) : t('app.editor.copySelected')}
                                                </Button>
                                                <Button size="small" icon={<ArrowLeftOutlined />} disabled={selection.col === 0} onClick={() => handleMoveCellTo(selection, selection.row, selection.col - 1)}>
                                                    {t('app.editor.movePrev')}
                                                </Button>
                                                <Button size="small" icon={<ArrowRightOutlined />} disabled={selection.col >= (rows[selection.row]?.length ?? 0) - 1} onClick={() => handleMoveCellTo(selection, selection.row, selection.col + 2)}>
                                                    {t('app.editor.moveNext')}
                                                </Button>
                                                <Button size="small" icon={<AppstoreOutlined />} onClick={unwrapAt}>
                                                    {t('app.editor.unwrap')}
                                                </Button>
                                                <Button size="small" icon={<ClearOutlined />} danger onClick={clearAt}>
                                                    {t('app.editor.clearNode')}
                                                </Button>
                                            </Space>
                                        </div>
                                    ) : null}
                                </div>
                            ) : view === 'render' ? (
                                <div className="panel">
                                    <div className="panel-title">
                                        <span className="panel-heading"><FileImageOutlined /> {t('app.render.title')}</span>
                                        <Space wrap>
                                            <Segmented
                                                size="small"
                                                value={themeName}
                                                onChange={(value) => {
                                                    const name = value as ThemeName;
                                                    setThemeName(name);
                                                    setRenderSettings(current => ({ ...current, stroke: THEMES[name].fg, background: THEMES[name].bg }));
                                                }}
                                                options={[
                                                    { label: t('app.render.ink'), value: 'ink' },
                                                    { label: t('app.render.paper'), value: 'paper' },
                                                ]}
                                            />
                                            <Button
                                                size="small"
                                                icon={<DownloadOutlined />}
                                                disabled={imageBusy}
                                                onClick={() => void exportSentence('svg')}
                                            >
                                                {t('app.render.exportSvg')}
                                            </Button>
                                            <Button
                                                size="small"
                                                icon={<DownloadOutlined />}
                                                disabled={imageBusy}
                                                onClick={() => void exportSentence('png')}
                                            >
                                                {t('app.render.exportPng')}
                                            </Button>
                                            <Button size="small" type="primary" icon={<CopyOutlined />} loading={imageBusy}
                                                onClick={() => void exportSentence('copy')}>{t('app.render.copyImage')}</Button>
                                        </Space>
                                    </div>
                                    {imageStatus && <Alert showIcon closable onClose={() => setImageStatus(null)}
                                        type={imageStatus.error ? 'error' : 'success'} title={imageStatus.text} style={{ marginBottom: 10 }} />}
                                    <RenderSettingsPanel value={renderSettings} onChange={setRenderSettings}
                                        defaults={{ stroke: THEMES[themeName].fg, background: THEMES[themeName].bg }} />
                                    {renderSaveError && <Alert type="warning" title={t('app.render.saveError')} />}
                                    <div className="render-paper" style={{ background: palette.bg }}>
                                        <RenderView
                                            renderSettings={renderSettings}
                                            rows={rows}
                                            fg={palette.fg}
                                            bg="transparent"
                                            highlight={null}
                                            onPick={(row, col) => {
                                                setSelection({ row, col, path: [] });
                                                setView('edit');
                                            }}
                                        />
                                    </div>
                                </div>
                            ) : null}

                            {view !== 'source' && <div className="panel">
                                <div className="panel-title">
                                    <span>
                                        <ScissorOutlined /> {t('app.clipboard.title')}
                                        <Text type="secondary" style={{ fontSize: 12 }}>
                                            {' '}
                                            · {t('app.clipboard.count', { count: clip.length })}
                                        </Text>
                                    </span>
                                    <Space wrap>
                                        <Popconfirm
                                            title={t('app.clipboard.clearTitle')}
                                            okText={t('app.clipboard.clearOk')}
                                            cancelText={t('common.cancel')}
                                            onConfirm={() => setClipWithHistory([])}
                                        >
                                            <Button
                                                size="small"
                                                disabled={clip.length === 0}
                                                icon={<ClearOutlined />}
                                            >
                                                {t('app.clipboard.clear')}
                                            </Button>
                                        </Popconfirm>
                                    </Space>
                                </div>
                                <ClipboardEditor
                                    clip={clip}
                                    selectedCells={selectedClipCells}
                                    onSelectedCellsChange={(cells) => { setSelectedClipCells(cells); setSelectedCells([]); }}
                                    onCopy={copyClipCells}
                                    onDrop={dropToClip}
                                    useDisabled={selectedSubNode === null}
                                    onUse={(index) => {
                                        if (!selection || !clip[index]) return;
                                        updateCell(selection.row, selection.col, cell => updateAt(cell, selection.path, () => cloneNode(clip[index])));
                                    }}
                                    onDelete={(index) => setClipWithHistory(clip.filter((_, i) => i !== index))}
                                />
                                <div
                                    className="trash-zone"
                                    onDragOver={(event) => event.preventDefault()}
                                    onDrop={(event) => {
                                        event.preventDefault();
                                        deleteByPayload(readPayload(event));
                                    }}
                                >
                                    <DeleteOutlined /> {t('app.clipboard.deleteZone')}
                                </div>
                            </div>}

                            <div className={`panel${view === 'source' ? ' source-editor-panel' : ''}`}>
                                <div className="panel-title">
                                    <span className="panel-heading"><CodeOutlined /> {view === 'source' ? t('app.source.title') : 'XCL'} <Tooltip title={t('app.source.tooltip')}><QuestionCircleOutlined /></Tooltip></span>
                                    <Space wrap>
                                        <Button size="small" icon={<CodeOutlined />} onClick={formatDsl} title="Shift+Alt+F">{t('app.source.format')}</Button>
                                        <Button size="small" icon={<ShareAltOutlined />} onClick={() => void copyDsl(true)}>{t('app.source.spoilerCopy')}</Button>
                                        <Button size="small" icon={<CopyOutlined />} onClick={() => { setShareOpen(true); setShareError(null); }}>{t('app.source.spoilerPaste')}</Button>
                                    </Space>
                                    {dslError !== null ? (
                                        <Tag color="red">{t('app.source.syntaxError')}</Tag>
                                    ) : (
                                        <Tag color="green">{t('app.source.syntaxOk')}</Tag>
                                    )}
                                </div>
                                {copyStatus !== null ? <Alert closable onClose={() => setCopyStatus(null)} title={copyStatus} style={{ marginBottom: 8 }} /> : null}
                                {view === 'source' && <div className="source-keyboard-hint">{t('app.source.keyboardHint')}</div>}
                                <DslEditor ref={dslEditorRef} value={dsl} onChange={handleDslChange}
                                    onFormat={formatDsl} onCursorChange={(cursor, text) => {
                                        setSourceCursor(cursor);
                                        if (view === 'source' && !dslError && text === dsl) {
                                            const at = dslCellAt(text, cursor, sourceSpans);
                                            if (at) setSelection(current => current?.row === at.row && current.col === at.col && current.path.length === 0
                                                ? current : { ...at, path: [] });
                                        }
                                    }} error={dslError} notes={notes} />
                                <div className="dsl-problems" aria-label={t('app.problems.aria')}>
                                    <div className="dsl-problems-title">{t('app.problems.title', { count: dslErrors.length })}</div>
                                    {dslErrors.length === 0 ? (
                                        <div className="dsl-problems-empty">{t('app.problems.empty')}</div>
                                    ) : dslErrors.map((error, index) => (
                                        <button type="button" className="dsl-problem" key={`${error.pos}-${index}`}
                                            onClick={() => dslEditorRef.current?.focusAt(error.pos, error.end)}>
                                            <span className="dsl-problem-location">{error.line}:{error.column}–{error.endLine}:{error.endColumn}</span>
                                            <span>{error.key ? t(error.key, error.params) : error.message}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>
                            {view === 'source' && <SourcePreview rows={rows}
                                highlight={dslError ? null : dslCellAt(dsl, sourceCursor, sourceSpans)}
                                renderSettings={renderSettings} onSettingsChange={setRenderSettings}
                                error={dslError !== null} onPick={(row, col) => {
                                    const span = sourceSpans.find(item => item.row === row && item.col === col);
                                    if (span) {
                                        setSelection({ row, col, path: [] });
                                        dslEditorRef.current?.focusAt(span.from, span.to);
                                    }
                                }} />}
                            {view === 'source' && renderSaveError && <Alert type="warning" title={t('app.render.saveError')} />}
                        </section>

                        <section className="col col-right" style={view === 'source' ? { display: 'none' } : undefined}>
                            {dictionaryPanel}
                        </section>
                    </main>

                    {view !== 'source' && <nav className="mobile-nav" aria-label={t('app.mobile.aria')}>
                        {([
                            ['editor', 'app.mobile.board'],
                            ['palette', 'app.mobile.palette'],
                            ['dictionary', 'app.mobile.dictionary'],
                        ] as const).map(([key, label]) => (
                            <button key={key} type="button" aria-pressed={mobilePanel === key}
                                onClick={() => setMobilePanel(key)}>{key === 'editor' ? <FormOutlined /> : key === 'palette' ? <AppstoreOutlined /> : <BookOutlined />} {t(label)}</button>
                        ))}
                    </nav>}
                    <Drawer title={t('app.drawer.title')} open={view === 'source' && sourceSidebarOpen}
                        onClose={() => { setSourceSidebarOpen(false); dslEditorRef.current?.focus(); }}
                        afterOpenChange={open => { if (open) document.querySelector<HTMLInputElement>('.source-lookup .ant-tabs-tabpane-active input')?.focus(); }} size={440} mask={false} destroyOnHidden={false}>
                        <div className="source-lookup" onDragStartCapture={event => event.preventDefault()}>
                            <Tabs activeKey={sourceSidebarTab} onChange={tab => {
                                setSourceSidebarTab(tab);
                                requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.source-lookup .ant-tabs-tabpane-active input')?.focus());
                            }} items={[
                                { key: 'palette', label: t('app.drawer.palette'), children: palettePanel },
                                { key: 'dictionary', label: t('app.drawer.dictionary'), children: dictionaryPanel },
                            ]} />
                        </div>
                    </Drawer>
                    <SourceCommands open={view === 'source' && sourceCommandMode !== null}
                        mode={sourceCommandMode ?? 'commands'} commands={sourceCommands} notes={notes}
                        onClose={() => setSourceCommandMode(null)}
                        onInsert={text => { setSourceCommandMode(null); dslEditorRef.current?.insertText(text); }}
                        onInspect={word => { setSourceCommandMode(null); setDrawerWord(word); }} />
                    <WordDrawer
                        word={drawerWord}
                        onClose={() => setDrawerWord(null)}
                        onUse={(word) => {
                            useWord(word);
                            setMobilePanel('editor');
                            setDrawerWord(null);
                        }}
                        onExpand={(word) => {
                            expandWord(word);
                            setMobilePanel('editor');
                            setDrawerWord(null);
                        }}
                        onOpen={setDrawerWord}
                    />
                    <Modal title={t('app.share.title')} open={shareOpen} onCancel={() => setShareOpen(false)}
                        okText={t('app.share.paste')} cancelText={t('common.cancel')} onOk={pasteSpoilerDsl}>
                        <p>{t('app.share.hint')}</p>
                        <Input.TextArea aria-label={t('app.share.aria')} value={shareText}
                            onChange={(event) => { setShareText(event.target.value); setShareError(null); }}
                            autoSize={{ minRows: 4, maxRows: 10 }} spellCheck={false} />
                        {shareError !== null ? <Alert type="error" title={shareError} style={{ marginTop: 8 }} /> : null}
                    </Modal>
                    <MessageLibrary open={libraryOpen} messages={messages} activeId={activeMessageId}
                        error={messageError ?? messageLibrary.error}
                        onClose={() => setLibraryOpen(false)} onOpen={openMessage} onNew={newMessage}
                        onGenerate={() => { setLibraryOpen(false); setArticleGeneratorOpen(true); }}
                        onDelete={id => {
                            if (persistMessages(messages.filter(item => item.id !== id)) && id === activeMessageId) newMessage();
                        }}
                        onImport={incoming => { persistMessages([...messages, ...incoming]); }} />
                    <DictionaryArticleGenerator open={articleGeneratorOpen} onClose={() => setArticleGeneratorOpen(false)}
                        initialDsl={selectedNode && selectedNode.kind !== 'blank' ? nodeToDsl(selectedNode) : null} notes={notes}
                        onGenerate={content => {
                            const nextRows = rowsFromDsl(content);
                            pushHistory({ rows, clip });
                            applySnapshot(nextRows);
                            setDsl(content);
                            setSelection({ row: 0, col: 0, path: [] });
                            setMobilePanel('editor');
                        }}
                        onSaveAs={content => {
                            const now = new Date().toISOString();
                            const item: XingMessage = { id: crypto.randomUUID(), dsl: content, createdAt: now, updatedAt: now };
                            if (persistMessages([...messages, item])) openMessage(item);
                        }} />
                    <UnitConverter open={unitsOpen} onClose={() => setUnitsOpen(false)} />
                    <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
                    <Changelog open={changelogOpen} onClose={() => setChangelogOpen(false)} />
                    <HandwritingSearch
                        notedGlyphs={notedGlyphs}
                        onUseGlyph={useGlyph}
                        open={hwOpen}
                        onClose={() => setHwOpen(false)}
                        index={index}
                        onUse={(word) => { useWord(word); setMobilePanel('editor'); }}
                    />
                </div>
            </AntApp>
        </ConfigProvider>
        </DictionaryArticleNavigationContext.Provider>
        </DictionaryArticlesContext.Provider>
    );
}

function wrapWith(node: EditorNode, key: string): EditorNode {
    if (key === 'exp') return { kind: 'exp', a: node, power: 1 };
    const [kind, op] = key.split(':');
    if (kind === 'bin') return { kind: 'bin', op: op as BinOp, a: node, b: { kind: 'empty' } };
    return { kind: 'un', op: op as never, a: node };
}

void MODIFIER_FLAGS;
