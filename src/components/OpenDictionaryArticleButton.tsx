import { createContext, useContext } from 'react';
import { Button } from 'antd';
import { BookOutlined } from '@ant-design/icons';
import { dictionary } from '../data';
import { nodeKey, type Node } from '../xing/dsl';
import type { DictionaryArticle } from '../xing/dictionaryArticles';
import { DictionaryArticlesContext } from './DictionaryArticleData';

/** App 将自定义条目定位到文章库原文；内置词仍走词详情抽屉。 */
export const DictionaryArticleNavigationContext = createContext<((article: DictionaryArticle) => void) | null>(null);

export function OpenDictionaryArticleButton({ node, onOpenWord, compact = false }: {
    node: Node;
    onOpenWord?: (word: string) => void;
    compact?: boolean;
}) {
    const article = useContext(DictionaryArticlesContext).get(nodeKey(node, dictionary));
    const openArticle = useContext(DictionaryArticleNavigationContext);
    const word = node.kind === 'word' && dictionary.get(node.word) ? node.word : undefined;
    if (!article && (!word || !onOpenWord)) return null;

    return <Button
        size="small"
        className="open-dictionary-article"
        icon={<BookOutlined aria-hidden="true" />}
        title="打开字典条目"
        aria-label="打开字典条目"
        draggable={false}
        disabled={article ? !openArticle : false}
        onDoubleClick={event => event.stopPropagation()}
        onClick={event => {
            event.stopPropagation();
            if (article) openArticle?.(article);
            else if (word) onOpenWord?.(word);
        }}
    >{compact ? '词条' : '打开字典条目'}</Button>;
}
