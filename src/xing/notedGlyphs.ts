import { dictionary } from '../data';
import { isSingleGlyph, nodeFromWord, nodeToDsl, parseDsl, type Node } from './dsl';
import { evaluateUserNode } from './glyphValidation';
import type { Shape } from './geometry';
import { searchWords } from './search';
import type { WordEntry } from './dictionary';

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
function notedEntry(glyph: NotedGlyph): WordEntry {
    return { word: glyph.key, zh: glyph.note, gloss: '', en: glyph.dsl, note: '', type: '', struct: '', c1: '', c2: '', mod: '', cat: '', comp: '', num: null };
}

export type GlyphSearchHit =
    | { kind: 'word'; entry: WordEntry; score: number }
    | { kind: 'noted'; glyph: NotedGlyph; score: number };

/** 词条与备注字形统一打分排序；各类别上限在混排后应用，不影响相关度顺序。 */
export function searchGlyphs(
    query: string,
    entries: WordEntry[],
    glyphs: NotedGlyph[],
    notes: Record<string, string> = {},
    limitPerKind = Infinity,
): GlyphSearchHit[] {
    const byEntry = new Map(glyphs.map(glyph => [notedEntry(glyph), glyph]));
    const searchableNotes = Object.fromEntries([
        ...entries.map(entry => [entry.word, `${entry.note} ${notes[entry.word] ?? ''}`]),
        ...glyphs.map(glyph => [glyph.key, glyph.note]),
    ]);
    const hits = searchWords(query, [...entries, ...byEntry.keys()], searchableNotes);
    let words = 0;
    let noted = 0;
    return hits.flatMap(({ entry, score }): GlyphSearchHit[] => {
        const glyph = byEntry.get(entry);
        if (glyph !== undefined) return noted++ < limitPerKind ? [{ kind: 'noted', glyph, score }] : [];
        return words++ < limitPerKind ? [{ kind: 'word', entry, score }] : [];
    });
}

export function searchNotedGlyphs(query: string, glyphs: NotedGlyph[]): NotedGlyph[] {
    if (!query.trim()) return glyphs;
    return searchGlyphs(query, [], glyphs).flatMap(hit => hit.kind === 'noted' ? [hit.glyph] : []);
}

/** 备注标识只用于编辑器补全；应用完整构件表达式，不注册为字典词。 */
export function getNoteCompletions(notes: Record<string, string>): { label: string; dsl: string; note: string }[] {
    const glyphs = new Map(getNotedGlyphs(notes).map(glyph => [glyph.key, glyph]));
    return Object.entries(notes).flatMap(([key, note]) => {
        const labels = [...new Set(note.split(/\s+/u).filter(label => /^[A-Za-z0-9_.]+$/u.test(label)))];
        if (labels.length === 0) return [];
        let dsl = glyphs.get(key)?.dsl;
        if (dictionary.get(key)) {
            try { dsl = nodeToDsl(nodeFromWord(key, dictionary)); }
            catch { return []; }
        }
        return dsl === undefined ? [] : labels.map(label => ({ label, dsl, note }));
    });
}
