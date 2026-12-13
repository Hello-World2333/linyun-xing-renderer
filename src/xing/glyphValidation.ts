import { XingError } from '../i18n/errors';
import type { Dictionary } from './dictionary';
import type { Node } from './dsl';
import { compose, exponent, repeat, MODIFIER_FLAGS, type Shape } from './geometry';

/** 严格验证并复制，拒绝无穷坐标、空字形和过大的输入。 */
export function validateUserShape(value: unknown): Shape {
    if (!Array.isArray(value) || value.length === 0 || value.length > 2048) throw new XingError('glyph.strokeCount');
    let count = 0;
    return value.map((stroke: unknown) => {
        if (!Array.isArray(stroke) || stroke.length === 0) throw new XingError('glyph.emptyStroke');
        count += stroke.length;
        if (count > 20000) throw new XingError('glyph.tooManyCoordinates');
        return stroke.map((point: unknown) => {
            if (!Array.isArray(point) || point.length !== 2 || !point.every((n: unknown) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 10000)) throw new XingError('glyph.invalidCoordinate');
            return [point[0], point[1]];
        });
    });
}
/** 防止超大指数、深层/循环节点或重复展开在求值阶段耗尽资源。 */
export function evaluateUserNode(node: Node, dictionary: Dictionary): Shape {
    if (node.kind === 'blank' || node.kind === 'line') throw new XingError('glyph.notComplete');
    let budget = 20000;
    const visit = (item: Node, depth: number): void => {
        if (--budget < 0 || depth > 64) throw new XingError('glyph.tooLarge');
        if (item.kind === 'line') throw new XingError('glyph.containsLine');
        if (item.kind === 'exp' && (!Number.isInteger(item.power) || Math.abs(item.power) > 64)) throw new XingError('glyph.expRange');
        if (item.kind === 'bin') { visit(item.a, depth + 1); visit(item.b, depth + 1); }
        else if (item.kind === 'un' || item.kind === 'exp') visit(item.a, depth + 1);
    };
    visit(node, 0);
    // 每级重复最多四倍，实际中间字形也需限额；避免先生成指数级数组再验证。
    // 空槽及只含空槽的组合均合法；非空结果仍逐级执行坐标与大小校验。
    const validateResult = (shape: Shape): Shape => shape.length === 0 ? [] : validateUserShape(shape);
    const evaluate = (item: Node): Shape => {
        if (item.kind === 'blank') return [];
        if (item.kind === 'word') return validateUserShape(dictionary.shape(item.word));
        if (item.kind === 'bin') return validateResult(compose(evaluate(item.a), evaluate(item.b), item.op, item.rawMod ?? (item.mod ? MODIFIER_FLAGS[item.mod] : '')));
        if (item.kind === 'un') return validateResult(repeat(evaluate(item.a), item.op));
        if (item.kind === 'exp') return validateResult(exponent(evaluate(item.a), item.power));
        throw new XingError('glyph.notComplete');
    };
    return evaluate(node);
}
