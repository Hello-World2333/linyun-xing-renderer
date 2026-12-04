import { useMemo, useRef, useState } from 'react';
import { Button, Empty, Modal, Progress, Space, Typography } from 'antd';
import { DeleteOutlined, SearchOutlined } from '@ant-design/icons';
import { WORDS } from '../data';
import { makeSignature, similarityShifted, type Signature } from '../xing/signature';
import type { Vec2 } from '../xing/geometry';
import { WordGlyph } from './Glyph';

const { Text } = Typography;

const SIZE = 300;

/** Ramer–Douglas–Peucker 简化，先把抖动去掉。 */
function simplify(points: Vec2[], epsilon: number): Vec2[] {
    if (points.length < 3) return points;
    const [x0, y0] = points[0];
    const [x1, y1] = points[points.length - 1];
    const dx = x1 - x0;
    const dy = y1 - y0;
    const length = Math.hypot(dx, dy) || 1;

    let maxDistance = 0;
    let index = 0;
    for (let i = 1; i < points.length - 1; i += 1) {
        const distance =
            Math.abs((points[i][0] - x0) * dy - (points[i][1] - y0) * dx) / length;
        if (distance > maxDistance) {
            maxDistance = distance;
            index = i;
        }
    }

    if (maxDistance <= epsilon) return [points[0], points[points.length - 1]];
    const left = simplify(points.slice(0, index + 1), epsilon);
    const right = simplify(points.slice(index), epsilon);
    return [...left.slice(0, -1), ...right];
}

/** 把一笔折线吸附到 8 个方向（兴语的字都是横竖斜直线段）。 */
function snapTo8(stroke: Vec2[]): Vec2[] {
    // 首尾几乎重合的一笔（画了个闭环）要从中点劈成两半再简化，
    // 否则 RDP 会拿一条长度≈0 的弦去算距离，把整个形状压扁。
    let simplified: Vec2[];
    const [sx, sy] = stroke[0];
    const [ex, ey] = stroke[stroke.length - 1];
    if (Math.hypot(ex - sx, ey - sy) < 16 && stroke.length > 8) {
        let far = 0;
        let farDistance = -1;
        stroke.forEach(([x, y], index) => {
            const d = Math.hypot(x - sx, y - sy);
            if (d > farDistance) {
                farDistance = d;
                far = index;
            }
        });
        const firstHalf = simplify(stroke.slice(0, far + 1), 9);
        const secondHalf = simplify(stroke.slice(far), 9);
        simplified = [...firstHalf, ...secondHalf.slice(1)];
    } else {
        simplified = simplify(stroke, 9);
    }
    if (simplified.length < 2) return stroke;

    const out: Vec2[] = [simplified[0]];
    let [cx, cy] = simplified[0];

    for (let i = 1; i < simplified.length; i += 1) {
        const [x, y] = simplified[i];
        const dx = x - cx;
        const dy = y - cy;
        if (Math.hypot(dx, dy) < 6) continue;

        const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
        const ux = Math.cos(angle);
        const uy = Math.sin(angle);
        const projected = dx * ux + dy * uy;

        cx += ux * projected;
        cy += uy * projected;
        out.push([cx, cy]);
    }

    return out.length > 1 ? out : stroke;
}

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
    const [hits, setHits] = useState<Hit[] | null>(null);
    const svgRef = useRef<SVGSVGElement>(null);

    const toLocal = (event: React.PointerEvent): Vec2 => {
        const rect = svgRef.current?.getBoundingClientRect();
        if (rect === undefined) return [0, 0];
        return [event.clientX - rect.left, event.clientY - rect.top];
    };

    const reset = () => {
        setStrokes([]);
        setDrawing(null);
        setHits(null);
    };

    const finish = (all: Vec2[][]) => {
        const inkPoints = all.reduce((sum, stroke) => sum + stroke.length, 0);
        if (inkPoints < 6 || index === null) {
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
            const score = similarityShifted(signature, sig, 2);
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

    const rawPath = useMemo(
        () => toPath(drawing === null ? strokes : [...strokes, drawing]),
        [strokes, drawing],
    );
    // 吸附到 8 个方向之后画成亮色，让用户看到实际拿去匹配的形状
    const snappedPath = useMemo(() => toPath(strokes.map(snapTo8)), [strokes]);

    return (
        <Modal
            open={open}
            onCancel={onClose}
            footer={null}
            width={760}
            title="手写搜索"
            afterOpenChange={(value) => {
                if (value) reset();
            }}
        >
            <Text type="secondary" style={{ fontSize: 12 }}>
                用鼠标/触控笔在这里写一个兴语字，按形状相似度从 1419 个词里找最接近的。
            </Text>

            <svg
                ref={svgRef}
                className="hw-pad"
                width={SIZE}
                height={SIZE}
                style={{
                    display: 'block',
                    marginTop: 10,
                    background: '#0d0d10',
                    border: '1px solid #2b2b35',
                    borderRadius: 12,
                    touchAction: 'none',
                    cursor: 'crosshair',
                }}
                onPointerDown={(event) => {
                    event.currentTarget.setPointerCapture(event.pointerId);
                    setDrawing([toLocal(event)]);
                }}
                onPointerMove={(event) => {
                    if (drawing === null) return;
                    setDrawing([...drawing, toLocal(event)]);
                }}
                onPointerUp={() => {
                    if (drawing === null) return;
                    const next = [...strokes, drawing];
                    setStrokes(next);
                    setDrawing(null);
                    finish(next);
                }}
                onPointerLeave={() => {
                    if (drawing === null) return;
                    const next = [...strokes, drawing];
                    setStrokes(next);
                    setDrawing(null);
                    finish(next);
                }}
            >
                <path
                    d={rawPath}
                    fill="none"
                    stroke="rgba(255,230,179,0.25)"
                    strokeWidth={4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
                <path
                    d={snappedPath}
                    fill="none"
                    stroke="#FFE6B3"
                    strokeWidth={3.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
            </svg>

            <Space style={{ marginTop: 10 }}>
                <Button icon={<SearchOutlined />} onClick={() => finish(strokes)}>
                    搜索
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
                                onClose();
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
