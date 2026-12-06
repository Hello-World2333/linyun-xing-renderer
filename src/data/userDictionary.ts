import { Dictionary, type WordEntry } from '../xing/dictionary';
import { isSingleGlyph, parseDsl, type Node } from '../xing/dsl';
import { compose, exponent, repeat, MODIFIER_FLAGS, type Shape } from '../xing/geometry';

export const USER_DICTIONARY_KEY = 'xing-user-dictionary-v1';
export interface EntryDraft {
    word: string;
    zh: string;
    gloss: string;
    note: string;
    /** 不传则保留原字形。DSL、node、shape 三者最多提供一种。 */
    dsl?: string;
    node?: Node;
    shape?: Shape;
}
interface StorageLike { getItem(key: string): string | null; setItem(key: string, value: string): void }
const textFields = ['word', 'zh', 'gloss', 'en', 'note', 'type', 'struct', 'c1', 'c2', 'mod', 'cat', 'comp'] as const;
const message = (error: unknown) => error instanceof Error ? error.message : String(error);

/** 严格验证并复制，拒绝无穷坐标、空字形和过大的输入。 */
export function validateUserShape(value: unknown): Shape {
    if (!Array.isArray(value) || value.length === 0 || value.length > 2048) throw new Error('字形必须有 1–2048 笔');
    let count = 0;
    return value.map((stroke: unknown) => {
        if (!Array.isArray(stroke) || stroke.length === 0) throw new Error('字形中存在空笔画');
        count += stroke.length;
        if (count > 20000) throw new Error('字形坐标过多');
        return stroke.map((point: unknown) => {
            if (!Array.isArray(point) || point.length !== 2 || !point.every((n: unknown) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 10000)) throw new Error('字形坐标无效');
            return [point[0], point[1]];
        });
    });
}
/** 防止超大指数、深层/循环节点或重复展开在求值阶段耗尽资源。 */
export function evaluateUserNode(node: Node, dictionary: Dictionary): Shape {
    let budget = 20000;
    const visit = (item: Node, depth: number): void => {
        if (--budget < 0 || depth > 64) throw new Error('字形结构过大或嵌套过深');
        if (item.kind === 'blank' || item.kind === 'line') throw new Error('字形不能包含空格子或换行');
        if (item.kind === 'exp' && (!Number.isInteger(item.power) || Math.abs(item.power) > 64)) throw new Error('用户字形的指数必须为 -64 到 64 的整数');
        if (item.kind === 'bin') { visit(item.a, depth + 1); visit(item.b, depth + 1); }
        else if (item.kind === 'un' || item.kind === 'exp') visit(item.a, depth + 1);
    };
    visit(node, 0);
    // 每级重复最多四倍，实际中间字形也需限额；避免先生成指数级数组再验证。
    const evaluate = (item: Node): Shape => {
        if (item.kind === 'word') return validateUserShape(dictionary.shape(item.word));
        if (item.kind === 'bin') return validateUserShape(compose(evaluate(item.a), evaluate(item.b), item.op, item.rawMod ?? (item.mod ? MODIFIER_FLAGS[item.mod] : '')));
        if (item.kind === 'un') return validateUserShape(repeat(evaluate(item.a), item.op));
        if (item.kind === 'exp') return validateUserShape(exponent(evaluate(item.a), item.power));
        throw new Error('不是完整字形');
    };
    return evaluate(node);
}
function validateEntry(value: unknown): WordEntry {
    if (value === null || typeof value !== 'object') throw new Error('词条格式无效');
    const record = value as Record<string, unknown>;
    const result = {} as WordEntry;
    for (const key of textFields) {
        if (typeof record[key] !== 'string' || (record[key] as string).length > 50000) throw new Error(`词条字段 ${key} 无效`);
        result[key] = record[key] as string;
    }
    if (!/^[A-Za-z0-9_.]{1,100}$/.test(result.word) || !result.zh.trim()) throw new Error('词名须为 1–100 个英文字母、数字、下划线或点，中文名不能为空');
    if (record.num !== null && (typeof record.num !== 'number' || !Number.isFinite(record.num))) throw new Error('数值无效');
    result.num = record.num as number | null;
    if (record.userShape !== undefined) result.userShape = validateUserShape(record.userShape);
    return result;
}

