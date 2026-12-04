import raw from './words.json';
import { Dictionary, type WordEntry } from '../xing/dictionary';

/** 全部词条（1408 个），来自社区中文词典。 */
export const WORDS = raw as WordEntry[];

export const dictionary = new Dictionary(WORDS);

/** 基础字（独体笔画），按中文名排序。 */
export const BASE_WORDS = dictionary
    .baseWords()
    .slice()
    .sort((a, b) => a.zh.localeCompare(b.zh, 'zh-Hans-CN'));
