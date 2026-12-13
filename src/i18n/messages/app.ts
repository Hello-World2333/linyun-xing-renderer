export const appZh = {
    'app.title': '林芸的兴语渲染器',
    'app.description': '兴语字形拼装、DSL 实时渲染与字典查询',
    'app.locale.menuTitle': '语言',
    'app.locale.zh': '中文',
    'app.locale.en': 'English',
} as const;

export const appEn: Record<keyof typeof appZh, string> = {
    'app.title': "Linyun's Xing Renderer",
    'app.description': 'Compose Xing glyphs, render XCL live, and look up words in the dictionary',
    'app.locale.menuTitle': 'Language',
    'app.locale.zh': '中文',
    'app.locale.en': 'English',
};