/** 所有写入先持久化再发布；失败时保留当前内存数据，错误通过订阅和 UI 呈现。 */
export class UserDictionaryStore {
    private users = new Map<string, WordEntry>();
    private listeners = new Set<() => void>();
    private revision = 0;
    private error: string | null = null;
    private readonly builtins: WordEntry[];
    private readonly builtinMap: Map<string, WordEntry>;
    private readonly dictionary: Dictionary;
    private readonly baseWords: WordEntry[];
    private readonly storage: () => StorageLike;
    constructor(dictionary: Dictionary, baseWords: WordEntry[], storage: () => StorageLike) {
        this.dictionary = dictionary;
        this.baseWords = baseWords;
        this.storage = storage;
        this.builtins = dictionary.entries.map((entry) => ({ ...entry }));
        this.builtinMap = new Map(this.builtins.map((entry) => [entry.word, entry]));
        try {
            const saved = storage().getItem(USER_DICTIONARY_KEY);
            if (saved !== null) this.publish(this.decode(saved));
        } catch (error) { this.error = `读取用户字典失败：${message(error)}。原存储未被覆盖，可导入备份恢复。`; }
    }
    subscribe = (listener: () => void): (() => void) => { this.listeners.add(listener); return () => this.listeners.delete(listener); };
    getRevision = (): number => this.revision;
    getError = (): string | null => this.error;
    isUser = (word: string): boolean => this.users.has(word);
    isBuiltin = (word: string): boolean => this.builtinMap.has(word);
    private notify(): void { this.revision += 1; for (const listener of this.listeners) listener(); }
    private combined(users: Map<string, WordEntry>): WordEntry[] {
        return [...this.builtins.map((entry) => users.get(entry.word) ?? entry), ...[...users.values()].filter((entry) => !this.builtinMap.has(entry.word))];
    }
    private validate(users: Map<string, WordEntry>): void {
        const candidate = new Dictionary(this.combined(users));
        // 同时检查依赖用户条目的内置词，避免导入缺失引用或环污染索引。
        for (const entry of candidate.entries) { candidate.shape(entry.word); candidate.key(entry.word); }
    }
    private decode(text: string): Map<string, WordEntry> {
        if (text.length > 10_000_000) throw new Error('字典文件超过 10 MB');
        const data = JSON.parse(text);
        if (data?.version !== 1 || !Array.isArray(data.entries) || data.entries.length > 5000) throw new Error('不支持的用户字典格式');
        const entries: WordEntry[] = data.entries.map(validateEntry);
        const users = new Map(entries.map((entry) => [entry.word, entry]));
        if (users.size !== entries.length) throw new Error('用户字典包含重复词名');
        // 新增条目必须是独立快照；覆盖可保留原始结构但不可任意注入结构。
        for (const entry of entries) {
            if (!entry.userShape) {
                const original = this.builtinMap.get(entry.word);
                if (!original || ['struct', 'c1', 'c2', 'mod'].some((key) => entry[key as keyof WordEntry] !== original[key as keyof WordEntry])) throw new Error(`「${entry.word}」必须提供完整字形快照`);
            } else if (entry.struct !== 'user') throw new Error('快照词条结构必须是 user');
        }
        this.validate(users);
        return users;
    }
    private publish(users: Map<string, WordEntry>): void {
        this.users = users;
        this.dictionary.replaceEntries(this.combined(users));
        this.baseWords.splice(0, this.baseWords.length, ...this.dictionary.baseWords().sort((a, b) => a.zh.localeCompare(b.zh, 'zh-Hans-CN')));
        this.notify();
    }
    private commit(users: Map<string, WordEntry>): void {
        try {
            this.validate(users);
            const encoded = JSON.stringify({ version: 1, entries: [...users.values()] });
            if (encoded.length > 10_000_000) throw new Error('用户字典超过 10 MB');
            this.storage().setItem(USER_DICTIONARY_KEY, encoded);
            this.error = null;
            this.publish(users);
        } catch (error) {
            this.error = `保存用户字典失败：${message(error)}`;
            this.notify();
            throw new Error(this.error);
        }
    }
    save(draft: EntryDraft): void {
        const word = draft.word.trim();
        const previous = this.dictionary.get(word);
        let shape: Shape | undefined;
        if ([draft.dsl, draft.node, draft.shape].filter((value) => value !== undefined).length > 1) throw new Error('请只提供一种字形来源');
        if (draft.dsl !== undefined) {
            if (draft.dsl.length > 50000) throw new Error('DSL 太长');
            const nodes = parseDsl(draft.dsl, this.dictionary);
            if (!isSingleGlyph(nodes)) throw new Error('请提供一个完整字形，不能包含空格子或换行');
            shape = evaluateUserNode(nodes[0], this.dictionary);
        } else if (draft.node !== undefined) shape = evaluateUserNode(draft.node, this.dictionary);
        else if (draft.shape !== undefined) shape = validateUserShape(draft.shape);
        if (!previous && !shape) throw new Error('新字必须提供完整字形或 DSL');
        const entry = validateEntry({ ...(previous ?? { en: '', type: '自造', cat: '用户字典', num: null, comp: '', struct: 'user', c1: '', c2: '', mod: '' }), word, zh: draft.zh.trim(), gloss: draft.gloss, note: draft.note,
            ...(shape ? { userShape: shape, struct: 'user', c1: '', c2: '', mod: '', comp: draft.dsl ?? '用户保存的完整字形快照' } : {}) });
        const users = new Map(this.users);
        users.set(word, entry);
        this.commit(users);
    }
    remove(word: string): void { const users = new Map(this.users); users.delete(word); this.commit(users); }
    exportJson(): string { return JSON.stringify({ version: 1, entries: [...this.users.values()] }, null, 2); }
    /** 导入使用合并语义，同名条目由文件覆盖；整批验证与写入，失败不改变当前数据。 */
    importJson(text: string): void { const imported = this.decode(text); this.commit(new Map([...this.users, ...imported])); }
}
