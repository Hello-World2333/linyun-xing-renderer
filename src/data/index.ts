import raw from './words.json';
import { Dictionary, type WordEntry } from '../xing/dictionary';

import { canonicalWordName } from '../xing/wordNames';

/** 原始游戏键名保留在数据中，对外使用符合 DSL 字符集的词名。 */
export const WORDS: WordEntry[] = (raw as WordEntry[]).map((entry) => ({
    ...entry,
    word: canonicalWordName(entry.word),
    c1: entry.struct === 's' || entry.struct === 'solid' ? entry.c1 : canonicalWordName(entry.c1),
    c2: canonicalWordName(entry.c2),
}));

export const dictionary = new Dictionary(WORDS);

/** 基础字（独体笔画），按中文名排序。 */
export const BASE_WORDS = dictionary
    .baseWords()
    .slice()
    .sort((a, b) => a.zh.localeCompare(b.zh, 'zh-Hans-CN'));
