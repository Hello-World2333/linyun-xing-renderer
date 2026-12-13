import { Button, Collapse, ColorPicker, InputNumber, Slider, Switch } from 'antd';
import { BgColorsOutlined, ColumnWidthOutlined, FontSizeOutlined, HighlightOutlined, LineHeightOutlined, ReloadOutlined, SettingOutlined, ZoomInOutlined } from '@ant-design/icons';
import { colorToHex, DEFAULT_RENDER_SETTINGS, normalizeRenderSettings, RENDER_SETTING_LIMITS, type RenderSettings } from '../xing/renderSettings';
import { useT, type MessageKey } from '../i18n';
import './RenderSettings.css';

export interface RenderSettingsPanelProps {
    value: RenderSettings;
    onChange: (settings: RenderSettings) => void;
    /** Current theme colors can be supplied here for the reset button. */
    defaults?: Partial<RenderSettings>;
}

const NUMERIC_SETTINGS: readonly {
    key: 'strokeWidth' | 'glyphScale' | 'letterSpacing' | 'lineSpacing';
    icon: typeof HighlightOutlined;
    label: MessageKey;
    hint: MessageKey;
    suffix?: MessageKey;
}[] = [
    { key: 'strokeWidth', icon: HighlightOutlined, label: 'settings.strokeWidth', hint: 'settings.strokeWidthHint' },
    { key: 'glyphScale', icon: ZoomInOutlined, label: 'settings.glyphScale', hint: 'settings.glyphScaleHint', suffix: 'settings.suffixTimes' },
    { key: 'letterSpacing', icon: ColumnWidthOutlined, label: 'settings.letterSpacing', hint: 'settings.letterSpacingHint', suffix: 'settings.suffixCells' },
    { key: 'lineSpacing', icon: LineHeightOutlined, label: 'settings.lineSpacing', hint: 'settings.lineSpacingHint', suffix: 'settings.suffixCells' },
];

export function RenderSettingsPanel({ value, onChange, defaults }: RenderSettingsPanelProps) {
    const t = useT();
    const settings = normalizeRenderSettings(value);
    const change = (patch: Partial<RenderSettings>) => onChange(normalizeRenderSettings({ ...settings, ...patch }));
    const changeColor = (key: 'stroke' | 'background', color: { toHexString(): string }) => {
        const hex = colorToHex(color);
        if (hex) change({ [key]: hex });
    };
    return (
        <Collapse
            className="render-settings"
            size="small"
            items={[{
                key: 'settings',
                label: <span className="render-settings-title"><SettingOutlined aria-hidden="true" /><span className="render-settings-heading">{t('settings.title')}</span><span className="render-settings-local">{t('settings.localOnly')}</span></span>,
                children: (
                    <div className="render-settings-body">
                        <p className="render-settings-note">{t('settings.note')}</p>
                        <div className="render-settings-numbers">
                            {NUMERIC_SETTINGS.map(({ key, label, hint, suffix, icon: Icon }) => (
                                <div className="render-setting" key={key}>
                                    <label className="ui-label" htmlFor={`render-${key}`} title={t(hint)}><Icon aria-hidden="true" />{t(label)}</label>
                                    <div className="render-setting-controls">
                                        <Slider
                                            {...RENDER_SETTING_LIMITS[key]}
                                            value={settings[key]}
                                            onChange={(next) => change({ [key]: next })}
                                            aria-label={t(label)}
                                        />
                                        <InputNumber
                                            {...RENDER_SETTING_LIMITS[key]}
                                            id={`render-${key}`}
                                            aria-label={t(label)}
                                            value={settings[key]}
                                            onChange={(next) => { if (typeof next === 'number') change({ [key]: next }); }}
                                            suffix={suffix === undefined ? undefined : t(suffix)}
                                            controls
                                        />
                                    </div>
                                    <span className="render-setting-hint">{t(hint)}</span>
                                </div>
                            ))}
                        </div>
                        <div className="render-settings-colors">
                            <div className="render-setting-color">
                                <span className="ui-label"><FontSizeOutlined aria-hidden="true" />{t('settings.foreground')}</span>
                                <ColorPicker aria-label={t('settings.foreground')} value={settings.stroke} disabledAlpha showText onChange={(color) => changeColor('stroke', color)} />
                            </div>
                            <div className="render-setting-color">
                                <span className="ui-label"><BgColorsOutlined aria-hidden="true" />{t('settings.background')}</span>
                                <ColorPicker
                                    aria-label={t('settings.background')}
                                    value={settings.background === 'transparent' ? (defaults?.background ?? DEFAULT_RENDER_SETTINGS.background) : settings.background}
                                    disabled={settings.background === 'transparent'}
                                    disabledAlpha
                                    showText
                                    onChange={(color) => changeColor('background', color)}
                                />
                            </div>
                            <label className="render-setting-transparent">
                                <Switch
                                    size="small"
                                    aria-label={t('settings.transparent')}
                                    title={t('settings.transparent')}
                                    checked={settings.background === 'transparent'}
                                    onChange={(checked) => change({ background: checked ? 'transparent' : normalizeRenderSettings(defaults).background })}
                                />
                                {t('settings.transparent')}
                            </label>
                        </div>
                        <div className="render-settings-footer">
                            <Button size="small" icon={<ReloadOutlined aria-hidden="true" />} onClick={() => onChange(normalizeRenderSettings(defaults))}>{t('settings.reset')}</Button>
                        </div>
                    </div>
                ),
            }]}
        />
    );
}
