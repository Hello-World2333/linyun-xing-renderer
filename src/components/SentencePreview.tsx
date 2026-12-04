import { useMemo } from 'react';
import type { Node } from '../xing/dsl';
import { evalNode } from '../xing/dsl';
import { normalize } from '../xing/geometry';
import { shapeToPath } from '../xing/render';
import { dictionary } from '../data';

interface Props {
    nodes: Node[];
    cell?: number;
    stroke?: string;
    background?: string;
}

/** 多字 DSL 的整句预览：每个表达式一格，`line()` 换行，`|` 占格空白。 */
export function SentencePreview({ nodes, cell = 84, stroke = '#FFE6B3', background }: Props) {
    const lines = useMemo(() => {
        const result: Node[][] = [[]];
        for (const node of nodes) {
            if (node.kind === 'line') result.push([]);
            else result[result.length - 1].push(node);
        }
        return result;
    }, [nodes]);

    const columns = Math.max(1, ...lines.map((line) => line.length));
    const width = columns * cell;
    const height = lines.length * cell;
    const scale = cell / 2.2;

    return (
        <svg
            width={width}
            height={height}
            viewBox={`0 0 ${width} ${height}`}
            style={{ display: 'block', maxWidth: '100%', height: 'auto' }}
        >
            {background !== undefined && background !== 'transparent' ? (
                <rect x={0} y={0} width={width} height={height} fill={background} />
            ) : null}
            {lines.map((line, row) =>
                line.map((node, column) => {
                    if (node.kind === 'blank') return null;

                    let path = '';
                    try {
                        path = shapeToPath(normalize(evalNode(node, dictionary)));
                    } catch {
                        return null;
                    }

                    const x = column * cell + cell / 2;
                    const y = row * cell + cell / 2;

                    return (
                        <g key={`${row}-${column}`} transform={`translate(${x} ${y}) scale(${scale} ${-scale})`}>
                            <path
                                d={path}
                                fill="none"
                                stroke={stroke}
                                strokeWidth={0.086}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                        </g>
                    );
                }),
            )}
        </svg>
    );
}
