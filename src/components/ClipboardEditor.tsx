import { useEffect, useRef, useState } from 'react';
import { Button, Typography } from 'antd';
import { CellCanvas, readPayload, type DropPayload } from './GridEditor';
import { isNativeCopyTarget, orderedCells, type CellAddress, type CellBatch } from './multiselect';
import type { EditorNode } from '../xing/editor';
import { useT } from '../i18n';

export interface ClipboardEditorProps {
    clip: EditorNode[];
    /** Undefined appends; an index inserts before that item; a nonempty path replaces a parameter. */
    onDrop: (index: number | undefined, path: number[], payload: DropPayload) => void;
    onUse: (index: number) => void;
    onDelete: (index: number) => void;
    onCopy: (cells: CellAddress[]) => void;
    /** Clipboard addresses always use row 0 and the item index as col. */
    selectedCells?: CellAddress[];
    onSelectedCellsChange?: (cells: CellAddress[]) => void;
    useDisabled?: boolean;
    size?: number;
}

type Marquee = { left: number; top: number; width: number; height: number };
type MarqueeDrag = { pointerId: number; x: number; y: number; clientX: number; clientY: number };

/** Selection and drag UI only; App owns clipboard contents and history. */
export function ClipboardEditor({
    clip, onDrop, onUse, onDelete, onCopy, selectedCells, onSelectedCellsChange,
    useDisabled = false, size = 120,
}: ClipboardEditorProps) {
    const t = useT();
    const [localSelection, setLocalSelection] = useState<CellAddress[]>([]);
    const selected = orderedCells(selectedCells ?? localSelection).filter(({ row, col }) => row === 0 && col < clip.length);
    const selectedKeys = new Set(selected.map(({ col }) => col));
    const [pathSelection, setPathSelection] = useState<{ index: number; path: number[] } | null>(null);
    const [marquee, setMarquee] = useState<Marquee | null>(null);
    const rootRef = useRef<HTMLDivElement>(null);
    const dragRef = useRef<MarqueeDrag | null>(null);
    const suppressClickRef = useRef(false);
    const select = (cells: CellAddress[]) => {
        setLocalSelection(cells);
        onSelectedCellsChange?.(cells);
    };

    useEffect(() => {
        const copy = (event: KeyboardEvent) => {
            if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'c' || isNativeCopyTarget(event.target) || !selected.length) return;
            event.preventDefault();
            onCopy(selected);
        };
        window.addEventListener('keydown', copy);
        return () => window.removeEventListener('keydown', copy);
    }, [selectedCells, localSelection, clip, onCopy]);

    const finishMarquee = () => {
        const drag = dragRef.current;
        dragRef.current = null;
        setMarquee(null);
        if (drag && rootRef.current?.hasPointerCapture(drag.pointerId)) rootRef.current.releasePointerCapture(drag.pointerId);
    };
    useEffect(() => {
        const cancel = () => finishMarquee();
        window.addEventListener('blur', cancel);
        return () => window.removeEventListener('blur', cancel);
    }, []);

    const updateMarquee = () => {
        const root = rootRef.current;
        const drag = dragRef.current;
        if (!root || !drag) return;
        const rect = root.getBoundingClientRect();
        const x = drag.clientX - rect.left - root.clientLeft + root.scrollLeft;
        const y = drag.clientY - rect.top - root.clientTop + root.scrollTop;
        const box = { left: Math.min(x, drag.x), top: Math.min(y, drag.y), width: Math.abs(x - drag.x), height: Math.abs(y - drag.y) };
        setMarquee(box);
        const cells: CellAddress[] = [];
        for (const cell of root.querySelectorAll<HTMLElement>('[data-clip-index]')) {
            const cr = cell.getBoundingClientRect();
            const left = cr.left - rect.left - root.clientLeft + root.scrollLeft;
            const top = cr.top - rect.top - root.clientTop + root.scrollTop;
            if (left < box.left + box.width && left + cr.width > box.left && top < box.top + box.height && top + cr.height > box.top)
                cells.push({ row: 0, col: Number(cell.dataset.clipIndex) });
        }
        select(orderedCells(cells));
    };
    const acceptDrop = (event: React.DragEvent, index: number | undefined) => {
        event.preventDefault();
        event.stopPropagation();
        onDrop(index, [], readPayload(event));
    };

    return (
        <div
            className="clipboard-row"
            ref={rootRef}
            style={{ position: 'relative', minHeight: size + 24, padding: 12, alignContent: 'flex-start' }}
            onPointerDownCapture={(event) => {
                suppressClickRef.current = false;
                if (event.button !== 0 || event.pointerType !== 'mouse' || !(event.target instanceof Element) || event.target.closest('.clip-square, button, input, textarea, [contenteditable]')) return;
                const root = event.currentTarget;
                const rect = root.getBoundingClientRect();
                event.preventDefault();
                suppressClickRef.current = true;
                const x = event.clientX - rect.left - root.clientLeft + root.scrollLeft;
                const y = event.clientY - rect.top - root.clientTop + root.scrollTop;
                dragRef.current = { pointerId: event.pointerId, x, y, clientX: event.clientX, clientY: event.clientY };
                setMarquee({ left: x, top: y, width: 0, height: 0 });
                select([]);
                root.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
                const drag = dragRef.current;
                if (!drag || drag.pointerId !== event.pointerId) return;
                if (!(event.buttons & 1)) { finishMarquee(); return; }
                event.preventDefault();
                drag.clientX = event.clientX;
                drag.clientY = event.clientY;
                updateMarquee();
            }}
            onPointerUp={(event) => {
                if (dragRef.current?.pointerId !== event.pointerId) return;
                dragRef.current.clientX = event.clientX;
                dragRef.current.clientY = event.clientY;
                updateMarquee();
                finishMarquee();
            }}
            onPointerCancel={finishMarquee}
            onLostPointerCapture={finishMarquee}
            onScroll={updateMarquee}
            onClickCapture={(event) => {
                if (suppressClickRef.current) { event.stopPropagation(); suppressClickRef.current = false; }
            }}
            onDragOver={(event) => event.preventDefault()}
            onDropCapture={(event) => {
                const payload = readPayload(event);
                if (!payload.batch) return;
                const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-clip-index]') : null;
                event.preventDefault();
                event.stopPropagation();
                onDrop(target ? Number(target.dataset.clipIndex) : undefined, [], payload);
            }}
            onDrop={(event) => acceptDrop(event, undefined)}
        >
            {clip.map((node, index) => {
                const isSelected = selectedKeys.has(index);
                return (
                    <div
                        className="clip-square"
                        key={index}
                        data-clip-index={index}
                        aria-selected={isSelected}
                        style={isSelected ? { outline: '3px solid #d9b36c', outlineOffset: -3, backgroundColor: 'rgba(217,179,108,0.12)' } : undefined}
                        draggable
                        onClickCapture={(event) => {
                            if (event.target instanceof Element && event.target.closest('button, .nbox-copy')) return;
                            if (event.ctrlKey || event.metaKey) {
                                event.preventDefault();
                                event.stopPropagation();
                                select(isSelected ? selected.filter(({ col }) => col !== index) : orderedCells([...selected, { row: 0, col: index }]));
                            } else select([{ row: 0, col: index }]);
                        }}
                        onDragStartCapture={(event) => {
                            if (!isSelected || selected.length < 2) return;
                            event.stopPropagation();
                            event.dataTransfer.clearData();
                            event.dataTransfer.setData('text/xing-batch', JSON.stringify({ cells: selected, from: 'clip', copy: event.ctrlKey || event.metaKey } satisfies CellBatch));
                            event.dataTransfer.effectAllowed = 'copyMove';
                        }}
                        onDragStart={(event) => {
                            event.stopPropagation();
                            event.dataTransfer.setData('text/xing-cell', JSON.stringify({ row: 0, col: index, from: 'clip', copy: event.ctrlKey || event.metaKey }));
                            event.dataTransfer.effectAllowed = 'copyMove';
                        }}
                        onDragOver={(event) => event.preventDefault()}
                        onDrop={(event) => acceptDrop(event, index)}
                    >
                        <CellCanvas
                            node={node}
                            cellRef={{ row: 0, col: index }}
                            source="clip"
                            size={size}
                            selectedPath={isSelected && pathSelection?.index === index ? pathSelection.path : null}
                            onSelect={(path) => setPathSelection({ index, path })}
                            onCopy={() => onCopy(isSelected ? selected : [{ row: 0, col: index }])}
                            onDropAt={(path, payload) => onDrop(index, path, payload)}
                            onDropRoot={(payload) => onDrop(index, [], payload)}
                        />
                        <Button className="clip-use" size="small" disabled={useDisabled} onClick={(event) => { event.stopPropagation(); onUse(index); }}>{t('common.use')}</Button>
                        <button type="button" className="cell-close" aria-label={t('editor.removeFromClipboard')} title={t('editor.removeFromClipboard')} onClick={(event) => { event.stopPropagation(); onDelete(index); }}>×</button>
                    </div>
                );
            })}
            {clip.length === 0 ? <Typography.Text type="secondary" style={{ fontSize: 12 }}>{t('editor.clipboardEmpty')}</Typography.Text> : null}
            {marquee ? <div aria-hidden style={{ position: 'absolute', pointerEvents: 'none', zIndex: 100, border: '1px solid #d9b36c', background: 'rgba(217,179,108,0.18)', ...marquee }} /> : null}
        </div>
    );
}
