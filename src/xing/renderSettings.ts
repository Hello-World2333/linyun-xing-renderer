import { SENTENCE_LINE_SPACING, SENTENCE_STROKE_WIDTH } from './render';

/** App owns this object; preview and export receive the same values. */
export interface RenderSettings {
    glyphScale: number;
    /** Extra horizontal spacing, measured in game cells. */
    letterSpacing: number;
    /** Vertical baseline distance, measured in game cells. */
    lineSpacing: number;
    strokeWidth: number;
    stroke: string;
    background: string;
}

export const RENDER_SETTINGS_STORAGE_KEY = 'xing-render-settings-v1';
export const DEFAULT_RENDER_SETTINGS: Readonly<RenderSettings> = Object.freeze({
    glyphScale: 1,
    letterSpacing: 0,
    lineSpacing: SENTENCE_LINE_SPACING,
    strokeWidth: SENTENCE_STROKE_WIDTH,
    stroke: '#FFE6B3',
    background: '#000000',
});

export const RENDER_SETTING_LIMITS = {
    glyphScale: { min: 0.01, max: 2, step: 0.01 },
    letterSpacing: { min: 0, max: 2, step: 0.05 },
    lineSpacing: { min: 1, max: 3, step: 0.05 },
    strokeWidth: { min: 0.025, max: 0.3, step: 0.005 },
} as const;

function record(value: unknown): Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
        ? value as Record<string, unknown> : {};
}

function validColor(value: unknown, transparent = false): value is string {
    return typeof value === 'string' && (/^#[\da-f]{6}$/i.test(value) || (transparent && value === 'transparent'));
}

/**
 * Ant Design ColorPicker reports colors as `rgb()`/`rgba()` CSS strings, while
 * render settings only accept `#rrggbb`. Convert the picker value (which can
 * expose `toHexString()`) so a picked color is not rejected and reset.
 */
export function colorToHex(color: { toHexString(): string }): string | null {
    try {
        const match = /#?([\da-f]{6})/i.exec(color.toHexString());
        return match ? `#${match[1]}` : null;
    } catch {
        return null;
    }
}

/** Invalid or out-of-range persisted fields fall back individually. Never trusts SVG/CSS strings. */
export function normalizeRenderSettings(value: unknown, fallback: Partial<RenderSettings> = {}): RenderSettings {
    const source = record(value);
    const base = { ...DEFAULT_RENDER_SETTINGS };
    for (const key of ['glyphScale', 'letterSpacing', 'lineSpacing', 'strokeWidth'] as const) {
        const { min, max } = RENDER_SETTING_LIMITS[key];
        const initial = fallback[key];
        if (typeof initial === 'number' && Number.isFinite(initial) && initial >= min && initial <= max) base[key] = initial;
        const candidate = source[key];
        if (typeof candidate === 'number' && Number.isFinite(candidate) && candidate >= min && candidate <= max) base[key] = candidate;
    }
    for (const key of ['stroke', 'background'] as const) {
        const initial = fallback[key];
        if (validColor(initial, key === 'background')) base[key] = initial;
        const candidate = source[key];
        if (validColor(candidate, key === 'background')) base[key] = candidate;
    }
    return base;
}

/** Browser-local only. Missing, incompatible and malformed settings use the supplied theme defaults. */
export function loadRenderSettings(fallback: Partial<RenderSettings> = {}): RenderSettings {
    try {
        const raw = localStorage.getItem(RENDER_SETTINGS_STORAGE_KEY);
        const stored = raw ? record(JSON.parse(raw)) : {};
        const settings = record(stored.settings);
        // v1 persisted the former default automatically, even without user interaction.
        // Migrate that value once; v2 preserves every explicitly saved width, including 0.125.
        if (stored.version === 1 && settings.strokeWidth === 0.125) {
            return normalizeRenderSettings({ ...settings, strokeWidth: SENTENCE_STROKE_WIDTH }, fallback);
        }
        return normalizeRenderSettings(stored.version === 1 || stored.version === 2 ? settings : undefined, fallback);
    } catch {
        return normalizeRenderSettings(undefined, fallback);
    }
}

/** Returns false when browser storage is unavailable or full; rendering remains usable. */
export function saveRenderSettings(settings: RenderSettings): boolean {
    try {
        localStorage.setItem(RENDER_SETTINGS_STORAGE_KEY, JSON.stringify({ version: 2, settings: normalizeRenderSettings(settings) }));
        return true;
    } catch {
        return false;
    }
}
