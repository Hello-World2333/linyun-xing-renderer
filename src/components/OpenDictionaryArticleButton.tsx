import { createContext, useContext } from 'react';
import { Button } from 'antd';
import { BookOutlined } from '@ant-design/icons';
import { dictionary } from '../data';
import { nodeKey, type Node } from '../xing/dsl';
import type { DictionaryArticle } from '../xing/dictionaryArticles';
import { DictionaryArticlesContext } from './DictionaryArticleData';

/** App 将用户编写的字典条目定位到文章库原文。 */
export const DictionaryArticleNavigationContext = createContext<((article: DictionaryArticle) => void) | null>(null);

export function OpenDictionaryArticleButton({ node, compact = false }: {
    node: Node;
    compact?: boolean;
}) {
    const article = useContext(DictionaryArticlesContext).get(nodeKey(node, dictionary));
    const openArticle = useContext(DictionaryArticleNavigationContext);
    if (!article) return null;

    return <Button
        size={compact ? 'middle' : 'small'}
        style={compact ? { width: 40, minWidth: 40, height: 40, padding: 0 } : undefined}
        className="open-dictionary-article"
        icon={<BookOutlined aria-hidden="true" />}
        title="打开字典条目"
        aria-label="打开字典条目"
        draggable={false}
        disabled={!openArticle}
        onDoubleClick={event => event.stopPropagation()}
        onClick={event => {
            event.stopPropagation();
            openArticle?.(article);
        }}
    >{compact ? null : '词条'}</Button>;
}
