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
    nodeFromWord,
    nodeKey,
    parseDsl,
    type Node,
} from './xing/dsl';
import {
    evalEditor,
    fromNode,
    sentenceFromNodes,
    sentenceToDsl,
    splitRows,
    toNode,
    updateAt,
    type EditorNode,
    type EditorSentence,
} from './xing/editor';
import { normalize, type Shape } from './xing/geometry';
import { makeSignature, similarity, type Signature } from './xing/signature';
import { shapeToSvg } from './xing/render';
import { Glyph } from './components/Glyph';
import { Palette } from './components/Palette';
import { Composer } from './components/Composer';
import { DictionaryPanel, HelpDrawer, WordDrawer, type MatchResult } from './components/Dictionary';

const { Text } = Typography;

const DEFAULT_DSL = 'ud(oi(head loop tiny) think)';

const THEMES = {
    ink: { bg: '#0d0d10', fg: '#FFE6B3' },
    paper: { bg: '#f6f0e2', fg: '#1b1b1b' },
} as const;

type ThemeName = keyof typeof THEMES;

function initialCells(): EditorSentence {
    try {
        return sentenceFromNodes(parseDsl(DEFAULT_DSL, dictionary));
    } catch {
        return [{ kind: 'empty' }];
    }
}

export default function App() {
    const [cells, setCells] = useState<EditorSentence>(initialCells);
    const [selected, setSelected] = useState(0);
    const [dsl, setDsl] = useState(DEFAULT_DSL);
    const [dslError, setDslError] = useState<DslError | null>(null);
    const [themeName, setThemeName] = useState<ThemeName>('ink');
    const [recent, setRecent] = useState<string[]>([]);
    const [drawerWord, setDrawerWord] = useState<string | null>(null);
    const [helpOpen, setHelpOpen] = useState(false);
    const [index, setIndex] = useState<Map<string, Signature> | null>(null);
    const [progress, setProgress] = useState(0);

    /* ---------- 字形索引 ---------- */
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
                    /* 跳过异常词 */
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

    /* ---------- 选中格子的字形与匹配 ---------- */
    const selectedCell = cells[selected] ?? null;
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

    const match = useMemo<MatchResult | null>(() => {
        if (index === null || selectedShape === null || selectedNode === null) return null;

        let signature: Signature;
        try {
            signature = makeSignature(selectedShape);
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

        const key = nodeKey(selectedNode);
        const structural = WORDS.filter(
            (entry) =>
                !exactWords.has(entry.word) &&
                (dictionary.key(entry.word) === key ||
                    (selectedNode.kind === 'word' && selectedNode.word === entry.word)),
        );

        const structuralWords = new Set(structural.map((entry) => entry.word));
        const similar = scored
            .filter(
                (item) => !exactWords.has(item.entry.word) && !structuralWords.has(item.entry.word),
            )
            .slice(0, 8);

        return { exact, structural, similar };
    }, [index, selectedShape, selectedNode]);

    /* ---------- 编辑 ---------- */
    const applyCells = useCallback((next: EditorSentence) => {
        setCells(next);
        setDsl(sentenceToDsl(next));
        setDslError(null);

        const glyphIndices = next
            .map((cell, cellIndex) => (cell.kind === 'line' ? -1 : cellIndex))
            .filter((cellIndex) => cellIndex >= 0);
        if (glyphIndices.length === 0) {
            setSelected(-1);
        } else if (!glyphIndices.includes(selected)) {
            setSelected(glyphIndices[glyphIndices.length - 1]);
        }
    }, [selected]);

    const handleDslChange = useCallback((value: string) => {
        setDsl(value);
        try {
            const nodes = parseDsl(value, dictionary);
            const next = sentenceFromNodes(nodes);
            setCells(next);
            setDslError(null);
            const glyphIndices = next
                .map((cell, cellIndex) => (cell.kind === 'line' ? -1 : cellIndex))
                .filter((cellIndex) => cellIndex >= 0);
            if (glyphIndices.length > 0 && !glyphIndices.includes(selected)) {
                setSelected(glyphIndices[0]);
            }
        } catch (error) {
            setDslError(error instanceof DslError ? error : new DslError(String(error)));
        }
    }, [selected]);

    const handleCellEdit = useCallback(
        (cellIndex: number, path: number[], update: (node: EditorNode) => EditorNode) => {
            const next = cells.map((cell, i) =>
                i === cellIndex ? updateAt(cell, path, update) : cell,
            );
            applyCells(next);
        },
        [cells, applyCells],
    );

    const remember = useCallback((word: string) => {
        setRecent((current) => [word, ...current.filter((item) => item !== word)].slice(0, 16));
    }, []);

    const useWord = useCallback(
        (word: string) => {
            const next = [...cells];
            if (selected >= 0 && selected < next.length && next[selected].kind !== 'line') {
                next[selected] = { kind: 'word', word };
            } else {
                next.push({ kind: 'word', word });
                setSelected(next.length - 1);
            }
            applyCells(next);
            remember(word);
        },
        [cells, selected, applyCells, remember],
    );

    const expandWord = useCallback(
        (word: string) => {
            const cell = fromNode(nodeFromWord(word, dictionary));
            const next = [...cells];
            if (selected >= 0 && selected < next.length && next[selected].kind !== 'line') {
                next[selected] = cell;
            } else {
                next.push(cell);
                setSelected(next.length - 1);
            }
            applyCells(next);
            remember(word);
        },
        [cells, selected, applyCells, remember],
    );

    const addCell = useCallback(() => {
        const next = [...cells, { kind: 'empty' } as EditorNode];
        setCells(next);
        setDsl(sentenceToDsl(next));
        setSelected(next.length - 1);
    }, [cells]);

    const addLine = useCallback(() => {
        const next = [...cells, { kind: 'line' } as EditorNode];
        setCells(next);
        setDsl(sentenceToDsl(next));
    }, [cells]);

    const removeCell = useCallback(() => {
        if (selected < 0) return;
        const next = cells.filter((_, i) => i !== selected);
        applyCells(next.length === 0 ? [{ kind: 'empty' }] : next);
    }, [cells, selected, applyCells]);

    const randomWord = useCallback(() => {
        const entry = WORDS[Math.floor(Math.random() * WORDS.length)];
        if (entry) useWord(entry.word);
    }, [useWord]);

    const copyDsl = useCallback(() => {
        void navigator.clipboard?.writeText(dsl);
    }, [dsl]);

    const exportSvg = useCallback(() => {
        if (selectedShape === null) return;
        const palette = THEMES[themeName];
        const svg = shapeToSvg(normalize(selectedShape), {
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
    }, [selectedShape, themeName]);

    const palette = THEMES[themeName];
    const rows = splitRows(cells);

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
                                拼字 · DSL · 逐字查字典（{WORDS.length} 词）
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
                            <Palette recent={recent} onSelect={setDrawerWord} onUse={useWord} />
                        </section>

                        <section className="col col-center">
                            <div className="panel preview-panel">
                                <div className="panel-title">
                                    <span>
                                        纸面
                                        {selected >= 0 ? (
                                            <Text type="secondary" style={{ fontSize: 12 }}>
                                                {' '}
                                                · 选中第 {selected + 1} 格
                                            </Text>
                                        ) : null}
                                    </span>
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
                                            disabled={selectedShape === null}
                                        >
                                            导出选中字
                                        </Button>
                                    </Space>
                                </div>

                                <div className="sentence-canvas" style={{ background: palette.bg }}>
                                    {rows.map((row, rowIndex) => (
                                        <div className="sentence-row" key={rowIndex}>
                                            {row.length === 0 ? (
                                                <span className="sentence-empty-row">（空行）</span>
                                            ) : (
                                                row.map(({ node, index: cellIndex }) => {
                                                    const shape =
                                                        node.kind === 'line'
                                                            ? null
                                                            : evalEditor(node, dictionary);
                                                    return (
                                                        <div
                                                            key={cellIndex}
                                                            className={`sentence-cell ${
                                                                cellIndex === selected
                                                                    ? 'sentence-cell-selected'
                                                                    : ''
                                                            }`}
                                                            onClick={() => setSelected(cellIndex)}
                                                            title={
                                                                selectedNode !== null &&
                                                                cellIndex === selected
                                                                    ? '当前选中'
                                                                    : '点击选中'
                                                            }
                                                        >
                                                            {shape !== null ? (
                                                                <Glyph
                                                                    shape={shape}
                                                                    size={124}
                                                                    stroke={palette.fg}
                                                                />
                                                            ) : (
                                                                <div
                                                                    className="sentence-blank"
                                                                    style={{ color: palette.fg }}
                                                                >
                                                                    空
                                                                </div>
                                                            )}
                                                        </div>
                                                    );
                                                })
                                            )}
                                        </div>
                                    ))}
                                </div>

                                <div className="preview-foot">
                                    <Text type="secondary" style={{ fontSize: 12 }}>
                                        点任意一格 → 右侧查这个字；拖函数到纸上、拖字到虚线空位就能继续写。
                                    </Text>
                                </div>
                            </div>

                            <div className="panel">
                                <div className="panel-title">
                                    <span>拼字台</span>
                                    <Text type="secondary" style={{ fontSize: 12 }}>
                                        函数拖到格子/节点上包一层，字拖进虚线空位
                                    </Text>
                                </div>
                                <Composer
                                    cells={cells}
                                    selected={selected}
                                    onSelect={setSelected}
                                    onEdit={handleCellEdit}
                                    onAddCell={addCell}
                                    onAddLine={addLine}
                                    onRemoveCell={removeCell}
                                />
                            </div>

                            <div className="panel">
                                <div className="panel-title">
                                    <span>DSL</span>
                                    {dslError === null ? (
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
                                {dslError !== null ? (
                                    <Alert
                                        style={{ marginTop: 8 }}
                                        type="error"
                                        showIcon
                                        title={dslError.message}
                                    />
                                ) : (
                                    <Text type="secondary" style={{ fontSize: 12 }}>
                                        空格分隔格子，<Text code>|</Text> 是空格子，
                                        <Text code>line()</Text> 换行。例：
                                        <Text code>ud(oi(head loop tiny) think)</Text>
                                    </Text>
                                )}
                            </div>
                        </section>

                        <section className="col col-right">
                            <DictionaryPanel
                                match={match}
                                ready={index !== null}
                                selected={selected}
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
