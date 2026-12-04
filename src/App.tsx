import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    Alert,
    App as AntApp,
    Button,
    ConfigProvider,
    Input,
    Segmented,
    Space,
    Tag,
    Tooltip,
    Typography,
    theme,
} from 'antd';
import {
    CopyOutlined,
    DownloadOutlined,
    QuestionCircleOutlined,
    ReloadOutlined,
} from '@ant-design/icons';
import { dictionary, WORDS } from './data';
import {
    DslError,
    evalNode,
    isSingleGlyph,
    nodesToDsl,
    nodeFromWord,
    nodeKey,
    parseDsl,
    type Node,
} from './xing/dsl';
import { evalEditor, fromNode, toNode, updateAt, type EditorNode } from './xing/editor';
import { normalize } from './xing/geometry';
import { makeSignature, similarity, type Signature } from './xing/signature';
import { shapeToSvg } from './xing/render';
import { Glyph, WordGlyph } from './components/Glyph';
import { SentencePreview } from './components/SentencePreview';
import { Palette } from './components/Palette';
import { Composer } from './components/Composer';
import { DictionaryPanel, HelpDrawer, WordDrawer, type MatchResult } from './components/Dictionary';

const { Text } = Typography;

const DEFAULT_DSL = 'ud(person think)';

const THEMES = {
    ink: { bg: '#0d0d10', fg: '#FFE6B3', label: '墨纸' },
    paper: { bg: '#f6f0e2', fg: '#1b1b1b', label: '白纸' },
} as const;

type ThemeName = keyof typeof THEMES;

