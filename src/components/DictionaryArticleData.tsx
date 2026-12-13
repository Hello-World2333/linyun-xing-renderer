import { createContext } from 'react';
import { Space, Tag, Typography } from 'antd';
import { dictionary } from '../data';
import { evalNode, nodeToDsl, type Node } from '../xing/dsl';
import type { DictionaryArticle } from '../xing/dictionaryArticles';
import { Glyph } from './Glyph';
import { useT } from '../i18n';

export const DictionaryArticlesContext = createContext<ReadonlyMap<string, DictionaryArticle>>(new Map());

function GlyphLine({ nodes }: { nodes: Node[] }) {
    return <Space wrap size={6}>{nodes.map((node, index) => <span key={index} title={nodeToDsl(node)}><Glyph shape={evalNode(node, dictionary)} size={30} /></span>)}</Space>;
}

export function DictionaryArticleData({ article, fallbackBody }: { article: DictionaryArticle; fallbackBody?: string }) {
    const t = useT();
    return <div className="dictionary-article-data" onClick={event => event.stopPropagation()} style={{ display: 'grid', gap: 8, marginTop: 8, maxWidth: '100%' }}>
        <Tag color="gold" style={{ justifySelf: 'start', width: 'fit-content', maxWidth: '100%', whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{article.typeKeys.map(key => t(key)).join(t('common.typeSeparator'))}</Tag>
        <Typography.Text type="secondary">{t('common.components')}</Typography.Text>
        <GlyphLine nodes={article.components} />
        <Typography.Text type="secondary">{t('common.body')}</Typography.Text>
        {article.body.map((nodes, index) => <GlyphLine key={index} nodes={nodes} />)}
        {!article.body.length && fallbackBody && <Typography.Text style={{ overflowWrap: 'anywhere' }}>{fallbackBody}</Typography.Text>}
    </div>;
}
