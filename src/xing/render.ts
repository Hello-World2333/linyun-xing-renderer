import type { Shape } from './geometry';

/** 折线 -> SVG path（y 轴翻转成屏幕方向）。 */
export function shapeToPath(shape: Shape): string {
    const parts: string[] = [];

    for (const stroke of shape) {
        if (stroke.length === 0) continue;
        const [firstX, firstY] = stroke[0];
        parts.push(`M${round(firstX)} ${round(-firstY)}`);
        for (let i = 1; i < stroke.length; i += 1) {
            const [x, y] = stroke[i];
            parts.push(`L${round(x)} ${round(-y)}`);
        }
    }

    return parts.join(' ');
}

function round(value: number): string {
    const rounded = Math.round(value * 10000) / 10000;
    return Object.is(rounded, -0) ? '0' : String(rounded);
}

/** 把字形包成一张独立 SVG 文本（用于导出）。 */
export function shapeToSvg(
    shape: Shape,
    options: { size?: number; stroke?: string; background?: string; strokeWidth?: number } = {},
): string {
    const size = options.size ?? 512;
    const stroke = options.stroke ?? '#FFE6B3';
    const background = options.background ?? '#000000';
    const strokeWidth = options.strokeWidth ?? 0.086;
    const rect =
        background === 'transparent'
            ? ''
            : `<rect x="-1.1" y="-1.1" width="2.2" height="2.2" fill="${background}"/>`;

    return (
        `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="-1.1 -1.1 2.2 2.2">` +
        rect +
        `<path d="${shapeToPath(shape)}" fill="none" stroke="${stroke}" ` +
        `stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round"/>` +
        '</svg>'
    );
}

/** 游戏以 1 单位字格放置 0.8 单位字形；SVG 本身含 0.1 的坐标留白。 */
export const SENTENCE_GLYPH_RATIO = 0.8;
export const SENTENCE_INSET_RATIO = (1 / (1.1 * SENTENCE_GLYPH_RATIO) - 1) / 2;
/** 归一化路径缩放到 0.8 单位时，线宽为游戏的 0.05 单位。 */
export const SENTENCE_STROKE_WIDTH = 0.125;
export const SENTENCE_LINE_SPACING = 1.5;

/** cell 表示字形 SVG 边长；实际步进包含外围留白。预览和导出共用。 */
export function sentenceMetrics(cell: number, lineSpacing = SENTENCE_LINE_SPACING) {
    const inset = cell * SENTENCE_INSET_RATIO;
    return {
        inset,
        columnStep: cell + inset * 2,
        rowStep: (cell + inset * 2) * lineSpacing,
        lineGap: (cell + inset * 2) * (lineSpacing - 1),
    };
}

export interface SentenceOptions {
    /** 每个字形 SVG 的边长（px），不含格子外围留白。 */
    cell?: number;
    /** 外边距（px）。 */
    padding?: number;
    /** 行距倍数：游戏里横向步进 1.0、纵向步进 1.5。 */
    lineSpacing?: number;
    stroke?: string;
    background?: string;
    strokeWidth?: number;
}

/**
 * 把整句（每格一个已归一化的字形）拼成一张 SVG。
 * 字形坐标在 [-1.1,1.1] 的格子单元里，所以每格用 translate + scale(cell/2.2) 摆放。
 * 外围留白、字形大小和行距共用 sentenceMetrics，保持与 RenderView 一致。
 */
export function sentenceToSvg(rows: Shape[][], options: SentenceOptions = {}): string {
    const cell = options.cell ?? 256;
    const padding = options.padding ?? 24;
    const lineSpacing = options.lineSpacing ?? SENTENCE_LINE_SPACING;
    const stroke = options.stroke ?? '#FFE6B3';
    const background = options.background ?? '#000000';
    const strokeWidth = options.strokeWidth ?? SENTENCE_STROKE_WIDTH;

    const columns = Math.max(1, ...rows.map((row) => row.length));
    const { inset, columnStep, rowStep } = sentenceMetrics(cell, lineSpacing);
    const width = padding * 2 + columns * columnStep;
    const height = padding * 2 + (Math.max(1, rows.length) - 1) * rowStep + columnStep;
    const scale = cell / 2.2;

    const parts: string[] = [];
    rows.forEach((row, rowIndex) => {
        row.forEach((shape, columnIndex) => {
            if (shape.length === 0) return;
            const x = padding + columnIndex * columnStep + inset + cell / 2;
            const y = padding + rowIndex * rowStep + inset + cell / 2;
            parts.push(
                `<g transform="translate(${round(x)} ${round(y)}) scale(${round(scale)})">` +
                    `<path d="${shapeToPath(shape)}" fill="none" stroke="${stroke}" ` +
                    `stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round"/>` +
                    '</g>',
            );
        });
    });

    const rect =
        background === 'transparent'
            ? ''
            : `<rect x="0" y="0" width="${width}" height="${height}" fill="${background}"/>`;

    return (
        `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
        rect +
        parts.join('') +
        '</svg>'
    );
}
