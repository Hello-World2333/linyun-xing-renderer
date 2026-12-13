import { useMemo, useState } from 'react';
import { Alert, Button, Collapse, Input, InputNumber, Modal, Segmented, Select, Space, Tag, Tooltip, Typography } from 'antd';
import { ArrowRightOutlined, CalculatorOutlined, CodeOutlined, InfoCircleOutlined, LoginOutlined, LogoutOutlined, SwapOutlined } from '@ant-design/icons';
import { convertUnit, formatNumeral, localize, parseNumeral, UNIT_DEFINITIONS, UNIT_SOURCE_NOTES, type NumeralBase, type UnitDirection } from '../xing/units';
import { formatNumeralDsl } from '../xing/numeralDsl';
import { useI18n, type MessageKey } from '../i18n';
import { localizedMessage } from '../i18n/errors';
import './UnitConverter.css';

export interface UnitConverterProps { open: boolean; onClose: () => void }
const unitSymbols: Record<string, string> = {
  mps: 'v', mps2: 'a', n: 'F', pa: 'p', kgpm3: 'ρ',
  j: 'E', w: 'P', js: 'S', cel: '°C', mol: 'N', hpm: 'μ', h: 'L',
  nm2pkg2: 'G', jpkg: 'e', jpkgcel: 'c', jpcel: 'C', wpm2k4: 'σ',
};
const FIXED_GROUP_IDS = ['m', 'ar', 'm2', 'm3', 'kg', 's', 'ss', 'sss', 'ssss', 'y', 'yy', 'yyy', 'yyyy'];
const groups: { id: string; labelKey?: MessageKey; units: string[]; symbol: string }[] = [
  { id: 'base', labelKey: 'unitConverter.category.base', symbol: '01', units: [] },
  { id: 'length', labelKey: 'unitConverter.category.length', symbol: '↔', units: ['m', 'ar'] },
  { id: 'area', labelKey: 'unitConverter.category.area', symbol: '□', units: ['m2'] },
  { id: 'volume', labelKey: 'unitConverter.category.volume', symbol: '▧', units: ['m3'] },
  { id: 'mass', labelKey: 'unitConverter.category.mass', symbol: '⚖', units: ['kg'] },
  { id: 'time', labelKey: 'unitConverter.category.time', symbol: '◷', units: ['s', 'ss', 'sss', 'ssss', 'y', 'yy', 'yyy', 'yyyy'] },
  ...UNIT_DEFINITIONS.filter(unit => !FIXED_GROUP_IDS.includes(unit.id))
    .map(unit => ({ id: unit.id, units: [unit.id], symbol: unitSymbols[unit.id] })),
];

