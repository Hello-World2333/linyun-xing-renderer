import { useContext } from 'react';
import { Button, Tag } from 'antd';
import { nodeKey } from '../xing/dsl';
import { dictionary } from '../data';
import { DictionaryArticleData, DictionaryArticlesContext } from './DictionaryArticleData';
import { OpenDictionaryArticleButton } from './OpenDictionaryArticleButton';
import './DictionaryCards.css';
import { EditOutlined, PlusOutlined } from '@ant-design/icons';
import type { NotedGlyph } from '../xing/notedGlyphs';
import { Glyph } from './Glyph';
import { useT } from '../i18n';

/** 备注字形复用完整 DSL；字典条目通过独立按钮打开。 */
export function NotedGlyphCard({ glyph, onUseGlyph, variant = 'card' }: {
    glyph: NotedGlyph;
    onUseGlyph: (dsl: string) => void;
    variant?: 'row' | 'card' | 'exact';
}) {
    const t = useT();
    const article = useContext(DictionaryArticlesContext).get(nodeKey(glyph.node, dictionary));
    const row = variant === 'row';
    const exact = variant === 'exact';
    return (
        <div
            className={row ? 'palette-row' : exact ? 'exact-card' : 'entry-card'}
            data-noted-glyph={glyph.key}
            data-glyph-dsl={glyph.dsl}
            role="button"
            tabIndex={0}
            aria-label={t('dictionary.useNotedGlyph', { note: glyph.note })}
            draggable
            onDragStart={(event) => {
                event.dataTransfer.setData('text/xing-dsl', glyph.dsl);
                event.dataTransfer.setData('text/plain', glyph.dsl);
                event.dataTransfer.effectAllowed = 'copy';
            }}
            onClick={() => onUseGlyph(glyph.dsl)}
            onKeyDown={(event) => {
                if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
                    event.preventDefault();
                    onUseGlyph(glyph.dsl);
                }
            }}
            title={glyph.note}
        >
            <div className={row ? undefined : 'entry-card-glyph'}>
                <Glyph shape={glyph.shape} size={row ? 34 : exact ? 116 : 58} background={row ? undefined : '#0d0d10'} />
            </div>
            <div className={row ? 'palette-row-text' : undefined}>
                <Tag className="noted-glyph-tag">{t('dictionary.notedGlyph')}</Tag>
                <div className={row ? 'palette-zh' : exact ? 'exact-note' : 'entry-card-note'} title={glyph.note}>
                    <EditOutlined aria-hidden="true" /> {glyph.note}
                </div>
                {!row && article && <DictionaryArticleData article={article} />}
            </div>
            <div className={row ? 'palette-row-actions' : 'dictionary-card-actions'}>
                <OpenDictionaryArticleButton node={glyph.node} compact={row} />
                <Button
                    size={row ? 'middle' : 'small'}
                    type={row ? 'default' : exact ? 'primary' : 'link'}
                    className={row ? 'palette-row-use' : exact ? undefined : 'entry-card-use'}
                    draggable={false}
                    icon={<PlusOutlined aria-hidden="true" />}
                    title={t('dictionary.useNotedGlyph', { note: glyph.note })}
                    aria-label={t('dictionary.useNotedGlyph', { note: glyph.note })}
                    style={row ? { flexShrink: 0, width: 40, minWidth: 40, height: 40, padding: 0 } : undefined}
                    onClick={(event) => {
                        event.stopPropagation();
                        onUseGlyph(glyph.dsl);
                    }}
                >{row ? null : t('common.use')}</Button>
            </div>
        </div>
    );
}
