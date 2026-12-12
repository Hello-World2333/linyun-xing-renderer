import { Button, Collapse, ColorPicker, InputNumber, Slider, Switch } from 'antd';
import { BgColorsOutlined, ColumnWidthOutlined, FontSizeOutlined, HighlightOutlined, LineHeightOutlined, ReloadOutlined, SettingOutlined, ZoomInOutlined } from '@ant-design/icons';
import { colorToHex, DEFAULT_RENDER_SETTINGS, normalizeRenderSettings, RENDER_SETTING_LIMITS, type RenderSettings } from '../xing/renderSettings';
import './RenderSettings.css';

export interface RenderSettingsPanelProps {
    value: RenderSettings;
    onChange: (settings: RenderSettings) => void;
    /** Current theme colors can be supplied here for the reset button. */
    defaults?: Partial<RenderSettings>;
}

const NUMERIC_SETTINGS = [
    { key: 'strokeWidth', icon: HighlightOutlined, label: '笔画线宽', hint: '默认 0.086，接近游戏正文 Sprite 的实际线宽', suffix: '' },
    { key: 'glyphScale', icon: ZoomInOutlined, label: '渲染缩放', hint: '字形、字格和间距一起等比缩放', suffix: '倍' },
    { key: 'letterSpacing', icon: ColumnWidthOutlined, label: '额外字间距', hint: '相邻字格之间增加的距离', suffix: '格' },
    { key: 'lineSpacing', icon: LineHeightOutlined, label: '行间距', hint: '相邻两行中心的距离，默认 1.5 格', suffix: '格' },
] as const;

export function RenderSettingsPanel({ value, onChange, defaults }: RenderSettingsPanelProps) {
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
                label: <span className="render-settings-title"><SettingOutlined aria-hidden="true" /><span className="render-settings-heading">渲染参数</span><span className="render-settings-local">仅保存在本机</span></span>,
                children: (
                    <div className="render-settings-body">
                        <p className="render-settings-note">预览与 SVG / PNG 导出使用相同参数。</p>
                        <div className="render-settings-numbers">
                            {NUMERIC_SETTINGS.map(({ key, label, hint, suffix, icon: Icon }) => (
                                <div className="render-setting" key={key}>
                                    <label className="ui-label" htmlFor={`render-${key}`} title={hint}><Icon aria-hidden="true" />{label}</label>
                                    <div className="render-setting-controls">
                                        <Slider
                                            {...RENDER_SETTING_LIMITS[key]}
                                            value={settings[key]}
                                            onChange={(next) => change({ [key]: next })}
                                            aria-label={label}
                                        />
                                        <InputNumber
                                            {...RENDER_SETTING_LIMITS[key]}
                                            id={`render-${key}`}
                                            aria-label={label}
                                            value={settings[key]}
                                            onChange={(next) => { if (typeof next === 'number') change({ [key]: next }); }}
                                            suffix={suffix}
                                            controls
                                        />
                                    </div>
                                    <span className="render-setting-hint">{hint}</span>
                                </div>
                            ))}
                        </div>
                        <div className="render-settings-colors">
                            <div className="render-setting-color">
                                <span className="ui-label"><FontSizeOutlined aria-hidden="true" />前景色</span>
                                <ColorPicker aria-label="前景色" value={settings.stroke} disabledAlpha showText onChange={(color) => changeColor('stroke', color)} />
                            </div>
                            <div className="render-setting-color">
                                <span className="ui-label"><BgColorsOutlined aria-hidden="true" />背景色</span>
                                <ColorPicker
                                    aria-label="背景色"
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
                                    aria-label="透明背景"
                                    title="透明背景"
                                    checked={settings.background === 'transparent'}
                                    onChange={(checked) => change({ background: checked ? 'transparent' : normalizeRenderSettings(defaults).background })}
                                />
                                透明背景
                            </label>
                        </div>
                        <div className="render-settings-footer">
                            <Button size="small" icon={<ReloadOutlined aria-hidden="true" />} onClick={() => onChange(normalizeRenderSettings(defaults))}>恢复默认</Button>
                        </div>
                    </div>
                ),
            }]}
        />
    );
}
