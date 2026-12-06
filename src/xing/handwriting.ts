import { bounds, type Shape, type Vec2 } from './geometry';

/** Douglas–Peucker removes pointer jitter while preserving corners and closed paths. */
export function simplifyStroke(points: Vec2[], tolerance = 2): Vec2[] {
    if (points.length <= 2) return points.slice();
    const keep = new Uint8Array(points.length);
    keep[0] = keep[points.length - 1] = 1;
    const stack: [number, number][] = [[0, points.length - 1]];
    while (stack.length) {
        const [start, end] = stack.pop()!;
        const [ax, ay] = points[start];
        const dx = points[end][0] - ax, dy = points[end][1] - ay;
        const length2 = dx * dx + dy * dy;
        let farthest = -1, distance = tolerance * tolerance;
        for (let i = start + 1; i < end; i++) {
            const px = points[i][0] - ax, py = points[i][1] - ay;
            const t = length2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / length2)) : 0;
            const d = (px - t * dx) ** 2 + (py - t * dy) ** 2;
            if (d > distance) { distance = d; farthest = i; }
        }
        if (farthest >= 0) {
            keep[farthest] = 1;
            stack.push([start, farthest], [farthest, end]);
        }
    }
    return points.filter((_, i) => keep[i]);
}

interface Segment {
    x: number; y: number; length: number; ux: number; uy: number;
}
export interface LocalSignature { segments: Segment[]; aspect: number }

/** Straight pieces, rather than input strokes: lifting the pen at a corner changes nothing. */
export function makeLocalSignature(shape: Shape): LocalSignature {
    const box = bounds(shape);
    const w = box.maxX - box.minX, h = box.maxY - box.minY;
    const scale = Math.max(w, h, 1e-6);
    const cx = (box.minX + box.maxX) / 2, cy = (box.minY + box.maxY) / 2;
    const sx = Math.max(w, scale * 0.35), sy = Math.max(h, scale * 0.35);
    const segments: Segment[] = [];
    for (const stroke of shape) {
        const simple = simplifyStroke(stroke, scale * 0.018);
        for (let i = 1; i < simple.length; i++) {
            const a = simple[i - 1], b = simple[i];
            const dx = (b[0] - a[0]) / sx, dy = (b[1] - a[1]) / sy;
            const length = Math.hypot(dx, dy);
            if (length < 0.012) continue;
            segments.push({ x: ((a[0] + b[0]) / 2 - cx) / sx,
                y: ((a[1] + b[1]) / 2 - cy) / sy, length, ux: dx / length, uy: dy / length });
        }
    }
    // Bound per-query work for pathological imported geometry or noisy scribbles.
    if (segments.length > 64) segments.sort((a, b) => b.length - a.length).length = 64;
    return { segments, aspect: Math.log(Math.max(w / scale, 0.02) / Math.max(h / scale, 0.02)) };
}

function segmentCost(a: Segment, b: Segment): number {
    // Unsigned tangent: a stroke traced backwards has exactly the same descriptor.
    const angle = 1 - Math.min(1, Math.abs(a.ux * b.ux + a.uy * b.uy));
    const position = Math.max(0, Math.hypot(a.x - b.x, a.y - b.y) - 0.065);
    const length = Math.max(0, Math.abs(Math.log(a.length / b.length)) - 0.22);
    return Math.min(1.4, angle * 1.5 + position * 1.25 + length * 0.22);
}

/** Minimum-cost bipartite assignment; each piece can explain at most one other piece. */
export function localSimilarity(a: LocalSignature, b: LocalSignature): number {
    const aa = a.segments, bb = b.segments;
    const n = Math.max(aa.length, bb.length);
    if (!aa.length || !bb.length) return 0;
    const costs = new Float64Array(n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        costs[i * n + j] = i < aa.length && j < bb.length ? segmentCost(aa[i], bb[j]) : 0.72;
    }
    const u = new Float64Array(n + 1), v = new Float64Array(n + 1);
    const p = new Int32Array(n + 1), way = new Int32Array(n + 1);
    const min = new Float64Array(n + 1), used = new Uint8Array(n + 1);
    for (let i = 1; i <= n; i++) {
        p[0] = i;
        min.fill(Infinity); used.fill(0);
        let j0 = 0;
        do {
            used[j0] = 1;
            const i0 = p[j0];
            let delta = Infinity, j1 = 0;
            for (let j = 1; j <= n; j++) if (!used[j]) {
                const cur = costs[(i0 - 1) * n + j - 1] - u[i0] - v[j];
                if (cur < min[j]) { min[j] = cur; way[j] = j0; }
                if (min[j] < delta) { delta = min[j]; j1 = j; }
            }
            for (let j = 0; j <= n; j++) {
                if (used[j]) { u[p[j]] += delta; v[j] -= delta; }
                else min[j] -= delta;
            }
            j0 = j1;
        } while (p[j0] !== 0);
        do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
    }
    // Relative order and separation retain structure even when individual pieces can move.
    let structure = 0, pairs = 0;
    for (let j = 1; j <= bb.length; j++) {
        const i = p[j] - 1;
        if (i >= aa.length) continue;
        for (let k = j + 1; k <= bb.length; k++) {
            const h = p[k] - 1;
            if (h >= aa.length) continue;
            const ax = aa[i].x - aa[h].x, ay = aa[i].y - aa[h].y;
            const bx = bb[j - 1].x - bb[k - 1].x, by = bb[j - 1].y - bb[k - 1].y;
            structure += Math.max(0, Math.hypot(ax - bx, ay - by) - 0.14);
            pairs++;
        }
    }
    const aspect = Math.max(0, Math.abs(a.aspect - b.aspect) - 0.25);
    const cost = -v[0] / n + (pairs ? structure / pairs * 0.3 : 0) + aspect * 0.065;
    return Math.exp(-2.8 * cost);
}
