// Run: /path/to/node scripts/validate-handwriting.mjs
// Uses Node's built-in TypeScript stripping; no generated artifacts or extra dependencies.
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import assert from 'node:assert/strict';
registerHooks({
    resolve(specifier, context, next) {
        if (specifier.startsWith('.') && context.parentURL) {
            const url = new URL(specifier, context.parentURL);
            if (!/\.[a-z]+$/i.test(url.pathname) && existsSync(new URL(url.href + '.ts'))) {
                return next(url.href + '.ts', context);
            }
        }
        return next(specifier, context);
    },
    load(url, context, next) {
        if (url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8')), shortCircuit: true };
        return next(url, context);
    },
});
const { Dictionary } = await import('../src/xing/dictionary.ts');
const { makeSignature, similarityHandwriting, similarityShifted } = await import('../src/xing/signature.ts');
const { simplifyStroke } = await import('../src/xing/handwriting.ts');
const raw = JSON.parse(readFileSync(new URL('../src/data/words.json', import.meta.url), 'utf8'));
const dictionary = new Dictionary(raw);
const entries = [];
for (const entry of raw) {
    try {
        const shape = dictionary.shape(entry.word), signature = makeSignature(shape);
        if (signature.local.segments.length) entries.push({ word: entry.word, shape, signature });
    } catch { /* Invalid dictionary entries do not participate in the index. */ }
}
let seed = 20261206;
const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const perturb = (shape, mode, split = Math.ceil(shape.length / 2)) => {
    const groups = [shape.slice(0, split).flat(), shape.slice(split).flat()];
    const transforms = groups.map((points) => ({
        x: points.reduce((s, p) => s + p[0], 0) / Math.max(1, points.length),
        y: points.reduce((s, p) => s + p[1], 0) / Math.max(1, points.length),
        scale: 0.65 + random() * 0.7, dx: (random() - 0.5) * 0.4, dy: (random() - 0.5) * 0.4,
    }));
    return shape.map((stroke, i) => {
    if (mode === 'components') {
        const t = transforms[i < split ? 0 : 1];
        const points = stroke.map(([x, y]) => [t.x + (x - t.x) * t.scale + t.dx, t.y + (y - t.y) * t.scale + t.dy]);
        return i % 2 ? points.reverse() : points;
    }
    const cx = stroke.reduce((s, p) => s + p[0], 0) / stroke.length;
    const cy = stroke.reduce((s, p) => s + p[1], 0) / stroke.length;
    const scale = mode === 'order' ? 1 : 0.72 + random() * 0.56;
    const dx = mode === 'order' ? 0 : (random() - 0.5) * 0.28;
    const dy = mode === 'order' ? 0 : (random() - 0.5) * 0.28;
    const points = stroke.map(([x, y]) => [cx + (x - cx) * scale + dx, cy + (y - cy) * scale + dy]);
    if (i % 2) points.reverse();
    return points;
}).reverse();
};
const baseline = (a, b) => {
    const exact = similarityShifted(a, b, 2);
    if (a.aspect <= 0 || b.aspect <= 0) return exact;
    const error = Math.abs(Math.log(a.aspect / b.aspect));
    return error > Math.log(2) ? exact : Math.max(exact, similarityShifted(a.flexible, b.flexible, 2) - 0.06 - 0.12 * error / Math.log(2));
};
// Spread deterministic samples over dictionary; rank ties count equivalent glyphs fairly.
const samples = Array.from({ length: 32 }, (_, i) => entries[Math.floor(i * entries.length / 32)]);
const report = { candidates: entries.length, samplesPerMode: samples.length, modes: {} };
const components = entries.filter(({ word }) => {
    const entry = dictionary.get(word);
    return ['lr', 'ud', 'oi', 'ou', 'od', 'ol', 'or', 'over'].includes(entry.struct) && dictionary.get(entry.c1) && dictionary.get(entry.c2);
});
for (const mode of ['order', 'local', 'components']) {
    const source = mode === 'components' ? Array.from({ length: 32 }, (_, i) => components[Math.floor(i * components.length / 32)]) : samples;
    const stats = { local: { top1: 0, top8: 0, rank: 0, milliseconds: [] }, raster: { top1: 0, top8: 0, rank: 0, milliseconds: [] } };
    for (const sample of source) {
        const entry = dictionary.get(sample.word);
        const split = mode === 'components' ? dictionary.shape(entry.c1).length : undefined;
        const query = makeSignature(perturb(sample.shape, mode, split));
        for (const [name, match] of [['local', similarityHandwriting], ['raster', baseline]]) {
            const start = performance.now();
            const target = match(query, sample.signature);
            let rank = 1;
            for (const candidate of entries) if (match(query, candidate.signature) > target + 1e-8) rank++;
            const s = stats[name];
            s.milliseconds.push(performance.now() - start);
            s.rank += rank; s.top1 += rank === 1; s.top8 += rank <= 8;
        }
    }
    for (const s of Object.values(stats)) {
        s.meanRank = +(s.rank / samples.length).toFixed(2); delete s.rank;
        s.milliseconds.sort((a, b) => a - b);
        s.medianMs = +s.milliseconds[Math.floor(s.milliseconds.length / 2)].toFixed(2);
        s.p95Ms = +s.milliseconds[Math.floor(s.milliseconds.length * 0.95)].toFixed(2);
        delete s.milliseconds;
    }
    report.modes[mode] = stats;
}
const elbow = [[0, 0], [1, 0], [1, 1]];
assert.equal(simplifyStroke(elbow, 0.02).length, 3);
const closed = [[0, 0], [1, 0], [1, 1], [0, 0]];
assert.equal(simplifyStroke(closed, 0.02).length, 4);
const split = [[[0, 0], [1, 0]], [[1, 0], [1, 1]]];
assert.ok(similarityHandwriting(makeSignature([elbow]), makeSignature(split)) > 0.999);
assert.ok(similarityHandwriting(makeSignature([[[0, 0], [1, 0]]]), makeSignature([[[0, 0], [0, 1]]])) < 0.1);
const horizontalPair = [[[0, 0], [1, 0]], [[0, 0.6], [1, 0.6]]];
const sidePair = [[[0, 0], [0.4, 0]], [[0.6, 0], [1, 0]]];
assert.ok(similarityHandwriting(makeSignature(horizontalPair), makeSignature(sidePair)) < 0.5);
assert.equal(report.modes.order.local.top1, samples.length);
assert.ok(report.modes.local.local.top8 >= report.modes.local.raster.top8);
console.log(JSON.stringify(report, null, 2));