export default function App() {
    const [dsl, setDsl] = useState(DEFAULT_DSL);
    const [pendingTree, setPendingTree] = useState<EditorNode | null>(null);
    const [themeName, setThemeName] = useState<ThemeName>('ink');
    const [recent, setRecent] = useState<string[]>([]);
    const [drawerWord, setDrawerWord] = useState<string | null>(null);
    const [helpOpen, setHelpOpen] = useState(false);
    const [index, setIndex] = useState<Map<string, Signature> | null>(null);
    const [progress, setProgress] = useState(0);

    /* ---------- 字形索引（用于相似度匹配） ---------- */
    useEffect(() => {
        let cancelled = false;
        const map = new Map<string, Signature>();
        let cursor = 0;

        const step = () => {
            const end = Math.min(cursor + 90, WORDS.length);
            for (; cursor < end; cursor += 1) {
                const entry = WORDS[cursor];
                try {
                    map.set(entry.word, makeSignature(dictionary.shape(entry.word)));
                } catch {
                    /* 个别词数据异常时跳过 */
                }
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

    /* ---------- DSL 解析 ---------- */
    const parsed = useMemo(() => {
        try {
            return { ok: true as const, nodes: parseDsl(dsl, dictionary) };
        } catch (error) {
            const dslError =
                error instanceof DslError ? error : new DslError(String(error));
            return { ok: false as const, error: dslError };
        }
    }, [dsl]);

    const tree = useMemo<EditorNode | null>(() => {
        if (pendingTree !== null) return pendingTree;
        if (parsed.ok && isSingleGlyph(parsed.nodes)) return fromNode(parsed.nodes[0]);
        return null;
    }, [pendingTree, parsed]);

    const completeNode = useMemo<Node | null>(() => {
        if (pendingTree !== null) return toNode(pendingTree);
        if (parsed.ok && isSingleGlyph(parsed.nodes)) return parsed.nodes[0];
        return null;
    }, [pendingTree, parsed]);

    const currentShape = useMemo(() => {
        if (pendingTree !== null) return evalEditor(pendingTree, dictionary);
        if (completeNode !== null) {
            try {
                return evalNode(completeNode, dictionary);
            } catch {
                return null;
            }
        }
        return null;
    }, [pendingTree, completeNode]);

    /* ---------- 字典匹配 ---------- */
    const match = useMemo<MatchResult | null>(() => {
        if (index === null || currentShape === null || completeNode === null) return null;

        let signature: Signature;
        try {
            signature = makeSignature(currentShape);
        } catch {
            return null;
        }

        const scored: { entry: (typeof WORDS)[number]; score: number }[] = [];
        for (const [word, sig] of index) {
            const score = similarity(signature, sig);
            if (score > 0.45) {
                const entry = dictionary.get(word);
                if (entry) scored.push({ entry, score });
            }
        }
        scored.sort((a, b) => b.score - a.score);

        const exact = scored.filter((item) => item.score >= 0.995).map((item) => item.entry);
        const exactWords = new Set(exact.map((entry) => entry.word));

        const key = nodeKey(completeNode);
        const structural = WORDS.filter(
            (entry) =>
                !exactWords.has(entry.word) &&
                (dictionary.key(entry.word) === key ||
                    (completeNode.kind === 'word' && completeNode.word === entry.word)),
        );

        const structuralWords = new Set(structural.map((entry) => entry.word));
        const similar = scored
            .filter((item) => !exactWords.has(item.entry.word) && !structuralWords.has(item.entry.word))
            .slice(0, 8);

        return { exact, structural, similar };
    }, [index, currentShape, completeNode]);

    /* ---------- 操作 ---------- */
    const remember = useCallback((word: string) => {
        setRecent((current) => [word, ...current.filter((item) => item !== word)].slice(0, 16));
    }, []);

    const useWord = useCallback(
        (word: string) => {
            setDsl(word);
            setPendingTree(null);
            remember(word);
        },
        [remember],
    );

    const expandWord = useCallback(
        (word: string) => {
            const node = nodeFromWord(word, dictionary);
            setPendingTree(fromNode(node));
            setDsl(nodesToDsl([node]));
            remember(word);
        },
        [remember],
    );

    const handlePaletteSelect = useCallback(
        (word: string) => {
            setDrawerWord(word);
        },
        [],
    );

    const handleTreeEdit = useCallback(
        (path: number[], update: (node: EditorNode) => EditorNode) => {
            if (tree === null) return;
            const next = updateAt(tree, path, update);
            setPendingTree(next);
            const node = toNode(next);
            if (node !== null) setDsl(nodesToDsl([node]));
        },
        [tree],
    );

    const handleDslChange = useCallback((value: string) => {
        setDsl(value);
        setPendingTree(null);
    }, []);

    const randomWord = useCallback(() => {
        const entry = WORDS[Math.floor(Math.random() * WORDS.length)];
        if (entry) useWord(entry.word);
    }, [useWord]);

    const copyDsl = useCallback(() => {
        void navigator.clipboard?.writeText(dsl);
    }, [dsl]);

    const exportSvg = useCallback(() => {
        if (currentShape === null) return;
        const palette = THEMES[themeName];
        const svg = shapeToSvg(normalize(currentShape), {
            stroke: palette.fg,
            background: palette.bg,
        });
        const blob = new Blob([svg], { type: 'image/svg+xml' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'xing.svg';
        link.click();
        URL.revokeObjectURL(url);
    }, [currentShape, themeName]);

    const palette = THEMES[themeName];
    const previewShape = currentShape === null ? null : normalize(currentShape);
    const single = parsed.ok && isSingleGlyph(parsed.nodes) ? parsed.nodes[0] : null;

    return (
        <ConfigProvider
            theme={{
                algorithm: theme.darkAlgorithm,
                token: {
                    colorPrimary: '#d9b36c',
                    colorBgBase: '#0f0f12',
                    borderRadius: 8,
                    fontFamily:
                        '-apple-system, "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif',
                },
            }}
        >
            <AntApp>
                <div className="app">
                    <header className="app-header">
                        <div>
                            <div className="app-title">林芸的兴语渲染器</div>
                            <div className="app-subtitle">
                                拖拽拼字 · DSL 实时渲染 · 字形查字典（{WORDS.length} 词）
                            </div>
                        </div>
                        <Space>
                            <Tooltip title="支持哪些写法？">
                                <Button
                                    icon={<QuestionCircleOutlined />}
                                    onClick={() => setHelpOpen(true)}
                                >
                                    DSL 说明
                                </Button>
                            </Tooltip>
                            <Button icon={<ReloadOutlined />} onClick={randomWord}>
                                随机一字
                            </Button>
                        </Space>
                    </header>

                    <main className="app-grid">
                        <section className="col col-left">
                            <Palette recent={recent} onSelect={handlePaletteSelect} onUse={useWord} />
                        </section>

                        <section className="col col-center">
                            <div className="panel preview-panel">
                                <div className="panel-title">
                                    <span>预览</span>
                                    <Space>
                                        <Segmented
                                            size="small"
                                            value={themeName}
                                            onChange={(value) => setThemeName(value as ThemeName)}
                                            options={[
                                                { label: '墨纸', value: 'ink' },
                                                { label: '白纸', value: 'paper' },
                                            ]}
                                        />
                                        <Button size="small" icon={<CopyOutlined />} onClick={copyDsl}>
                                            复制 DSL
                                        </Button>
                                        <Button
                                            size="small"
                                            icon={<DownloadOutlined />}
                                            onClick={exportSvg}
                                            disabled={previewShape === null}
                                        >
                                            导出 SVG
                                        </Button>
                                    </Space>
                                </div>

                                <div
                                    className="preview-stage"
                                    style={{ background: palette.bg }}
                                >
                                    {previewShape !== null ? (
                                        <Glyph shape={previewShape} size={300} stroke={palette.fg} />
                                    ) : parsed.ok && parsed.nodes.length > 1 ? (
                                        <SentencePreview
                                            nodes={parsed.nodes}
                                            cell={104}
                                            stroke={palette.fg}
                                        />
                                    ) : (
                                        <Text style={{ color: palette.fg, opacity: 0.6 }}>
                                            {parsed.ok ? '没有可渲染的内容' : 'DSL 有语法错误'}
                                        </Text>
                                    )}
                                </div>

                                <div className="preview-foot">
                                    {single !== null && single.kind === 'word' ? (
                                        <Space size={8}>
                                            <WordGlyph word={single.word} size={22} />
                                            <Text type="secondary">
                                                {dictionary.get(single.word)?.zh ?? single.word}
                                            </Text>
                                        </Space>
                                    ) : (
                                        <Text type="secondary" style={{ fontSize: 12 }}>
                                            {previewShape === null
                                                ? '—'
                                                : '这是拼出来的字形，右侧可以查它对应哪个词'}
                                        </Text>
                                    )}
                                </div>
                            </div>

                            <div className="panel">
                                <div className="panel-title">
                                    <span>DSL</span>
                                    {parsed.ok ? (
                                        <Tag color="green">语法正确</Tag>
                                    ) : (
                                        <Tag color="red">语法错误</Tag>
                                    )}
                                </div>
                                <Input.TextArea
                                    value={dsl}
                                    onChange={(event) => handleDslChange(event.target.value)}
                                    autoSize={{ minRows: 2, maxRows: 5 }}
                                    spellCheck={false}
                                    style={{ fontFamily: 'ui-monospace, monospace', fontSize: 13 }}
                                />
                                {!parsed.ok ? (
                                    <Alert
                                        style={{ marginTop: 8 }}
                                        type="error"
                                        showIcon
                                        message={parsed.error.message}
                                        description={
                                            parsed.error.pos > 0
                                                ? `大致位置：第 ${parsed.error.pos + 1} 个字符附近`
                                                : undefined
                                        }
                                    />
                                ) : (
                                    <Text type="secondary" style={{ fontSize: 12 }}>
                                        语法和渲染器一致：空格分隔参数，例如{' '}
                                        <Text code>ud(person think)</Text>
                                    </Text>
                                )}
                            </div>

                            <div className="panel">
                                <div className="panel-title">
                                    <span>拼字台</span>
                                    <Text type="secondary" style={{ fontSize: 12 }}>
                                        从左边拖字到节点上，或用节点里的「包一层」
                                    </Text>
                                </div>
                                <Composer tree={tree} onEdit={handleTreeEdit} />
                            </div>
                        </section>

                        <section className="col col-right">
                            <DictionaryPanel
                                match={match}
                                ready={index !== null}
                                onOpen={setDrawerWord}
                                onUse={(word) => {
                                    useWord(word);
                                    setDrawerWord(null);
                                }}
                            />
                            {index === null ? (
                                <Text type="secondary" style={{ fontSize: 12 }}>
                                    索引建立中 {Math.round(progress * 100)}%
                                </Text>
                            ) : null}
                        </section>
                    </main>

                    <WordDrawer
                        word={drawerWord}
                        onClose={() => setDrawerWord(null)}
                        onUse={(word) => {
                            useWord(word);
                            setDrawerWord(null);
                        }}
                        onExpand={(word) => {
                            expandWord(word);
                            setDrawerWord(null);
                        }}
                        onOpen={setDrawerWord}
                    />
                    <HelpDrawer open={helpOpen} onClose={() => setHelpOpen(false)} />
                </div>
            </AntApp>
        </ConfigProvider>
    );
}
