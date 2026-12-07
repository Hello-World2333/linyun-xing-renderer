import { useMemo, useState } from 'react';
import { Alert, Button, Collapse, Input, InputNumber, Modal, Segmented, Select, Space, Tag, Tooltip, Typography } from 'antd';
import { ArrowRightOutlined, CalculatorOutlined, CodeOutlined, InfoCircleOutlined, LoginOutlined, LogoutOutlined, SwapOutlined } from '@ant-design/icons';
import { convertUnit, formatNumeral, parseNumeral, UNIT_DEFINITIONS, UNIT_SOURCE_NOTES, type NumeralBase, type UnitDirection } from '../xing/units';
import { formatNumeralDsl } from '../xing/numeralDsl';
import './UnitConverter.css';

export interface UnitConverterProps { open: boolean; onClose: () => void }
const unitSymbols: Record<string, string> = {
  mps: 'v', mps2: 'a', n: 'F', pa: 'p', kgpm3: 'ρ',
  j: 'E', w: 'P', js: 'S', cel: '°C', mol: 'N', hpm: 'μ', h: 'L',
  nm2pkg2: 'G', jpkg: 'e', jpkgcel: 'c', jpcel: 'C', wpm2k4: 'σ',
};
const groups = [
  { id: 'base', label: '进制', symbol: '01', units: [] },
  { id: 'length', label: '长度', symbol: '↔', units: ['m', 'ar'] },
  { id: 'area', label: '面积', symbol: '□', units: ['m2'] },
  { id: 'volume', label: '体积', symbol: '▧', units: ['m3'] },
  { id: 'mass', label: '质量', symbol: '⚖', units: ['kg'] },
  { id: 'time', label: '时间', symbol: '◷', units: ['s', 'ss', 'sss', 'ssss', 'y', 'yy', 'yyy', 'yyyy'] },
  ...UNIT_DEFINITIONS.filter(unit => !['m','ar','m2','m3','kg','s','ss','sss','ssss','y','yy','yyy','yyyy'].includes(unit.id))
    .map(unit => ({ id: unit.id, label: unit.dimension, symbol: unitSymbols[unit.id], units: [unit.id] })),
];
const baseOptions = [{ value: 10, label: '十进制' }, { value: 7, label: '七进制' }];
const shortUnit = (label: string) => label.replace('兴人对应单位', '对应单位').replace('兴人', '');

