import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Empty, Modal, Progress, Space, Typography } from 'antd';
import { DeleteOutlined, SearchOutlined } from '@ant-design/icons';
import { WORDS } from '../data';
import { makeSignature, similarityHandwriting, type Signature } from '../xing/signature';
import type { Vec2 } from '../xing/geometry';
import { WordGlyph } from './Glyph';

const { Text } = Typography;

const SIZE = 300;

/** 一笔就是一条直线段：方向吸附到 8 个方向，长度取投影。拐角请分成多笔。 */
function snapTo8(stroke: Vec2[]): Vec2[] {
    if (stroke.length < 2) return stroke;
    const start = stroke[0];
    const end = stroke[stroke.length - 1];
    const dx = end[0] - start[0];
    const dy = end[1] - start[1];
    if (Math.hypot(dx, dy) < 4) return [start];

    const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
    const ux = Math.cos(angle);
    const uy = Math.sin(angle);
    const projected = dx * ux + dy * uy;

    return [start, [start[0] + ux * projected, start[1] + uy * projected]];
}

/** 实时预览和最终结果用同一套吸附，所见即所得。 */
const liveSegment = (start: Vec2, current: Vec2): Vec2[] => snapTo8([start, current]);

interface Hit {
    word: string;
    zh: string;
    score: number;
}

interface Props {
    open: boolean;
    onClose: () => void;
    index: Map<string, Signature> | null;
    onUse: (word: string) => void;
}

