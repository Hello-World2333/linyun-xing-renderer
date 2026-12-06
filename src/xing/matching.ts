import type { Dictionary, WordEntry } from './dictionary';
import { nodeKey, type Node } from './dsl';
import { similarity, type Signature } from './signature';

/** 精确匹配取决于展开后的构件结构；栅格相似度仅用于推荐候选。 */
export function matchDictionary(
    node: Node,
    signature: Signature,
    dictionary: Dictionary,
    index: ReadonlyMap<string, Signature>,
): { exact: WordEntry[]; structural: WordEntry[]; similar: { entry: WordEntry; score: number }[] } {
    const key = nodeKey(node, dictionary);
    const exact = dictionary.entries.filter(entry => dictionary.key(entry.word) === key);
    // 直接输入词名时优先保留该词条，避免同结构词条抢占释义和备注键。
    if (node.kind === 'word') exact.sort((a, b) => Number(b.word === node.word) - Number(a.word === node.word));
    const exactWords = new Set(exact.map(entry => entry.word));
    const similar: { entry: WordEntry; score: number }[] = [];
    for (const [word, candidate] of index) {
        if (exactWords.has(word)) continue;
        const score = similarity(signature, candidate);
        if (score <= 0.45) continue;
        const entry = dictionary.get(word);
        if (entry) similar.push({ entry, score });
    }
    similar.sort((a, b) => b.score - a.score);
    return { exact, structural: [], similar: similar.slice(0, 8) };
}