export function UnitConverter({ open, onClose }: UnitConverterProps) {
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
  const conversion = useMemo(() => {
    if (!input.trim()) return {};
    try {
      const parsed = parseNumeral(input, inputBase);
      const value = withUnits ? convertUnit(parsed, definition.id, direction) : parsed;
      return { result: formatNumeral(value, outputBase, maxDigits), dsl: formatNumeralDsl(value, maxDigits) };
    } catch (error) { return { error: error instanceof Error ? error.message : '无法换算' }; }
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
  const unitControl = (human: boolean, side: '输入' | '输出') => withUnits && (
    <Select aria-label={`${side}单位`} value={definition.id} onChange={setUnitId}
      options={definitions.map(item => ({ value: item.id, label: shortUnit(human ? item.humanLabel : item.xingLabel) }))} />
  );
  return <Modal title={<span className="ui-label"><CalculatorOutlined aria-hidden="true" />单位与进制换算</span>} open={open} onCancel={onClose} footer={null} width={1000} className="unit-converter-modal">
    <div className="unit-converter">
      <nav className="unit-categories" aria-label="换算类型">
        {groups.map(item => <button type="button" key={item.id} aria-pressed={category === item.id}
          onClick={() => chooseCategory(item.id)}><span aria-hidden="true" style={{ whiteSpace: 'nowrap' }}>{item.symbol}</span>{item.label}</button>)}
      </nav>
      <section className="unit-workspace" aria-label={`${group.label}换算`}>
        <div className="unit-heading"><h3>{group.label}</h3><Tooltip title="交换输入与输出"><Button title="交换输入与输出" aria-label="交换输入与输出" icon={<SwapOutlined />} onClick={swap} /></Tooltip></div>
        <div className="unit-io">
          <div className="unit-io-card">
            <div className="unit-card-title"><span className="ui-label"><LoginOutlined aria-hidden="true" />输入</span>{withUnits && <Tag>{humanInput ? '人类' : '兴人'}</Tag>}</div>
            <div className="unit-controls">{unitControl(humanInput, '输入')}<Segmented aria-label="输入进制" options={baseOptions} value={inputBase} onChange={value => setInputBase(value as NumeralBase)} /></div>
            <Input.TextArea value={input} onChange={event => setInput(event.target.value)} aria-label="待换算数值"
              placeholder="0" autoSize={{ minRows: 4, maxRows: 8 }} maxLength={2048} spellCheck={false} status={conversion.error ? 'error' : undefined} />
            <span className="unit-digit-hint">{inputBase === 7 ? '0–6' : '0–9'}<span>负数 · 小数 · 0.(3)</span></span>
          </div>
          <ArrowRightOutlined className="unit-flow-arrow" aria-hidden="true" />
          <div className="unit-io-card unit-output-card">
            <div className="unit-card-title"><span className="ui-label"><LogoutOutlined aria-hidden="true" />输出</span>{withUnits && <Tag color="gold">{humanInput ? '兴人' : '人类'}</Tag>}</div>
            <div className="unit-controls">{unitControl(!humanInput, '输出')}<Segmented aria-label="输出进制" options={baseOptions} value={outputBase} onChange={value => setOutputBase(value as NumeralBase)} /></div>
            <div className="unit-result" aria-live="polite" aria-label="换算结果">
              {result ? <Typography.Paragraph copyable={{ text: result.text }}>{result.kind === 'approximate' && <span>≈ </span>}{result.text}</Typography.Paragraph> : <span className="unit-result-empty">—</span>}
            </div>
            <div className="unit-result-status">{result && <Tag color={result.kind === 'approximate' ? 'orange' : 'green'}>{result.kind === 'finite' ? '精确' : result.kind === 'repeating' ? '循环小数' : '截断近似'}</Tag>}</div>
          </div>
        </div>
        {conversion.dsl && <section aria-label="兴人数字 XCL 输出">
          <Space wrap><Typography.Text strong className="ui-label"><CodeOutlined aria-hidden="true" />兴人数字 XCL</Typography.Text><Tag color={conversion.dsl.kind === 'exact' ? 'green' : 'orange'}>{conversion.dsl.kind === 'exact' ? '精确' : '近似'}</Tag></Space>
          <Typography.Paragraph copyable={{ text: conversion.dsl.text }} style={{ overflowWrap: 'anywhere', marginTop: 8 }}><Typography.Text code>{conversion.dsl.text}</Typography.Text></Typography.Paragraph>
          <Typography.Paragraph type="secondary">{conversion.dsl.note} 可复制到 XCL 编辑器；仅含换算后的数值，始终使用兴人七进制表达。</Typography.Paragraph>
        </section>}
        {conversion.error && <Alert type="error" showIcon title={conversion.error} />}
        <Collapse ghost className="unit-details" items={[{ key: 'precision', label: <span className="ui-label"><InfoCircleOutlined aria-hidden="true" />精度与来源</span>, children: <Space orientation="vertical" style={{ width: '100%' }}>
          <Space wrap><Typography.Text>最大小数位</Typography.Text><InputNumber aria-label="最大小数位数" min={1} max={1000} precision={0} value={maxDigits} onChange={value => value !== null && setMaxDigits(Math.max(1, Math.min(1000, Math.trunc(value))))} /></Space>
          {result && <Typography.Paragraph className="unit-fraction">精确分数（十进制）：{result.exactFraction}</Typography.Paragraph>}
          {withUnits && <Typography.Text type="secondary">{definition.evidence}</Typography.Text>}
          {UNIT_SOURCE_NOTES.map(note => <Typography.Paragraph type="secondary" key={note}>{note}</Typography.Paragraph>)}
        </Space> }]} />
      </section>
    </div>
  </Modal>;
}