export function UnitConverter({ open, onClose }: UnitConverterProps) {
  const { locale, t } = useI18n();
  const [category, setCategory] = useState('base');
  const [unitId, setUnitId] = useState('m');
  const [input, setInput] = useState('1');
  const [inputBase, setInputBase] = useState<NumeralBase>(10);
  const [outputBase, setOutputBase] = useState<NumeralBase>(7);
  const [direction, setDirection] = useState<UnitDirection>('human-to-xing');
  const [maxDigits, setMaxDigits] = useState(160);
  const group = groups.find(item => item.id === category)!;
  const withUnits = category !== 'base';
  const definitions = UNIT_DEFINITIONS.filter(item => group.units.includes(item.id));
  const definition = definitions.find(item => item.id === unitId) ?? definitions[0];
  const humanInput = direction === 'human-to-xing';
  const groupLabel = (item: typeof group) => item.labelKey
    ? t(item.labelKey)
    : localize(UNIT_DEFINITIONS.find(unit => unit.id === item.id)!.dimension, locale);
  const baseOptions = [
    { value: 10, label: t('unitConverter.base10') },
    { value: 7, label: t('unitConverter.base7') },
  ];
  const shortLabel = (label: string) => locale === 'en'
    ? label.replace('Xing equivalent unit', 'equivalent unit').replace(/^Xing /, '')
    : label.replace('兴人对应单位', '对应单位').replace('兴人', '');
  const conversion = useMemo(() => {
    if (!input.trim()) return {};
    try {
      const parsed = parseNumeral(input, inputBase);
      const value = withUnits ? convertUnit(parsed, definition.id, direction) : parsed;
      return { result: formatNumeral(value, outputBase, maxDigits), dsl: formatNumeralDsl(value, maxDigits) };
    } catch (error) { return { error }; }
  }, [input, inputBase, outputBase, withUnits, definition, direction, maxDigits]);
  const result = conversion.result;
  const chooseCategory = (id: string) => {
    setCategory(id);
    const next = groups.find(item => item.id === id)!;
    if (next.units.length) setUnitId(next.units[0]);
  };
  const swap = () => {
    // Reuse the exact displayed result when it is finite or repeating; never feed a truncated value back.
    if (result) setInput(result.kind !== 'approximate' ? result.text : '');
    setInputBase(outputBase); setOutputBase(inputBase);
    setDirection(humanInput ? 'xing-to-human' : 'human-to-xing');
  };
  const unitControl = (human: boolean) => withUnits && (
    <Select aria-label={t('unitConverter.unitAria')} value={definition.id} onChange={setUnitId}
      options={definitions.map(item => ({ value: item.id, label: shortLabel(localize(human ? item.humanLabel : item.xingLabel, locale)) }))} />
  );
  return <Modal title={<span className="ui-label"><CalculatorOutlined aria-hidden="true" />{t('unitConverter.title')}</span>} open={open} onCancel={onClose} footer={null} width={1000} className="unit-converter-modal">
    <div className="unit-converter">
      <nav className="unit-categories" aria-label={t('unitConverter.categoriesAria')}>
        {groups.map(item => <button type="button" key={item.id} aria-pressed={category === item.id}
          onClick={() => chooseCategory(item.id)}><span aria-hidden="true" style={{ whiteSpace: 'nowrap' }}>{item.symbol}</span>{groupLabel(item)}</button>)}
      </nav>
      <section className="unit-workspace" aria-label={t('unitConverter.workspaceAria', { group: groupLabel(group) })}>
        <div className="unit-heading"><h3>{groupLabel(group)}</h3><Tooltip title={t('unitConverter.swap')}><Button title={t('unitConverter.swap')} aria-label={t('unitConverter.swap')} icon={<SwapOutlined />} onClick={swap} /></Tooltip></div>
        <div className="unit-io">
          <div className="unit-io-card">
            <div className="unit-card-title"><span className="ui-label"><LoginOutlined aria-hidden="true" />{t('unitConverter.input')}</span>{withUnits && <Tag>{humanInput ? t('unitConverter.human') : t('unitConverter.xing')}</Tag>}</div>
            <div className="unit-controls">{unitControl(humanInput)}<Segmented aria-label={t('unitConverter.inputBaseAria')} options={baseOptions} value={inputBase} onChange={value => setInputBase(value as NumeralBase)} /></div>
            <Input.TextArea value={input} onChange={event => setInput(event.target.value)} aria-label={t('unitConverter.valueAria')}
              placeholder="0" autoSize={{ minRows: 4, maxRows: 8 }} maxLength={2048} spellCheck={false} status={conversion.error ? 'error' : undefined} />
            <span className="unit-digit-hint">{inputBase === 7 ? '0–6' : '0–9'}<span>{t('unitConverter.digitHint')}</span></span>
          </div>
          <ArrowRightOutlined className="unit-flow-arrow" aria-hidden="true" />
          <div className="unit-io-card unit-output-card">
            <div className="unit-card-title"><span className="ui-label"><LogoutOutlined aria-hidden="true" />{t('unitConverter.output')}</span>{withUnits && <Tag color="gold">{humanInput ? t('unitConverter.xing') : t('unitConverter.human')}</Tag>}</div>
            <div className="unit-controls">{unitControl(!humanInput)}<Segmented aria-label={t('unitConverter.outputBaseAria')} options={baseOptions} value={outputBase} onChange={value => setOutputBase(value as NumeralBase)} /></div>
            <div className="unit-result" aria-live="polite" aria-label={t('unitConverter.resultAria')}>
              {result ? <Typography.Paragraph copyable={{ text: result.text }}>{result.kind === 'approximate' && <span>≈ </span>}{result.text}</Typography.Paragraph> : <span className="unit-result-empty">—</span>}
            </div>
            <div className="unit-result-status">{result && <Tag color={result.kind === 'approximate' ? 'orange' : 'green'}>{result.kind === 'finite' ? t('unitConverter.exact') : result.kind === 'repeating' ? t('unitConverter.repeating') : t('unitConverter.approximate')}</Tag>}</div>
          </div>
        </div>
        {conversion.dsl && <section aria-label={t('unitConverter.dslSectionAria')}>
          <Space wrap><Typography.Text strong className="ui-label"><CodeOutlined aria-hidden="true" />{t('unitConverter.dslTitle')}</Typography.Text><Tag color={conversion.dsl.kind === 'exact' ? 'green' : 'orange'}>{conversion.dsl.kind === 'exact' ? t('unitConverter.exact') : t('unitConverter.approximate')}</Tag></Space>
          <Typography.Paragraph copyable={{ text: conversion.dsl.text }} style={{ overflowWrap: 'anywhere', marginTop: 8 }}><Typography.Text code>{conversion.dsl.text}</Typography.Text></Typography.Paragraph>
          <Typography.Paragraph type="secondary">{t(conversion.dsl.note)} {t('unitConverter.noteSuffix')}</Typography.Paragraph>
        </section>}
        {conversion.error ? <Alert type="error" showIcon title={localizedMessage(conversion.error, t)} /> : null}
        <Collapse ghost className="unit-details" items={[{ key: 'precision', label: <span className="ui-label"><InfoCircleOutlined aria-hidden="true" />{t('unitConverter.details')}</span>, children: <Space orientation="vertical" style={{ width: '100%' }}>
          <Space wrap><Typography.Text>{t('unitConverter.maxDigits')}</Typography.Text><InputNumber aria-label={t('unitConverter.maxDigitsAria')} min={1} max={1000} precision={0} value={maxDigits} onChange={value => value !== null && setMaxDigits(Math.max(1, Math.min(1000, Math.trunc(value))))} /></Space>
          {result && <Typography.Paragraph className="unit-fraction">{t('unitConverter.exactFraction', { fraction: result.exactFraction })}</Typography.Paragraph>}
          {withUnits && <Typography.Text type="secondary">{localize(definition.evidence, locale)}</Typography.Text>}
          {UNIT_SOURCE_NOTES.map((note, index) => <Typography.Paragraph type="secondary" key={index}>{localize(note, locale)}</Typography.Paragraph>)}
        </Space> }]} />
      </section>
    </div>
  </Modal>;
}
