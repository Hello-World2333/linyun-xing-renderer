import type { BinOp, Modifier, UnOp } from '../xing/geometry';

export const BIN_LABELS: Record<BinOp, string> = {
    lr: '左右拼接',
    ud: '上下拼接',
    oi: '内嵌',
    ou: '内嵌·上靠',
    od: '内嵌·下靠',
    ol: '内嵌·左靠',
    or: '内嵌·右靠',
    our: '内嵌·右上',
    oul: '内嵌·左上',
    odr: '内嵌·右下',
    odl: '内嵌·左下',
    over: '完全重叠',
};

export const UN_LABELS: Record<UnOp, string> = {
    d: '左右双联',
    vd: '上下双联',
    t: '三联',
    q: '四联',
    shrink: '缩小',
    flr: '左右镜像',
    fud: '上下镜像',
    fb: '旋转 180°',
};

export const MODIFIER_LABELS: Record<Modifier, string> = {
    eq: '等大',
    first: '前半更大',
    second: '后半更大',
    spaced: '间距大',
    // 游戏 n=0.05（最小），z=0.1（小）；保留既有 DSL 标志的渲染含义。
    tight: '间距最小',
    tighter: '间距小',
    more: '内层更大',
    less: '内层更小',
    tiny: '内层最小',
};
