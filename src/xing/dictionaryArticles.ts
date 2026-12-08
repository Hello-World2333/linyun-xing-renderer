import type { Dictionary, WordEntry } from './dictionary';
import { isSingleGlyph, nodeKey, nodeToDsl, parseDsl, type Node } from './dsl';
import { evaluateUserNode } from './glyphValidation';

export const DICTIONARY_ARTICLE_TYPES = [
    { value: 'noun', label: '名词' }, { value: 'verb', label: '动词' },
    { value: 'adj', label: '形容词' }, { value: 'num', label: '数词' },
    { value: 'linkword', label: '连接词' }, { value: 'changeword', label: '变化词' },
    { value: 'number', label: '数' }, { value: 'token', label: '不是词' },
];
export interface DictionaryArticle {
    glyph: Node;
    key: string;
    types: string[];
    typeLabel: string;
    components: Node[];
    body: Node[][];
}
export interface DictionaryArticleInspection { article?: DictionaryArticle; warning?: string; expected?: string }

class ArticleFormatError extends Error {
    readonly expected: string;
    constructor(message: string, expected: string) {
        super(message);
        this.expected = expected;
    }
}

function splitLines(nodes: Node[]): Node[][] {
    const rows: Node[][] = [[]];
    for (const node of nodes) {
        if (node.kind === 'line') rows.push([]);
        else rows[rows.length - 1].push(node);
    }
    return rows;
}

/** 游戏 Draw.Update 的字典页：标题、词性、部首、空行、释义。 */
export function articleComponents(node: Node, dictionary: Dictionary): Node[] {
    if (node.kind === 'bin') return [node.a, node.b];
    if (node.kind === 'un') return [node.a];
    if (node.kind === 'exp') return [];
    if (node.kind !== 'word') return [];
    const entry = dictionary.get(node.word);
    const aliases: Record<string, string> = { det: 'de', nesst: 'ness', symboldown: 'symbol' };
    return entry && entry.struct !== 'exp' ? dictionary.componentNames(entry).map(component => ({ kind: 'word', word: aliases[component.word] ?? component.word })) : [];
}

export function generateDictionaryArticle(dsl: string, type: string, dictionary: Dictionary): string {
    if (!DICTIONARY_ARTICLE_TYPES.some(item => item.value === type)) throw new Error('请选择游戏支持的类型');
    const nodes = parseDsl(dsl, dictionary);
    if (!isSingleGlyph(nodes)) throw new Error('请选择恰好一个完整字形（不包含空格子或换行）');
    const node = nodes[0];
    evaluateUserNode(node, dictionary);
    const x = nodeToDsl(node);
    const components = articleComponents(node, dictionary);
    const rows = [x, type === 'token' ? `${x} benot word` : `${x} be ${type}`];
    if (components.length) rows.push(`${x} de radicial be ${components.map(nodeToDsl).join(' and ')}`);
    else if (type !== 'token') rows.push(`${x} be basic radicial`);
    rows.push('', `${x} de symbol`);
    return rows.join(' line()\n');
}

