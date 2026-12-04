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

export interface SentenceOptions {
    /** 每格边长（px）。 */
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
 * 行距按游戏本体：纵向步进是横向的 1.5 倍，所以行与行之间留 0.5 个格子的空白。
 */
export function sentenceToSvg(rows: Shape[][], options: SentenceOptions = {}): string {
    const cell = options.cell ?? 256;
    const padding = options.padding ?? 24;
    const lineSpacing = options.lineSpacing ?? 1.5;
    const stroke = options.stroke ?? '#FFE6B3';
    const background = options.background ?? '#000000';
    const strokeWidth = options.strokeWidth ?? 0.086;

    const columns = Math.max(1, ...rows.map((row) => row.length));
    const width = padding * 2 + columns * cell;
    const rowStep = cell * lineSpacing;
    const height = padding * 2 + (rows.length - 1) * rowStep + cell;
    const scale = cell / 2.2;

    const parts: string[] = [];
    rows.forEach((row, rowIndex) => {
        row.forEach((shape, columnIndex) => {
            if (shape.length === 0) return;
            const x = padding + columnIndex * cell + cell / 2;
            const y = padding + rowIndex * rowStep + cell / 2;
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
