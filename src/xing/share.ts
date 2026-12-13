import { XingError } from '../i18n/errors';
/** 防剧透分享格式：ASCII DSL 的大写十六进制，无前缀。 */
export function encodeSpoilerDsl(dsl: string): string {
    if (!/^[\x00-\x7F]*$/.test(dsl)) throw new XingError('share.asciiOnly');
    return Array.from(dsl, (character) => character.charCodeAt(0).toString(16).padStart(2, '0').toUpperCase()).join('');
}

export function decodeSpoilerDsl(encoded: string): string {
    const hex = encoded.trim();
    if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9A-F]+$/.test(hex)) {
        throw new XingError('share.invalidCode');
    }
    let dsl = '';
    for (let index = 0; index < hex.length; index += 2) {
        const code = Number.parseInt(hex.slice(index, index + 2), 16);
        if (code > 0x7F || (code < 0x20 && code !== 9 && code !== 10 && code !== 13) || code === 0x7F) {
            throw new XingError('share.notAsciiDsl');
        }
        dsl += String.fromCharCode(code);
    }
    return dsl;
}
