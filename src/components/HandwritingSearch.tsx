import { useMemo, useRef, useState } from 'react';
import { Button, Empty, Modal, Progress, Space, Typography } from 'antd';
import { DeleteOutlined, SearchOutlined } from '@ant-design/icons';
import { WORDS } from '../data';
import { makeSignature, similarity, type Signature } from '../xing/signature';
import type { Vec2 } from '../xing/geometry';
import { WordGlyph } from './Glyph';

const { Text } = Typography;

const SIZE = 300;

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
            .filter((stroke) => stroke.length > 0)
            .map((stroke) =>
                stroke.map(([x, y]) => [x / (SIZE / 2) - 1, 1 - y / (SIZE / 2)] as Vec2),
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
            const score = similarity(signature, sig);
            if (score > 0.25) scored.push({ word: entry.word, zh: entry.zh, score });
        }
        scored.sort((a, b) => b.score - a.score);
        setHits(scored.slice(0, 8));
    };

    const path = useMemo(() => {
        const all = drawing === null ? strokes : [...strokes, drawing];
        return all
            .map((stroke) =>
                stroke
                    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`)
                    .join(' '),
            )
            .join(' ');
    }, [strokes, drawing]);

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
                    d={path}
                    fill="none"
                    stroke="#FFE6B3"
                    strokeWidth={4}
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