/** 手写搜索：在纸上写一个兴语字，按字形相似度找字典里最接近的词。 */
export function HandwritingSearch({ open, onClose, index, onUse }: Props) {
    const [strokes, setStrokes] = useState<Vec2[][]>([]);
    const [drawing, setDrawing] = useState<Vec2[] | null>(null);
    // pointerup 时 state 可能还没刷新，用 ref 存一份最新的当前笔画
    const drawingRef = useRef<Vec2[] | null>(null);
    const [hits, setHits] = useState<Hit[] | null>(null);
    const svgRef = useRef<SVGSVGElement>(null);

    const activePointerRef = useRef<number | null>(null);

    const toLocal = (event: React.PointerEvent<SVGSVGElement>): Vec2 => {
        const svg = event.currentTarget;
        const matrix = svg.getScreenCTM();
        if (matrix === null) return [0, 0];
        const point = svg.createSVGPoint();
        point.x = event.clientX;
        point.y = event.clientY;
        const local = point.matrixTransform(matrix.inverse());
        return [Math.max(0, Math.min(SIZE, local.x)), Math.max(0, Math.min(SIZE, local.y))];
    };

    const cancelDrawing = useCallback(() => {
        const pointerId = activePointerRef.current;
        activePointerRef.current = null;
        drawingRef.current = null;
        document.body.classList.remove('hw-drawing');
        const svg = svgRef.current;
        if (pointerId !== null && svg?.hasPointerCapture(pointerId)) {
            svg.releasePointerCapture(pointerId);
        }
        setDrawing(null);
    }, []);

    const reset = () => {
        cancelDrawing();
        setStrokes([]);
        setHits(null);
    };

    const close = () => {
        cancelDrawing();
        onClose();
    };

    // 打开、关闭和卸载时都释放捕获，避免拖动状态残留到下一次会话。
    useEffect(() => {
        cancelDrawing();
        setStrokes([]);
        setHits(null);
        return cancelDrawing;
    }, [open, cancelDrawing]);

    const finish = (all: Vec2[][]) => {
        if (!all.some((stroke) => snapTo8(stroke).length > 1) || index === null) {
            setHits([]);
            return;
        }
        // 像素坐标 -> 以中心为原点、y 向上的 [-1,1]
        const shape = all
            .filter((stroke) => stroke.length > 1)
            .map((stroke) =>
                snapTo8(stroke).map(
                    ([x, y]) => [x / (SIZE / 2) - 1, 1 - y / (SIZE / 2)] as Vec2,
                ),
            );
        let signature: Signature;
        try {
            signature = makeSignature(shape);
        } catch {
            setHits([]);
            return;
        }
        const scored: Hit[] = [];
        for (const entry of WORDS) {
            const sig = index.get(entry.word);
            if (sig === undefined) continue;
            const score = similarityHandwriting(signature, sig);
            if (score > 0.25) scored.push({ word: entry.word, zh: entry.zh, score });
        }
        scored.sort((a, b) => b.score - a.score);
        setHits(scored.slice(0, 8));
    };

    const toPath = (all: Vec2[][]): string =>
        all
            .filter((stroke) => stroke.length > 0)
            .map((stroke) =>
                stroke
                    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`)
                    .join(' '),
            )
            .join(' ');

    // 已完成的笔画：吸附后的形状
    const donePath = useMemo(() => toPath(strokes.map(snapTo8)), [strokes]);
    // 正在画的这一笔：实时从起点吸到当前点
    const livePath = useMemo(() => {
        if (drawing === null || drawing.length === 0) return '';
        return toPath([liveSegment(drawing[0], drawing[drawing.length - 1])]);
    }, [drawing]);

    return (
        <Modal
            open={open}
            onCancel={close}
            footer={null}
            width="min(760px, calc(100vw - 24px))"
            className="hw-modal"
            title="手写搜索"
            styles={{ body: { maxHeight: '75dvh', overflowY: 'auto' } }}
        >
            <Text type="secondary" style={{ fontSize: 12 }}>
                用手指、鼠标或触控笔在这里写一个兴语字：每一笔都会吸附成横/竖/45° 直线，拐角请分成多笔画。
            </Text>

            <svg
                ref={svgRef}
                className="hw-pad"
                width={SIZE}
                height={SIZE}
                viewBox={`0 0 ${SIZE} ${SIZE}`}
                aria-label="手写字形画板"
                style={{
                    display: 'block',
                    width: '100%',
                    maxWidth: SIZE,
                    height: 'auto',
                    aspectRatio: '1',
                    boxSizing: 'border-box',
                    marginTop: 10,
                    background: '#0d0d10',
                    border: '1px solid #2b2b35',
                    borderRadius: 12,
                    touchAction: 'none',
                    cursor: 'crosshair',
                }}
                onPointerDown={(event) => {
                    if (!open || !event.isPrimary || event.button !== 0 || activePointerRef.current !== null) return;
                    event.preventDefault();
                    activePointerRef.current = event.pointerId;
                    event.currentTarget.setPointerCapture(event.pointerId);
                    document.body.classList.add('hw-drawing');
                    const first = [toLocal(event)];
                    drawingRef.current = first;
                    setDrawing(first);
                }}
                onPointerMove={(event) => {
                    if (event.pointerId !== activePointerRef.current) return;
                    const current = drawingRef.current;
                    if (current === null) return;
                    const next = [current[0], toLocal(event)];
                    drawingRef.current = next;
                    setDrawing(next);
                }}
                onPointerUp={(event) => {
                    if (event.pointerId !== activePointerRef.current) return;
                    const current = drawingRef.current;
                    const completed = current === null ? null : [current[0], toLocal(event)];
                    cancelDrawing();
                    if (completed === null || snapTo8(completed).length < 2) return;
                    const next = [...strokes, completed];
                    setStrokes(next);
                    finish(next);
                }}
                onPointerCancel={(event) => {
                    if (event.pointerId === activePointerRef.current) cancelDrawing();
                }}
                onLostPointerCapture={(event) => {
                    if (event.pointerId === activePointerRef.current) cancelDrawing();
                }}
            >
                <path
                    d={donePath}
                    fill="none"
                    stroke="#FFE6B3"
                    strokeWidth={3.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
                <path
                    d={livePath}
                    fill="none"
                    stroke="#FFE6B3"
                    strokeWidth={3.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
            </svg>

            <Space wrap className="hw-actions" style={{ marginTop: 10 }}>
                <Button icon={<SearchOutlined />} disabled={drawing !== null || index === null} onClick={() => finish(strokes)}>
                    搜索
                </Button>
                <Button
                    disabled={strokes.length === 0 && drawing === null}
                    onClick={() => {
                        const wasDrawing = drawingRef.current !== null;
                        cancelDrawing();
                        const next = wasDrawing ? strokes : strokes.slice(0, -1);
                        setStrokes(next);
                        if (next.length === 0) setHits(null);
                        else finish(next);
                    }}
                >
                    撤销一笔
                </Button>
                <Button icon={<DeleteOutlined />} onClick={reset}>
                    清除
                </Button>
            </Space>

            <div className="hw-results">
                {hits === null ? null : hits.length === 0 ? (
                    <Empty
                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                        description="没找到相近的字，多写几笔或换个写法"
                    />
                ) : (
                    hits.map((hit) => (
                        <div
                            className="hw-card"
                            key={hit.word}
                            onClick={() => {
                                onUse(hit.word);
                                close();
                            }}
                        >
                            <WordGlyph word={hit.word} size={64} background="#0d0d10" />
                            <div className="hw-zh">{hit.zh}</div>
                            <div className="hw-en">{hit.word}</div>
                            <Progress
                                percent={Math.round(hit.score * 100)}
                                size="small"
                                showInfo={false}
                                strokeColor={hit.score > 0.8 ? '#95de64' : '#d9b36c'}
                            />
                        </div>
                    ))
                )}
            </div>
        </Modal>
    );
}
