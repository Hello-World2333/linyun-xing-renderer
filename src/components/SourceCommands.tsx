import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Empty, Input, Modal, Tag } from 'antd';
import type { InputRef } from 'antd';
import { WORDS } from '../data';
import { getNotedGlyphs, searchGlyphs } from '../xing/notedGlyphs';
import { Glyph, WordGlyph } from './Glyph';
import { useT } from '../i18n';

interface Props {
    open: boolean;
    mode: 'commands' | 'words';
    commands: { id: string; label: string; shortcut: string; run: () => void }[];
    notes: Record<string, string>;
    onInsert: (dsl: string) => void;
    onInspect: (word: string) => void;
    onClose: () => void;
}

export function SourceCommands({ open, mode, commands, notes, onInsert, onInspect, onClose }: Props) {
    const t = useT();
    const [query, setQuery] = useState('');
    const [activeIndex, setActiveIndex] = useState(0);
    const inputRef = useRef<InputRef>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const composingRef = useRef(false);
    const previousFocusRef = useRef<HTMLElement | null>(null);
    const restoreFocusRef = useRef(true);
    const pendingActionRef = useRef<(() => void) | null>(null);
    const id = useId();
    const listId = `${id}-list`;
    const hintId = `${id}-hint`;
    const notedGlyphs = useMemo(() => getNotedGlyphs(notes), [notes]);
    const commandResults = useMemo(() => {
        const search = query.trim().toLocaleLowerCase();
        return commands.filter(command => `${command.label} ${command.shortcut}`.toLocaleLowerCase().includes(search));
    }, [commands, query]);
    const wordResults = useMemo(
        () => mode === 'words' ? searchGlyphs(query, WORDS, notedGlyphs, notes, 60) : [],
        [mode, query, notedGlyphs, notes],
    );
    const count = mode === 'commands' ? commandResults.length : wordResults.length;
    const selectedIndex = count > 0 ? Math.min(activeIndex, count - 1) : -1;

    useEffect(() => {
        if (open) {
            previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            restoreFocusRef.current = true;
        }
    }, [open]);

    useEffect(() => {
        setQuery('');
        setActiveIndex(0);
        composingRef.current = false;
        if (open) inputRef.current?.focus();
    }, [open, mode]);

    useEffect(() => {
        setActiveIndex(0);
    }, [query]);

    useEffect(() => {
        if (open && selectedIndex >= 0) {
            listRef.current?.children[selectedIndex]?.scrollIntoView({ block: 'nearest' });
        }
    }, [open, mode, query, selectedIndex]);

    function activate(index: number, inspect = false) {
        if (mode === 'commands') {
            const command = commandResults[index];
            if (!command) return;
            restoreFocusRef.current = false;
            pendingActionRef.current = command.run;
            onClose();
            return;
        }
        const hit = wordResults[index];
        if (!hit) return;
        if (inspect) {
            if (hit.kind !== 'word') return;
            restoreFocusRef.current = false;
            pendingActionRef.current = () => onInspect(hit.entry.word);
            onClose();
        } else {
            restoreFocusRef.current = false;
            pendingActionRef.current = () => onInsert(hit.kind === 'word' ? hit.entry.word : hit.glyph.dsl);
            onClose();
        }
    }

    function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
        if (composingRef.current || event.nativeEvent.isComposing || event.keyCode === 229) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            onClose();
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            event.stopPropagation();
            if (count > 0) {
                const step = event.key === 'ArrowDown' ? 1 : -1;
                setActiveIndex((selectedIndex + step + count) % count);
            }
        } else if (event.key === 'Enter') {
            event.preventDefault();
            event.stopPropagation();
            activate(selectedIndex, mode === 'words' && event.shiftKey);
        }
    }

    return (
        <Modal
            open={open}
            title={mode === 'commands' ? t('source.commandPalette') : t('source.searchWordsTitle')}
            width={680}
            footer={null}
            keyboard={false}
            focusable={{ focusTriggerAfterClose: false }}
            onCancel={onClose}
            afterClose={() => {
                const action = pendingActionRef.current;
                pendingActionRef.current = null;
                if (action) { action(); return; }
                if (!restoreFocusRef.current) return;
                const previous = previousFocusRef.current;
                const target = previous?.isConnected && !previous.closest('.ant-modal') && previous !== document.body
                    ? previous
                    : document.querySelector<HTMLElement>('.cm-content');
                target?.focus();
            }}
            afterOpenChange={visible => {
                if (visible) inputRef.current?.focus({ cursor: 'end' });
            }}
        >
            <div onKeyDown={handleKeyDown}>
                <Input
                    ref={inputRef}
                    value={query}
                    allowClear
                    size="large"
                    placeholder={mode === 'commands' ? t('source.searchCommandsPlaceholder') : t('source.searchWordsPlaceholder')}
                    aria-label={mode === 'commands' ? t('source.searchCommandsAria') : t('source.searchWordsAria')}
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={open}
                    aria-controls={listId}
                    aria-activedescendant={selectedIndex >= 0 ? `${id}-option-${selectedIndex}` : undefined}
                    aria-describedby={hintId}
                    onChange={event => {
                        setQuery(event.target.value);
                        setActiveIndex(0);
                    }}
                    onCompositionStart={() => { composingRef.current = true; }}
                    onCompositionEnd={() => { composingRef.current = false; }}
                />
                <div
                    ref={listRef}
                    id={listId}
                    className="source-command-list"
                    role="listbox"
                    aria-label={mode === 'commands' ? t('source.commandResultsAria') : t('source.wordResultsAria')}
                >
                    {Array.from({ length: count }, (_, index) => {
                        const command = mode === 'commands' ? commandResults[index] : undefined;
                        const hit = mode === 'words' ? wordResults[index] : undefined;
                        const label = command?.label ?? (hit?.kind === 'word' ? hit.entry.zh || hit.entry.word : hit?.glyph.note);
                        const detail = hit?.kind === 'word'
                            ? `${hit.entry.word}${hit.entry.en && hit.entry.en !== hit.entry.word ? ` · ${hit.entry.en}` : ''}`
                            : hit?.kind === 'noted' ? hit.glyph.dsl : undefined;
                        const note = hit?.kind === 'word' ? notes[hit.entry.word] : undefined;
                        return (
                            <button
                                key={command ? `command:${command.id}` : hit?.kind === 'word' ? `word:${hit.entry.word}` : `noted:${hit?.glyph.key}`}
                                id={`${id}-option-${index}`}
                                type="button"
                                role="option"
                                aria-selected={index === selectedIndex}
                                tabIndex={-1}
                                className={`source-command-item${index === selectedIndex ? ' is-active' : ''}`}
                                onMouseDown={event => event.preventDefault()}
                                onMouseEnter={() => setActiveIndex(index)}
                                onClick={event => {
                                    inputRef.current?.focus();
                                    activate(index, mode === 'words' && event.shiftKey);
                                }}
                            >
                                {hit && <span className="source-command-glyph" aria-hidden="true">
                                    {hit.kind === 'word' ? <WordGlyph word={hit.entry.word} size={40} /> : <Glyph shape={hit.glyph.shape} size={40} />}
                                </span>}
                                <span className="source-command-text">
                                    <span className="source-command-label">{hit?.kind === 'noted' && <Tag color="gold">{t('source.notedGlyph')}</Tag>}{label}</span>
                                    {detail ? <span className="source-command-detail">{detail}</span> : null}
                                    {note ? <span className="source-command-note">{t('source.notePrefix', { note })}</span> : null}
                                    {hit && <span className="source-command-tags"><Tag color="gold">{hit.kind === 'word' && hit.entry.type ? hit.entry.type : t('source.noPartOfSpeech')}</Tag></span>}
                                </span>
                                {command?.shortcut ? <span className="source-command-shortcut">{command.shortcut}</span> : null}
                            </button>
                        );
                    })}
                </div>
                {count === 0 ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('source.noResults')} /> : null}
                <div id={hintId} className="source-command-hint">
                    {mode === 'words' && <div>{t('source.searchScopeHint')}</div>}
                    {t('source.paletteSelectHint')} ·{' '}
                    {mode === 'commands' ? t('source.paletteEnterRun') : t('source.paletteEnterInsert')}
                    {mode === 'words' ? ` · ${t('source.paletteInspectHint')}` : ''} ·{' '}
                    {t('source.paletteCloseHint')}
                </div>
            </div>
        </Modal>
    );
}
