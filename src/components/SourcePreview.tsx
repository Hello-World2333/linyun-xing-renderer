import { useLayoutEffect, useRef, useState } from 'react';
import { EyeOutlined } from '@ant-design/icons';
import type { EditorNode } from '../xing/editor';
import type { RenderSettings } from '../xing/renderSettings';
import { RenderView } from './GridEditor';
import { RenderSettingsPanel } from './RenderSettings';
import { useT } from '../i18n';

export interface SourcePreviewProps {
    rows: EditorNode[][];
    highlight: { row: number; col: number } | null;
    renderSettings: RenderSettings;
    onSettingsChange: (settings: RenderSettings) => void;
    error: boolean;
    onPick: (row: number, col: number) => void;
}

export function SourcePreview({ rows, highlight, renderSettings, onSettingsChange, error, onPick }: SourcePreviewProps) {
    const t = useT();
    const paperRef = useRef<HTMLDivElement>(null);
    const [keyboardCell, setKeyboardCell] = useState<{ row: number; col: number } | null>(null);
    const highlightedRow = highlight?.row;
    const highlightedCol = highlight?.col;

    useLayoutEffect(() => {
        const paper = paperRef.current;
        if (!paper || highlightedRow === undefined || highlightedCol === undefined) return;

        const followHighlight = () => {
            const row = paper.querySelectorAll('.render-row').item(highlightedRow);
            const cell = row?.children.item(highlightedCol);
            if (!cell?.matches('.render-cell')) return;

            const viewport = paper.getBoundingClientRect();
            const target = cell.getBoundingClientRect();
            const left = viewport.left + paper.clientLeft;
            const top = viewport.top + paper.clientTop;
            const right = left + paper.clientWidth;
            const bottom = top + paper.clientHeight;
            const margin = 16;

            // Adjust this viewport only; scrollIntoView would also scroll page ancestors.
            if (target.width + margin * 2 > paper.clientWidth || target.left < left + margin) {
                paper.scrollLeft += target.left - left - margin;
            } else if (target.right > right - margin) {
                paper.scrollLeft += target.right - right + margin;
            }
            if (target.height + margin * 2 > paper.clientHeight || target.top < top + margin) {
                paper.scrollTop += target.top - top - margin;
            } else if (target.bottom > bottom - margin) {
                paper.scrollTop += target.bottom - bottom + margin;
            }
        };

        followHighlight();
        const observer = new ResizeObserver(followHighlight);
        observer.observe(paper);
        const view = paper.querySelector('.render-view');
        if (view) observer.observe(view);
        return () => observer.disconnect();
    }, [rows, highlightedRow, highlightedCol, renderSettings]);

    return (
        <section className="source-preview-panel panel" aria-label={t('source.livePreview')}>
            <div className="panel-title">
                <span><EyeOutlined aria-hidden="true" /> {t('source.livePreview')}</span>
                <span className="source-preview-location" role="status">
                    {highlight
                        ? t('source.locatedAt', { row: highlight.row + 1, col: highlight.col + 1 })
                        : t('source.followCursor')}
                </span>
            </div>
            <RenderSettingsPanel value={renderSettings} onChange={onSettingsChange} />
            <div className={`source-preview-status${error ? ' source-preview-error' : ''}`} role="status"
                title={error ? t('source.errorStatus') : t('source.liveStatus')}>
                {error ? t('source.errorStatus') : t('source.liveStatus')}
            </div>
            <div
                className="source-preview-paper render-paper"
                ref={paperRef}
                style={{ background: renderSettings.background, overflow: 'auto', overscrollBehavior: 'contain' }}
                tabIndex={0}
                onFocus={() => setKeyboardCell(highlight ?? { row: 0, col: 0 })}
                onBlur={() => setKeyboardCell(null)}
                onKeyDown={(event) => {
                    if (event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return;
                    const current = keyboardCell ?? highlight ?? { row: 0, col: 0 };
                    if (event.key === 'Enter') { event.preventDefault(); onPick(current.row, current.col); return; }
                    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
                    event.preventDefault();
                    const row = Math.max(0, Math.min(rows.length - 1, current.row + (event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0)));
                    const col = Math.max(0, Math.min((rows[row]?.length ?? 1) - 1, current.col + (event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0)));
                    setKeyboardCell({ row, col });
                    const cell = paperRef.current?.querySelectorAll('.render-row').item(row)?.children.item(col);
                    const paper = paperRef.current;
                    if (paper && cell) {
                        const target = cell.getBoundingClientRect();
                        const viewport = paper.getBoundingClientRect();
                        if (target.left < viewport.left) paper.scrollLeft += target.left - viewport.left;
                        else if (target.right > viewport.right) paper.scrollLeft += target.right - viewport.right;
                        if (target.top < viewport.top) paper.scrollTop += target.top - viewport.top;
                        else if (target.bottom > viewport.bottom) paper.scrollTop += target.bottom - viewport.bottom;
                    }
                }}
                role="region"
                aria-label={t('source.previewRegionAria')}
            >
                <RenderView
                    rows={rows}
                    highlight={keyboardCell ?? highlight}
                    onPick={onPick}
                    renderSettings={renderSettings}
                    fg={renderSettings.stroke}
                    bg={renderSettings.background}
                />
            </div>
        </section>
    );
}
