import type { WordEntry } from './dictionary';

/** 搜索时看哪些字段，以及各自的权重。 */
const FIELDS: { key: 'word' | 'zh' | 'en' | 'gloss' | 'cat'; weight: number }[] = [
    { key: 'word', weight: 6 },
    { key: 'zh', weight: 5 },
    { key: 'en', weight: 2.5 },
    { key: 'gloss', weight: 1.5 },
    { key: 'cat', weight: 1 },
];

/** 单个字段的匹配分：精确 > 前缀 > 包含 > 子序列（fzf 风格）。 */
function fieldScore(text: string, query: string): number {
    if (text === '') return 0;
    const target = text.toLowerCase();
    const q = query.toLowerCase();

    if (target === q) return 1;
    if (target.startsWith(q)) return 0.88;

    const index = target.indexOf(q);
    if (index >= 0) return 0.72 - Math.min(0.2, index * 0.01);

    // 字符按顺序都出现（不连续），连续命中加分
    let cursor = 0;
    let score = 0;
    let previous = -2;
    for (let i = 0; i < q.length; i += 1) {
        const found = target.indexOf(q[i], cursor);
        if (found < 0) return 0;
        score += found === previous + 1 ? 2 : 1;
        if (found === 0) score += 1;
        previous = found;
        cursor = found + 1;
    }
    return Math.min(0.55, (score / (q.length * 3)) * 0.55);
}

export interface SearchHit {
    entry: WordEntry;
    score: number;
}

const byWord = (a: SearchHit, b: SearchHit): number =>
    a.entry.word.length - b.entry.word.length || a.entry.word.localeCompare(b.entry.word);

/** 按相关度排序的搜索（空查询时按字母序）。notes 是用户自己写的本地注释，也会参与匹配。 */
export function searchWords(
    query: string,
    entries: WordEntry[],
    notes: Record<string, string> = {},
): SearchHit[] {
    const q = query.trim();

    if (q === '') {
        return entries.map((entry) => ({ entry, score: 0 })).sort(byWord);
    }

    const normalizedQuery = q.toLowerCase();
    const hits: SearchHit[] = [];
    for (const entry of entries) {
        let best = 0;
        for (const field of FIELDS) {
            const text = String(entry[field.key] ?? '');
            const score = fieldScore(text, q) * field.weight;
            if (score > best) best = score;
        }
        // 本地注释：搜到时给较高的权重，方便按自己的说法找字
        const note = notes[entry.word];
        if (note !== undefined && note !== '') {
            const score = fieldScore(note, q) * 6.5;
            if (score > best) best = score;
        }
        // 中文名中的括号是说明，例如「到（终点标记）」的短名仍是「到」。
        // 短名精确匹配高于释义和本地注释，英文词条名精确匹配仍然最高。
        const zh = entry.zh.trim().toLowerCase();
        const shortName = zh.replace(/（[^（）]*）|\([^()]*\)|【[^【】]*】|\[[^\[\]]*\]/gu, '').trim();
        if (zh === normalizedQuery || shortName === normalizedQuery) best += 8;
        if (entry.word.toLowerCase() === normalizedQuery) best += 12;
        if (best > 0) hits.push({ entry, score: best });
    }

    hits.sort((a, b) => b.score - a.score || byWord(a, b));
    return hits;
}
