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
