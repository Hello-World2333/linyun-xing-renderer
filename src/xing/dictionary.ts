import {
    BIN_OPS,
    UN_OPS,
    compose,
    exponent,
    repeat,
    stringToPos,
    type BinOp,
    type Shape,
    type UnOp,
} from './geometry';

import { canonicalWordName } from './wordNames';

/** 词典里的一条词。字段与社区词典 CSV 对齐。 */
export interface WordEntry {
    /** 符合 DSL 字符集的词条名（例如 1e1、1en1）。 */
    word: string;
    /** 中文名。 */
    zh: string;
    /** 中文释义。 */
    gloss: string;
    /** 英文原释义（兴语式英语）。 */
    en: string;
    /** 社区注释。 */
    note: string;
    /** 词性。 */
    type: string;
    /** 结构代码。 */
    struct: string;
    /** 构件 1（独体字为坐标串）。 */
    c1: string;
    /** 构件 2。 */
    c2: string;
    /** 修饰符串（游戏原始写法，如 "="、"l"、"r="）。 */
    mod: string;
    /** 中文分类。 */
    cat: string;
    /** 中文拆解说明。 */
    comp: string;
    /** 七进制数值（如果有）。 */
    num: number | null;
    /** 用户保存的完整字形快照，不依赖其他词条，避免自引用。 */
    userShape?: Shape;
}

const isBinOp = (value: string): value is BinOp => (BIN_OPS as string[]).includes(value);
const isUnOp = (value: string): value is UnOp => (UN_OPS as string[]).includes(value);

/** 拆出指数词：1e1 / 1en1，兼容旧游戏键名 :1e-1。 */
export function parseExpWord(word: string): { base: string; power: number } | null {
    const plain = canonicalWordName(word);
    const match = /^(.+?)e(n?)(\d+)$/.exec(plain);
    if (!match) return null;
    const power = Number(match[3]) * (match[2] === 'n' ? -1 : 1);
    if (!Number.isFinite(power)) return null;
    return { base: match[1], power };
}

export class Dictionary {
    revision = 0;
    readonly entries: WordEntry[];
    readonly byWord = new Map<string, WordEntry>();
    private readonly shapeCache = new Map<string, Shape>();
    private readonly keyCache = new Map<string, string>();
    private readonly resolving = new Set<string>();
    private readonly resolvingKeys = new Set<string>();

    constructor(entries: WordEntry[]) {
        this.entries = entries;
        for (const entry of entries) this.byWord.set(entry.word, entry);
    }

    get(word: string): WordEntry | undefined {
        return this.byWord.get(canonicalWordName(word));
    }

    /** 原位替换索引并清理所有依赖字形及结构缓存，保留 Dictionary 和 entries 引用。 */
    replaceEntries(entries: WordEntry[]): void {
        this.revision += 1;
        if (entries !== this.entries) this.entries.splice(0, this.entries.length, ...entries);
        this.byWord.clear();
        for (const entry of this.entries) this.byWord.set(entry.word, entry);
        this.shapeCache.clear();
        this.keyCache.clear();
        this.resolving.clear();
        this.resolvingKeys.clear();
    }

    /** 基础字（独体笔画）。 */
    baseWords(): WordEntry[] {
        return this.entries.filter((entry) => entry.struct === 's');
    }

    /** 递归求一个词的字形。 */
    shape(word: string): Shape {
        word = canonicalWordName(word);
        const cached = this.shapeCache.get(word);
        if (cached) return cached;

        const entry = this.byWord.get(word);
        if (entry === undefined) throw new Error(`字库里没有「${word}」`);
        if (this.resolving.has(word)) throw new Error(`「${word}」的构件成环了`);

        this.resolving.add(word);
        let shape: Shape;

        try {
            if (entry.userShape !== undefined) {
                shape = entry.userShape;
            } else if (entry.struct === 's' || entry.struct === 'solid') {
                shape = stringToPos(entry.c1, !entry.mod.includes('!'));
            } else if (entry.struct === 'exp') {
                const parsed = parseExpWord(entry.word);
                if (parsed === null) throw new Error(`指数词「${entry.word}」格式不对`);
                shape = exponent(this.shape(parsed.base), parsed.power);
            } else if (isBinOp(entry.struct)) {
                shape = compose(
                    this.shape(entry.c1),
                    this.shape(entry.c2),
                    entry.struct,
                    entry.mod,
                );
            } else if (isUnOp(entry.struct)) {
                shape = repeat(this.shape(entry.c1), entry.struct);
            } else {
                throw new Error(`「${entry.word}」的结构 ${entry.struct} 不认识`);
            }
        } finally {
            this.resolving.delete(word);
        }

        this.shapeCache.set(word, shape);
        return shape;
    }

    /**
     * 结构键：把词按构件展开成一个规范字符串。
     * 叶节点直接用词名，所以 "ud(heart think)" 和词典里的 love 会得到同一个键。
     */
    key(word: string): string {
        word = canonicalWordName(word);
        const cached = this.keyCache.get(word);
        if (cached !== undefined) return cached;

        const entry = this.byWord.get(word);
        if (entry === undefined) return word;

        if (this.resolvingKeys.has(word)) throw new Error(`「${word}」的构件成环了`);
        this.resolvingKeys.add(word);
        let result: string;
        try {
            if (entry.userShape !== undefined) {
                result = word;
            } else if (entry.struct === 'exp') {
                const parsed = parseExpWord(entry.word);
                result = parsed === null ? word : `exp(${parsed.base} ${parsed.power})`;
            } else if (isBinOp(entry.struct)) {
                const mod = entry.mod === '' ? '' : ` ${entry.mod}`;
                result = `${entry.struct}(${this.key(entry.c1)} ${this.key(entry.c2)}${mod})`;
            } else if (isUnOp(entry.struct)) {
                result = `${entry.struct}(${this.key(entry.c1)})`;
            } else {
                result = word;
            }
        } finally {
            this.resolvingKeys.delete(word);
        }
        this.keyCache.set(word, result);
        return result;
    }

    /** 供 UI 展示的构件名列表（中文名优先）。 */
    componentNames(entry: WordEntry): { name: string; zh: string; word: string }[] {
        if (isBinOp(entry.struct)) {
            return [entry.c1, entry.c2]
                .filter(Boolean)
                .map((word) => ({ word, name: word, zh: this.byWord.get(word)?.zh ?? word }));
        }
        if (isUnOp(entry.struct) || entry.struct === 'exp') {
            const base = entry.struct === 'exp' ? (parseExpWord(entry.word)?.base ?? '') : entry.c1;
            return base
                ? [{ word: base, name: base, zh: this.byWord.get(base)?.zh ?? base }]
                : [];
        }
        return [];
    }
}
