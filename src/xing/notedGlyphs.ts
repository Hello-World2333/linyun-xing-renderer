import { dictionary } from '../data';
import { isSingleGlyph, nodeToDsl, parseDsl, type Node } from './dsl';
import { evaluateUserNode } from './glyphValidation';
import type { Shape } from './geometry';
import { searchWords } from './search';

export interface NotedGlyph { key: string; dsl: string; note: string; node: Node; shape: Shape }
/** Notes retain the complete expression, never introduce a locally defined DSL identifier. */
export function getNotedGlyphs(notes: Record<string, string>): NotedGlyph[] {
    const result: NotedGlyph[] = [];
    for (const [key, note] of Object.entries(notes)) {
        if (!note.trim() || dictionary.get(key)) continue;
        try {
            const nodes = parseDsl(key, dictionary);
            if (!isSingleGlyph(nodes)) continue;
            const dsl = nodeToDsl(nodes[0]);
            result.push({ key, dsl, note, node: nodes[0], shape: evaluateUserNode(nodes[0], dictionary) });
        } catch { /* Invalid/obsolete imported notes remain stored, but cannot create search entries. */ }
    }
    return result;
}
export function searchNotedGlyphs(query: string, glyphs: NotedGlyph[]): NotedGlyph[] {
    if (!query.trim()) return glyphs;
    const byKey = new Map(glyphs.map(item => [item.key, item]));
    const entries = glyphs.map(item => ({ word: item.key, zh: item.note, gloss: '', en: item.dsl, note: '', type: '', struct: '', c1: '', c2: '', mod: '', cat: '', comp: '', num: null }));
    // 备注与完整 DSL 都交给词条搜索，保证跨字段、多词和拼写纠错行为一致。
    const notes = Object.fromEntries(glyphs.map(item => [item.key, item.note]));
    return searchWords(query, entries, notes).map(hit => byKey.get(hit.entry.word)!);
}
