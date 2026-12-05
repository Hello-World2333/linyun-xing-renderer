/** 游戏内部词名转为 DSL 标识符；旧存档中的名字仍可查字典。 */
export function canonicalWordName(word: string): string {
    return word.replace(/^:/, '').replace(/e-(\d+)$/, 'en$1').replaceAll('-', '_');
}
