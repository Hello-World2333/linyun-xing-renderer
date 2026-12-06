/** Top-level expression spans, independent of whitespace and nested function depth. */
export interface DslCellSpan { from: number; to: number; row: number; col: number }

export function dslCellSpans(text: string): DslCellSpan[] {
    const spans: DslCellSpan[] = [];
    let row = 0;
    let col = 0;
    let pos = 0;
    while (pos < text.length) {
        if (/\s/.test(text[pos])) { pos++; continue; }
        const from = pos;
        if (text[pos] === '|') {
            pos++;
        } else {
            // Parser 接受无空白邻接：head|head、d(head)head、line()head。
            // 先读完整标识符；函数仅在 '(' 紧邻名字时成立，与 Parser 一致。
            while (pos < text.length && /[A-Za-z0-9_.]/.test(text[pos])) pos++;
            if (text[pos] === '(') {
                let depth = 0;
                do {
                    const char = text[pos++];
                    if (char === '(') depth++;
                    if (char === ')') depth--;
                } while (pos < text.length && depth > 0);
            }
            // 非法 DSL 也必须持续前进，编辑中的单个未知字符不吞掉下一格。
            if (pos === from) pos++;
        }
        const to = pos;
        if (/^line\(\s*\)$/.test(text.slice(from, to))) { row++; col = 0; }
        else spans.push({ from, to, row, col: col++ });
    }
    return spans;
}

export function dslCellAt(text: string, cursor: number): { row: number; col: number } | null {
    const spans = dslCellSpans(text);
    // 半开区间确保无空白邻接边界归属后一个表达式。
    const span = spans.find((item) => cursor >= item.from && cursor < item.to)
        ?? spans.find((item) => cursor === item.to && /\s/.test(text[cursor] ?? ''))
        ?? spans.find((item) => item.from >= cursor)
        ?? (cursor === text.length ? spans.at(-1) : undefined);
    return span ? { row: span.row, col: span.col } : null;
}