export function inspectDictionaryArticle(dsl: string, dictionary: Dictionary): DictionaryArticleInspection | null {
    // Parse the title independently so an unfinished body still receives a format warning.
    let title: Node[];
    try { title = parseDsl(dsl.split(/\bline\s*\(\s*\)/u, 1)[0], dictionary); }
    catch { return null; }
    if (!isSingleGlyph(title)) return null;
    try {
        const rows = splitLines(parseDsl(dsl, dictionary));
        const glyph = rows[0][0];
        const key = nodeKey(glyph, dictionary);
        const same = (a: Node, b: Node) => nodeKey(a, dictionary) === nodeKey(b, dictionary);
        const word = (node: Node | undefined, name: string) => node?.kind === 'word' && node.word === name;
        const x = nodeToDsl(glyph);
        const typeExpected = `第 2 行：${x} be 类型；或 ${x} benot word。类型可选：${DICTIONARY_ARTICLE_TYPES.filter(item => item.value !== 'token').map(item => item.value).join('、')}`;
        const typeRow = rows[1] ?? [];
        if (!typeRow.length || typeRow.every(node => node.kind === 'blank')) throw new ArticleFormatError('缺少词性行', typeExpected);
        if (!same(typeRow[0], glyph)) throw new ArticleFormatError('词性行必须以标题字形开头', typeExpected);
        let types: string[];
        if (typeRow.length === 3 && word(typeRow[1], 'benot') && word(typeRow[2], 'word')) types = ['token'];
        else {
            if (!word(typeRow[1], 'be') || typeRow.length < 3) throw new ArticleFormatError('词性行格式不符', typeExpected);
            types = typeRow.slice(2).map(node => node.kind === 'word' ? node.word : '');
            if (types.some(type => type === 'token' || !DICTIONARY_ARTICLE_TYPES.some(item => item.value === type))) throw new ArticleFormatError('词性行含有不支持的类型', typeExpected);
        }
        const components = articleComponents(glyph, dictionary);
        let bodyStart = 2;
        if (components.length || types[0] !== 'token') {
            const expectedDsl = components.length
                ? `${x} de radicial be ${components.map(nodeToDsl).join(' and ')}`
                : `${x} be basic radicial`;
            const expected = parseDsl(expectedDsl, dictionary);
            const actual = rows[2] ?? [];
            const hint = `第 3 行：${expectedDsl}`;
            if (!actual.length || actual.every(node => node.kind === 'blank')
                || !actual.some(node => word(node, 'radicial'))) throw new ArticleFormatError('缺少组成部分行', hint);
            if (actual.length !== expected.length || !actual.every((node, index) => same(node, expected[index]))) throw new ArticleFormatError('组成部分行与字形结构不符', hint);
            bodyStart++;
        }
        if (!rows[bodyStart] || !rows[bodyStart].every(node => node.kind === 'blank')) throw new ArticleFormatError('正文前缺少空行', `第 ${bodyStart + 1} 行应为空行（可包含任意数量的 |）：在上一行末尾使用 line() line() 或 line() | line()，再开始正文。`);
        const body = rows.slice(bodyStart + 1);
        if (!body.some(row => row.some(node => node.kind !== 'blank'))) throw new ArticleFormatError('缺少正文', `第 ${bodyStart + 2} 行起填写正文，例如：${x} de symbol`);
        for (const row of rows) for (const node of row) if (node.kind !== 'blank') evaluateUserNode(node, dictionary);
        return { article: { glyph, key, types, typeLabel: types.map(type => DICTIONARY_ARTICLE_TYPES.find(item => item.value === type)!.label).join('、'), components, body } };
    } catch (error) {
        return {
            warning: error instanceof Error ? error.message : '字典条目格式不合法',
            expected: error instanceof ArticleFormatError ? error.expected : `请使用合法 XCL：${nodeToDsl(title[0])} line() 词性行 line() 组成部分行 line() line() 正文。`,
        };
    }
}

/** 内置释义中的分号是游戏换行；含非 XCL 标注的原文仍由界面保留。 */
export function builtInDictionaryArticle(entry: WordEntry, dictionary: Dictionary): DictionaryArticle {
    const glyph: Node = { kind: 'word', word: entry.word };
    const types = entry.type.split(/\s+/u).filter(Boolean);
    let body: Node[][] = [];
    try {
        // 游戏用 <词名> 标记被解释的词，例如 <de>、<ness>；尖括号不是字形。
        const meaning = entry.en.replace(/<([A-Za-z0-9_.]+)>/gu, '$1').replaceAll(';', ' line() ');
        body = splitLines(parseDsl(meaning, dictionary));
    }
    catch { /* Some original meanings contain literal annotations rather than Xing words. */ }
    return {
        glyph, key: nodeKey(glyph, dictionary), types,
        typeLabel: types.map(type => DICTIONARY_ARTICLE_TYPES.find(item => item.value === type)?.label ?? type).join('、'),
        components: articleComponents(glyph, dictionary), body,
    };
}

/** Keep only the current library's sources; unchanged articles are never reparsed. */
export function createDictionaryArticleIndexer(dictionary: Dictionary) {
    let cache = new Map<string, DictionaryArticleInspection | null>();
    let previous = new Map<string, DictionaryArticle>();
    return (messages: { dsl: string; updatedAt: string }[]) => {
        const nextCache = new Map<string, DictionaryArticleInspection | null>();
        const result = new Map<string, DictionaryArticle>();
        for (const message of [...messages].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))) {
            const inspection = nextCache.has(message.dsl) ? nextCache.get(message.dsl)!
                : cache.has(message.dsl) ? cache.get(message.dsl)!
                : inspectDictionaryArticle(message.dsl, dictionary);
            nextCache.set(message.dsl, inspection);
            if (inspection?.article) result.set(inspection.article.key, inspection.article);
        }
        cache = nextCache;
        if (result.size !== previous.size || [...result].some(([key, article]) => previous.get(key) !== article)) previous = result;
        return previous;
    };
}

/** 同一字形有多篇合法文章时，采用最近修改的一篇。 */
export function dictionaryArticleIndex(messages: { dsl: string; updatedAt: string }[], dictionary: Dictionary): Map<string, DictionaryArticle> {
    const result = new Map<string, DictionaryArticle>();
    for (const message of [...messages].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))) {
        const article = inspectDictionaryArticle(message.dsl, dictionary)?.article;
        if (article) result.set(article.key, article);
    }
    return result;
}
