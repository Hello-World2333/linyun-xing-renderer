import { useMemo } from 'react';
import type { CSSProperties } from 'react';
import type { Shape } from '../xing/geometry';
import { shapeToPath } from '../xing/render';
import { dictionary } from '../data';

export interface GlyphProps {
    shape: Shape | null | undefined;
    size?: number;
    stroke?: string;
    background?: string;
    strokeWidth?: number;
    style?: CSSProperties;
    className?: string;
}

export function Glyph({
    shape,
    size = 96,
    stroke = '#FFE6B3',
    background,
    strokeWidth = 0.086,
    style,
    className,
}: GlyphProps) {
    const path = useMemo(() => (shape ? shapeToPath(shape) : ''), [shape]);
    const hasBackground = background !== undefined && background !== 'transparent';

    return (
        <svg
            width={size}
            height={size}
            viewBox="-1.1 -1.1 2.2 2.2"
            className={className}
            style={{ display: 'block', ...style }}
            aria-hidden
        >
            {hasBackground ? (
                <rect x={-1.1} y={-1.1} width={2.2} height={2.2} fill={background} />
            ) : null}
            {path ? (
                <path
                    d={path}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
            ) : null}
        </svg>
    );
}

/** 直接按词条渲染。 */
export function WordGlyph({
    word,
    size = 40,
    ...rest
}: { word: string } & Omit<GlyphProps, 'shape'>) {
    const shape = useMemo(() => {
        try {
            return dictionary.shape(word);
        } catch {
            return null;
        }
    }, [word]);

    return <Glyph shape={shape} size={size} {...rest} />;
}
