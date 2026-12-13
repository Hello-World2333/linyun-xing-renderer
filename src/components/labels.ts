import type { BinOp, Modifier, UnOp } from '../xing/geometry';
import type { MessageKey } from '../i18n';

/** 结构函数与修饰符的界面名称；XCL 里的 id（lr / oi / exp …）不翻译。 */
export const BIN_LABEL_KEYS: Record<BinOp, MessageKey> = {
    lr: 'labels.bin.lr',
    ud: 'labels.bin.ud',
    oi: 'labels.bin.oi',
    ou: 'labels.bin.ou',
    od: 'labels.bin.od',
    ol: 'labels.bin.ol',
    or: 'labels.bin.or',
    our: 'labels.bin.our',
    oul: 'labels.bin.oul',
    odr: 'labels.bin.odr',
    odl: 'labels.bin.odl',
    over: 'labels.bin.over',
};

export const UN_LABEL_KEYS: Record<UnOp, MessageKey> = {
    d: 'labels.un.d',
    vd: 'labels.un.vd',
    t: 'labels.un.t',
    q: 'labels.un.q',
    shrink: 'labels.un.shrink',
    flr: 'labels.un.flr',
    fud: 'labels.un.fud',
    fb: 'labels.un.fb',
};

export const MODIFIER_LABEL_KEYS: Record<Modifier, MessageKey> = {
    eq: 'labels.modifier.eq',
    first: 'labels.modifier.first',
    second: 'labels.modifier.second',
    spaced: 'labels.modifier.spaced',
    tight: 'labels.modifier.tight',
    tighter: 'labels.modifier.tighter',
    more: 'labels.modifier.more',
    less: 'labels.modifier.less',
    tiny: 'labels.modifier.tiny',
};
