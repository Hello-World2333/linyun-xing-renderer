import type { Dictionary, WordEntry } from './dictionary';
import { isSingleGlyph, nodeKey, nodeToDsl, parseDsl, type Node } from './dsl';
import { evaluateUserNode } from './glyphValidation';
import { zhText, type MessageKey, type MessageParams } from '../i18n/catalog';
import { XingError } from '../i18n/errors';

export const DICTIONARY_ARTICLE_TYPES: readonly { value: string; key: MessageKey }[] = [
    { value: 'noun', key: 'articles.type.noun' }, { value: 'verb', key: 'articles.type.verb' },
    { value: 'adj', key: 'articles.type.adj' }, { value: 'num', key: 'articles.type.num' },
    { value: 'linkword', key: 'articles.type.linkword' }, { value: 'changeword', key: 'articles.type.changeword' },
    { value: 'number', key: 'articles.type.number' }, { value: 'token', key: 'articles.type.token' },
];

/** 词性值的译文键；未知值原样返回字符串，界面会回退显示。 */
export function articleTypeKey(value: string): MessageKey {
    return DICTIONARY_ARTICLE_TYPES.find(item => item.value === value)?.key ?? (value as MessageKey);
}
export interface DictionaryArticle {
    glyph: Node;
    key: string;
    types: string[];
    /** 中文词性标签（默认语言），界面按 typeKeys 重新渲染。 */
    typeLabel: string;
    typeKeys: MessageKey[];
    components: Node[];
    body: Node[][];
}
export interface DictionaryArticleInspection {
    article?: DictionaryArticle;
    warning?: string;
    warningKey?: MessageKey;
    warningParams?: MessageParams;
    expected?: string;
    expectedKey?: MessageKey;
    expectedParams?: MessageParams;
}

class ArticleFormatError extends Error {
    readonly key: MessageKey;
    readonly params?: MessageParams;
    readonly expected: string;
    readonly expectedKey: MessageKey;
    readonly expectedParams?: MessageParams;

    constructor(key: MessageKey, params: MessageParams | undefined, expectedKey: MessageKey, expectedParams?: MessageParams) {
        super(zhText(key, params));
        this.key = key;
        this.params = params;
        this.expected = zhText(expectedKey, expectedParams);
        this.expectedKey = expectedKey;
        this.expectedParams = expectedParams;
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
    if (!DICTIONARY_ARTICLE_TYPES.some(item => item.value === type)) throw new XingError('articles.error.typeNotSupported');
    const nodes = parseDsl(dsl, dictionary);
    if (!isSingleGlyph(nodes)) throw new XingError('articles.error.singleGlyph');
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
        const typeExpectedParams: MessageParams = {
            x,
            types: DICTIONARY_ARTICLE_TYPES.filter(item => item.value !== 'token').map(item => item.value).join('、'),
        };
        const typeExpected = 'articles.hint.type';
        const typeRow = rows[1] ?? [];
        if (!typeRow.length || typeRow.every(node => node.kind === 'blank')) throw new ArticleFormatError('articles.error.missingTypeRow', undefined, typeExpected, typeExpectedParams);
        if (!same(typeRow[0], glyph)) throw new ArticleFormatError('articles.error.typeRowStart', undefined, typeExpected, typeExpectedParams);
        let types: string[];
        if (typeRow.length === 3 && word(typeRow[1], 'benot') && word(typeRow[2], 'word')) types = ['token'];
        else {
            if (!word(typeRow[1], 'be') || typeRow.length < 3) throw new ArticleFormatError('articles.error.typeRowFormat', undefined, typeExpected, typeExpectedParams);
            types = typeRow.slice(2).map(node => node.kind === 'word' ? node.word : '');
            if (types.some(type => type === 'token' || !DICTIONARY_ARTICLE_TYPES.some(item => item.value === type))) throw new ArticleFormatError('articles.error.typeRowUnsupported', undefined, typeExpected, typeExpectedParams);
        }
        const components = articleComponents(glyph, dictionary);
        let bodyStart = 2;
        if (components.length || types[0] !== 'token') {
            const expectedDsl = components.length
                ? `${x} de radicial be ${components.map(nodeToDsl).join(' and ')}`
                : `${x} be basic radicial`;
            const expected = parseDsl(expectedDsl, dictionary);
            const actual = rows[2] ?? [];
            const hintParams: MessageParams = { dsl: expectedDsl };
            const hint = 'articles.hint.components' as const;
            if (!actual.length || actual.every(node => node.kind === 'blank')
                || !actual.some(node => word(node, 'radicial'))) throw new ArticleFormatError('articles.error.missingComponents', undefined, hint, hintParams);
            if (actual.length !== expected.length || !actual.every((node, index) => same(node, expected[index]))) throw new ArticleFormatError('articles.error.componentsMismatch', undefined, hint, hintParams);
            bodyStart++;
        }
        if (!rows[bodyStart] || !rows[bodyStart].every(node => node.kind === 'blank')) {
            const blankParams: MessageParams = { line: bodyStart + 1 };
            throw new ArticleFormatError('articles.error.missingBlank', undefined, 'articles.hint.blank', blankParams);
        }
        const body = rows.slice(bodyStart + 1);
        if (!body.some(row => row.some(node => node.kind !== 'blank'))) {
            const bodyParams: MessageParams = { line: bodyStart + 2, x };
            throw new ArticleFormatError('articles.error.missingBody', undefined, 'articles.hint.body', bodyParams);
        }
        for (const row of rows) for (const node of row) if (node.kind !== 'blank') evaluateUserNode(node, dictionary);
        const typeKeys = types.map(articleTypeKey);
        return { article: { glyph, key, types, typeLabel: typeKeys.map(k => zhText(k)).join('、'), typeKeys, components, body } };
    } catch (error) {
        if (error instanceof ArticleFormatError) {
            return {
                warning: error.message, warningKey: error.key, warningParams: error.params,
                expected: error.expected, expectedKey: error.expectedKey, expectedParams: error.expectedParams,
            };
        }
        const fallbackParams: MessageParams = { x: nodeToDsl(title[0]) };
        return {
            warning: '字典条目格式不合法',
            warningKey: 'articles.error.invalidFormat',
            expected: zhText('articles.hint.validXcl', fallbackParams),
            expectedKey: 'articles.hint.validXcl',
            expectedParams: fallbackParams,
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
    const typeKeys = types.map(articleTypeKey);
    return {
        glyph, key: nodeKey(glyph, dictionary), types,
        typeLabel: typeKeys.map(k => zhText(k)).join('、'),
        typeKeys,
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
