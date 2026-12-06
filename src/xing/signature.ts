import { bounds, type Shape } from './geometry';
import { localSimilarity, makeLocalSignature, type LocalSignature } from './handwriting';

export interface Signature {
    size: number;
    /** L2 归一化过的栅格。 */
    data: Float32Array;
    /** 宽高比（>1 为宽字）。 */
    aspect: number;
    /** 墨迹量，用来过滤空字形。 */
    ink: number;
    /** 宽、高分别归一化的辅助签名，只用于容忍有限的手写比例误差。 */
    flexible?: Signature;
    /** 局部形状描述，与栅格并存；旧签名仍可使用原匹配路径。 */
    local?: LocalSignature;
}

const DEFAULT_SIZE = 24;

/** 把字形栅格化成 N×N 的签名（按包围盒归一化，保留宽高比信息）。 */
export function makeSignature(shape: Shape, size = DEFAULT_SIZE): Signature {
    const signature = rasterizeSignature(shape, size, false);
    signature.flexible = rasterizeSignature(shape, size, true);
    signature.local = makeLocalSignature(shape);
    return signature;
}

function rasterizeSignature(shape: Shape, size: number, stretch: boolean): Signature {
    const box = bounds(shape);
    const width = box.maxX - box.minX;
    const height = box.maxY - box.minY;
    const longest = Math.max(width, height, 1e-6);
    const aspect = width / Math.max(height, 1e-6);

    const grid = new Float32Array(size * size);
    const cx = (box.minX + box.maxX) / 2;
    const cy = (box.minY + box.maxY) / 2;
    const scale = ((size - 1) * 0.88) / longest;
    // 零宽/零高笔画不拉伸；使用最长边作为退化轴的尺度。
    const scaleX = stretch && width > 1e-6 ? ((size - 1) * 0.88) / width : scale;
    const scaleY = stretch && height > 1e-6 ? ((size - 1) * 0.88) / height : scale;
    const mid = (size - 1) / 2;

    const plot = (x: number, y: number): void => {
        const u = Math.round((x - cx) * scaleX + mid);
        const v = Math.round((y - cy) * scaleY + mid);
        if (u < 0 || v < 0 || u >= size || v >= size) return;
        grid[v * size + u] += 1;
        // 轻微扩散，容忍像素级抖动
        grid[v * size + Math.min(size - 1, u + 1)] += 0.35;
        grid[v * size + Math.max(0, u - 1)] += 0.35;
        grid[Math.min(size - 1, v + 1) * size + u] += 0.35;
        grid[Math.max(0, v - 1) * size + u] += 0.35;
    };

    let ink = 0;

    for (const stroke of shape) {
        for (let i = 1; i < stroke.length; i += 1) {
            const [x0, y0] = stroke[i - 1];
            const [x1, y1] = stroke[i];
            const length = Math.hypot(x1 - x0, y1 - y0);
            const sampledLength = stretch
                ? Math.hypot((x1 - x0) * scaleX, (y1 - y0) * scaleY) / 0.88
                : length / longest * size;
            const steps = Math.max(2, Math.ceil(sampledLength * 2));
            for (let step = 0; step <= steps; step += 1) {
                const t = step / steps;
                plot(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
                ink += 1;
            }
        }
        if (stroke.length === 1) plot(stroke[0][0], stroke[0][1]);
    }

    // 3×3 模糊，减少采样噪声
    const blurred = new Float32Array(size * size);
    for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) {
            let sum = 0;
            for (let dy = -1; dy <= 1; dy += 1) {
                for (let dx = -1; dx <= 1; dx += 1) {
                    const nx = x + dx;
                    const ny = y + dy;
                    if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
                    sum += grid[ny * size + nx] * (dx === 0 && dy === 0 ? 1 : 0.5);
                }
            }
            blurred[y * size + x] = sum;
        }
    }

    let norm = 0;
    for (let i = 0; i < blurred.length; i += 1) norm += blurred[i] * blurred[i];
    norm = Math.sqrt(norm) || 1;
    for (let i = 0; i < blurred.length; i += 1) blurred[i] /= norm;

    return { size, data: blurred, aspect, ink };
}

/**
 * 允许整体平移 ±radius 像素的余弦相似度。
 * 手写的字和字典字形经常差一两像素，直接算余弦会低得离谱。
 */
export function similarityShifted(a: Signature, b: Signature, radius = 1): number {
    if (a.size !== b.size) return 0;
    const n = a.size;
    let best = 0;

    for (let dy = -radius; dy <= radius; dy += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
            let dot = 0;
            let normB = 0;
            for (let y = 0; y < n; y += 1) {
                const by = y + dy;
                if (by < 0 || by >= n) continue;
                for (let x = 0; x < n; x += 1) {
                    const bx = x + dx;
                    if (bx < 0 || bx >= n) continue;
                    const bv = b.data[by * n + bx];
                    dot += a.data[y * n + x] * bv;
                    normB += bv * bv;
                }
            }
            if (normB > 0) best = Math.max(best, dot / Math.sqrt(normB));
        }
    }

    return Math.max(0, Math.min(1, best));
}

/**
 * 新签名用局部线段的一对一匹配，允许部件的位置/尺寸误差，并保留相对结构。
 * 旧签名回退到等比/有限比例变形的栅格匹配，保持现有调用兼容。
 */
export function similarityHandwriting(a: Signature, b: Signature, radius = 2): number {
    if (a.local && b.local) return localSimilarity(a.local, b.local);
    const exact = similarityShifted(a, b, radius);
    if (!a.flexible || !b.flexible || a.aspect <= 0 || b.aspect <= 0) return exact;
    const aspectError = Math.abs(Math.log(a.aspect / b.aspect));
    if (aspectError > Math.log(2)) return exact;
    const flexible = similarityShifted(a.flexible, b.flexible, radius);
    const penalty = 0.06 + 0.12 * aspectError / Math.log(2);
    return Math.max(exact, flexible - penalty);
}

/** 余弦相似度，0~1。 */
export function similarity(a: Signature, b: Signature): number {
    if (a.size !== b.size) return 0;
    let dot = 0;
    for (let i = 0; i < a.data.length; i += 1) dot += a.data[i] * b.data[i];
    return Math.max(0, Math.min(1, dot));
}
