import { Button, Collapse, ColorPicker, InputNumber, Slider, Switch } from 'antd';
import { ReloadOutlined, SettingOutlined } from '@ant-design/icons';
import { DEFAULT_RENDER_SETTINGS, normalizeRenderSettings, RENDER_SETTING_LIMITS, type RenderSettings } from '../xing/renderSettings';
import './RenderSettings.css';

export interface RenderSettingsPanelProps {
    value: RenderSettings;
    onChange: (settings: RenderSettings) => void;
    /** Current theme colors can be supplied here for the reset button. */
    defaults?: Partial<RenderSettings>;
}

const NUMERIC_SETTINGS = [
    { key: 'strokeWidth', label: '笔画线宽', hint: '默认 0.086，接近游戏正文 Sprite 的实际线宽', suffix: '' },
    { key: 'glyphScale', label: '渲染缩放', hint: '字形、字格和间距一起等比缩放', suffix: '倍' },
    { key: 'letterSpacing', label: '额外字间距', hint: '相邻字格之间增加的距离', suffix: '格' },
    { key: 'lineSpacing', label: '行间距', hint: '相邻两行中心的距离，默认 1.5 格', suffix: '格' },
] as const;

export function RenderSettingsPanel({ value, onChange, defaults }: RenderSettingsPanelProps) {
    const settings = normalizeRenderSettings(value);
    const change = (patch: Partial<RenderSettings>) => onChange(normalizeRenderSettings({ ...settings, ...patch }));
    return (
        <Collapse
            className="render-settings"
            size="small"
            items={[{
                key: 'settings',
                label: <span className="render-settings-title"><SettingOutlined /> 渲染参数 <span className="render-settings-local">仅保存在本机</span></span>,
                children: (
                    <div className="render-settings-body">
                        <p className="render-settings-note">预览与 SVG / PNG 导出使用相同参数。</p>
                        <div className="render-settings-numbers">
                            {NUMERIC_SETTINGS.map(({ key, label, hint, suffix }) => (
                                <div className="render-setting" key={key}>
                                    <label htmlFor={`render-${key}`} title={hint}>{label}</label>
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
                                <span>前景色</span>
                                <ColorPicker value={settings.stroke} disabledAlpha showText onChange={(_, hex) => change({ stroke: hex })} />
                            </div>
                            <div className="render-setting-color">
                                <span>背景色</span>
                                <ColorPicker
                                    value={settings.background === 'transparent' ? (defaults?.background ?? DEFAULT_RENDER_SETTINGS.background) : settings.background}
                                    disabled={settings.background === 'transparent'}
                                    disabledAlpha
                                    showText
                                    onChange={(_, hex) => change({ background: hex })}
                                />
                            </div>
                            <label className="render-setting-transparent">
                                <Switch
                                    size="small"
                                    checked={settings.background === 'transparent'}
                                    onChange={(checked) => change({ background: checked ? 'transparent' : normalizeRenderSettings(defaults).background })}
                                />
                                透明背景
                            </label>
                        </div>
                        <div className="render-settings-footer">
                            <Button size="small" icon={<ReloadOutlined />} onClick={() => onChange(normalizeRenderSettings(defaults))}>恢复默认</Button>
                        </div>
                    </div>
                ),
            }]}
        />
    );
}
