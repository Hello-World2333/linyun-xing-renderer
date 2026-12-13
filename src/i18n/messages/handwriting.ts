export const handwritingZh = {
    'handwriting.title': '手写搜索',
    'handwriting.padAria': '手写字形画板',
    'handwriting.undo': '撤销',
    'handwriting.clear': '清除',
    'handwriting.noMatch': '没找到相近的字，多写几笔或换个写法',
} as const;

export const handwritingEn: Record<keyof typeof handwritingZh, string> = {
    'handwriting.title': 'Handwriting search',
    'handwriting.padAria': 'Handwriting pad',
    'handwriting.undo': 'Undo',
    'handwriting.clear': 'Clear',
    'handwriting.noMatch': 'No similar glyph found. Add more strokes or try a different shape.',
};
