import type { WordEntry } from './dictionary';

/** 搜索时看哪些字段，以及各自的权重。 */
const FIELDS: { key: 'word' | 'zh' | 'en' | 'gloss' | 'cat' | 'note'; weight: number }[] = [
    { key: 'word', weight: 6 },
    { key: 'zh', weight: 5 },
    { key: 'en', weight: 2.5 },
    { key: 'gloss', weight: 1.5 },
    { key: 'cat', weight: 1 },
    { key: 'note', weight: 1.5 },
];

/** 全角、大小写、拉丁重音和多余空白使用同一套规则；保留 DSL 标点。 */
function normalize(text: string): string {
    return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/gu, ' ');
}

/** 有界 Damerau–Levenshtein 距离：允许漏字、多字、错字和相邻字母颠倒。 */
function editDistance(a: string, b: string, limit: number): number {
    if (Math.abs(a.length - b.length) > limit) return limit + 1;
    let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
    let beforePrevious = previous;
    for (let i = 1; i <= a.length; i++) {
        const row = [i];
        let minimum = i;
        for (let j = 1; j <= b.length; j++) {
            let distance = Math.min(row[j - 1] + 1, previous[j] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
                distance = Math.min(distance, beforePrevious[j - 2] + 1);
            }
            row[j] = distance;
            minimum = Math.min(minimum, distance);
        }
        if (minimum > limit) return limit + 1;
        beforePrevious = previous;
        previous = row;
    }
    return previous[b.length];
}

/** 单个字段：精确 > 前缀 > 包含 > 子序列/拼写纠错。参数已经规范化。 */
function fieldScore(target: string, q: string): number {
    if (target === '') return 0;
    if (target === q) return 1;
    if (target.startsWith(q)) return 0.88;
    const index = target.indexOf(q);
    if (index >= 0) return 0.72 - Math.min(0.2, index * 0.01);

    let cursor = 0;
    let score = 0;
    let previous = -2;
    for (const character of q) {
        const found = target.indexOf(character, cursor);
        if (found < 0) { score = 0; break; }
        score += found === previous + 1 ? 2 : 1;
        if (found === 0) score += 1;
        previous = found;
        cursor = found + character.length;
    }
    let best = Math.min(0.55, (score / (q.length * 3)) * 0.55);
    // 短词和中文不猜错字，避免一字之差引入大量无关结果。
    if (/^[a-z]{4,}$/u.test(q)) {
        const limit = q.length >= 8 ? 2 : 1;
        for (const word of target.match(/[a-z]+/gu) ?? []) {
            const distance = editDistance(q, word, limit);
            if (distance <= limit) best = Math.max(best, 0.46 - distance * 0.06);
        }
    }
    return best;
}

export interface SearchHit {
    entry: WordEntry;
    score: number;
}

const byWord = (a: SearchHit, b: SearchHit): number =>
    a.entry.word.length - b.entry.word.length || a.entry.word.localeCompare(b.entry.word);

/** 多词可跨字段命中，但每个词都必须匹配；完整标识符和中文短名精确匹配优先。 */
export function searchWords(
    query: string,
    entries: WordEntry[],
    notes: Record<string, string> = {},
): SearchHit[] {
    const q = normalize(query);
    if (q === '') return entries.map((entry) => ({ entry, score: 0 })).sort(byWord);
    const terms = [...new Set(q.split(' '))];
    const hits: SearchHit[] = [];
    for (const entry of entries) {
        const fields = FIELDS.map(field => ({ text: normalize(String(entry[field.key] ?? '')), weight: field.weight }));
        fields.push({ text: normalize(notes[entry.word] ?? ''), weight: 6.5 });
        const bestFor = (term: string) => Math.max(...fields.map(field => fieldScore(field.text, term) * field.weight));
        const scores = terms.map(bestFor);
        if (scores.some(score => score === 0)) continue;
        // 平均分防止多词累加超过精确匹配；完整短语仍优先于分散命中。
        let best = terms.length === 1 ? scores[0]
            : Math.max(bestFor(q), scores.reduce((sum, score) => sum + score, 0) / scores.length * 0.9);
        const zh = normalize(entry.zh);
        const shortName = zh.replace(/（[^（）]*）|\([^()]*\)|【[^【】]*】|\[[^\[\]]*\]/gu, '').trim();
        if (zh === q || shortName === q) best += 8;
        if (normalize(entry.word) === q) best += 12;
        hits.push({ entry, score: best });
    }
    hits.sort((a, b) => b.score - a.score || byWord(a, b));
    return hits;
}
