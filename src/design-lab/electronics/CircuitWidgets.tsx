import { type ReactElement, useMemo, useState } from 'react'
import type { WidgetKind } from './types'

export interface CircuitWidgetProps {
  kind: WidgetKind
  preset?: Record<string, number | string>
  wokwiUrl?: string
}

type StatusTone = 'optimal' | 'underdriven' | 'danger'
type LedColorKey = 'red' | 'green' | 'blue'
type SeriesParallelMode = 'series' | 'parallel'

interface StatusInfo {
  tone: StatusTone
  label: string
  detail: string
}

interface LedSpec {
  label: string
  vf: number
  core: string
  glow: string
  dim: string
}

const DEFAULT_WOKWI_URL = 'https://wokwi.com/projects/new/arduino-uno'

const LED_SPECS: Record<LedColorKey, LedSpec> = {
  red: {
    label: 'Red',
    vf: 1.8,
    core: '#FF5A5F',
    glow: 'rgba(255, 90, 95, 0.9)',
    dim: '#5E272A',
  },
  green: {
    label: 'Green',
    vf: 2.1,
    core: '#34D399',
    glow: 'rgba(52, 211, 153, 0.9)',
    dim: '#1E4638',
  },
  blue: {
    label: 'Blue',
    vf: 3.0,
    core: '#60A5FA',
    glow: 'rgba(96, 165, 250, 0.9)',
    dim: '#1E3454',
  },
}

const DIGIT_BAND_HEX: string[] = [
  '#232428', // 0 - black (soft charcoal, never pure black)
  '#7C4A26', // 1 - brown
  '#DC2626', // 2 - red
  '#EA580C', // 3 - orange
  '#EAB308', // 4 - yellow
  '#16A34A', // 5 - green
  '#2563EB', // 6 - blue
  '#9333EA', // 7 - violet
  '#6B7280', // 8 - gray
  '#F3F4F6', // 9 - white
]

const MULTIPLIER_BAND_HEX: Record<number, string> = {
  [-2]: '#9CA3AF', // silver
  [-1]: '#D4A537', // gold
  0: '#232428', // black (1)
  1: '#7C4A26', // brown (10)
  2: '#DC2626', // red (100)
  3: '#EA580C', // orange (1k)
  4: '#EAB308', // yellow (10k)
  5: '#16A34A', // green (100k)
  6: '#2563EB', // blue (1M)
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val))
}

function toNum(value: number | string | undefined, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return fallback
}

function formatOhms(ohms: number): string {
  if (ohms >= 1000) {
    const k = ohms / 1000
    return `${k >= 10 ? k.toFixed(1) : k.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')} kΩ`
  }
  return `${Math.round(ohms)} Ω`
}

function formatCurrent(ma: number): string {
  if (ma >= 1000) return `${(ma / 1000).toFixed(2)} A`
  if (ma >= 100) return `${ma.toFixed(0)} mA`
  if (ma >= 10) return `${ma.toFixed(1)} mA`
  return `${ma.toFixed(2)} mA`
}

function formatPower(mw: number): string {
  if (mw >= 1000) return `${(mw / 1000).toFixed(2)} W`
  if (mw >= 100) return `${mw.toFixed(0)} mW`
  return `${mw.toFixed(1)} mW`
}

function formatVolts(v: number): string {
  return `${v.toFixed(2)} V`
}

function computeFourBands(ohms: number): [string, string, string, string] {
  const black = DIGIT_BAND_HEX[0] ?? '#232428'
  if (!Number.isFinite(ohms) || ohms <= 0) {
    return [black, black, black, '#D4A537']
  }
  let exp = Math.floor(Math.log10(ohms)) - 1
  exp = clamp(exp, -2, 6)
  let sig = Math.round(ohms / Math.pow(10, exp))
  if (sig >= 100) {
    sig = Math.round(sig / 10)
    exp = clamp(exp + 1, -2, 6)
  } else if (sig < 10) {
    sig = Math.round(sig * 10)
    exp = clamp(exp - 1, -2, 6)
  }
  const d1 = clamp(Math.floor(sig / 10), 0, 9)
  const d2 = clamp(sig % 10, 0, 9)
  const multHex = MULTIPLIER_BAND_HEX[exp] ?? black
  return [DIGIT_BAND_HEX[d1] ?? black, DIGIT_BAND_HEX[d2] ?? black, multHex, '#D4A537']
}

function getFlowStyle(currentMa: number, danger = false): {
  stroke: string
  strokeWidth: number
  strokeDasharray: string
  animationDuration: string
  animationPlayState: 'running' | 'paused'
  opacity: number
} {
  if (currentMa <= 0.05) {
    return {
      stroke: '#64748B',
      strokeWidth: 1.5,
      strokeDasharray: '4 8',
      animationDuration: '3s',
      animationPlayState: 'paused',
      opacity: 0.3,
    }
  }
  const duration = clamp(2.8 / Math.sqrt(Math.max(currentMa, 0.15)), 0.18, 3.0)
  const width = clamp(1.5 + Math.log10(currentMa + 1) * 1.25, 1.5, 4.0)
  return {
    stroke: danger ? '#F87171' : '#C4B5FD',
    strokeWidth: width,
    strokeDasharray: '6 10',
    animationDuration: `${duration.toFixed(2)}s`,
    animationPlayState: 'running',
    opacity: 0.95,
  }
}

function getStatusColors(tone: StatusTone): { bg: string; border: string; fg: string } {
  if (tone === 'danger') {
    return {
      bg: 'rgba(239, 68, 68, 0.14)',
      border: 'rgba(239, 68, 68, 0.35)',
      fg: '#EF4444',
    }
  }
  if (tone === 'underdriven') {
    return {
      bg: 'rgba(245, 158, 11, 0.13)',
      border: 'rgba(245, 158, 11, 0.32)',
      fg: '#F59E0B',
    }
  }
  return {
    bg: 'rgba(34, 197, 94, 0.12)',
    border: 'rgba(34, 197, 94, 0.30)',
    fg: '#22C55E',
  }
}

const WIDGET_CSS = `
@keyframes ew-flow {
  from { stroke-dashoffset: 32; }
  to { stroke-dashoffset: 0; }
}
.ew-flow-line {
  animation-name: ew-flow;
  animation-timing-function: linear;
  animation-iteration-count: infinite;
}
.ew-slider {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 4px;
  border-radius: 999px;
  background: var(--bg-subtle, #262623);
  border: 1px solid var(--border-subtle, rgba(255,255,255,0.08));
  outline: none;
  cursor: pointer;
}
.ew-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 14px;
  height: 14px;
  border-radius: 999px;
  background: var(--accent, #A78BFA);
  border: 2px solid var(--bg-surface, #1D1D1B);
  cursor: pointer;
  transition: transform 120ms ease;
}
.ew-slider::-webkit-slider-thumb:hover {
  transform: scale(1.12);
}
.ew-slider::-moz-range-thumb {
  width: 14px;
  height: 14px;
  border-radius: 999px;
  background: var(--accent, #A78BFA);
  border: 2px solid var(--bg-surface, #1D1D1B);
  cursor: pointer;
}
.ew-link:hover {
  color: var(--accent, #A78BFA);
}
`

function WidgetFrame({
  title,
  subtitle,
  metrics,
  controls,
  status,
  wokwiUrl,
  children,
}: {
  title: string
  subtitle: string
  metrics: Array<{ label: string; value: string; tone?: StatusTone }>
  controls: ReactElement
  status: StatusInfo
  wokwiUrl: string
  children: ReactElement
}): ReactElement {
  const statusPalette = getStatusColors(status.tone)
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        background: 'var(--bg-surface, #1D1D1B)',
        border: '1px solid var(--border-subtle, rgba(255,255,255,0.06))',
        borderRadius: 16,
        padding: 16,
        boxShadow: 'var(--shadow-card, none)',
      }}
    >
      <style>{WIDGET_CSS}</style>

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary, #F2F0EB)' }}>{title}</div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary, #9A968E)', marginTop: 2 }}>{subtitle}</div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {metrics.map((m) => {
            const metricColor =
              m.tone === 'danger'
                ? '#EF4444'
                : m.tone === 'underdriven'
                  ? '#F59E0B'
                  : m.tone === 'optimal'
                    ? '#22C55E'
                    : 'var(--text-primary, #F2F0EB)'
            return (
              <div
                key={m.label}
                style={{
                  padding: '4px 10px',
                  borderRadius: 8,
                  background: 'var(--bg-subtle, #262623)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.06))',
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: 6,
                }}
              >
                <span style={{ fontSize: 11, color: 'var(--text-secondary, #9A968E)' }}>{m.label}</span>
                <span
                  style={{
                    fontSize: 12.5,
                    fontWeight: 600,
                    color: metricColor,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {m.value}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      {/* Technical Dark SVG Viewport */}
      <div
        style={{
          background: '#1D1E22',
          borderRadius: 12,
          border: '1px solid rgba(255,255,255,0.08)',
          overflow: 'hidden',
          position: 'relative',
        }}
      >
        {children}
      </div>

      {/* Controls */}
      <div>{controls}</div>

      {/* Footer: Semantic Status Pill + External Link */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
          paddingTop: 4,
          borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.06))',
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '5px 11px',
            borderRadius: 999,
            background: statusPalette.bg,
            border: `1px solid ${statusPalette.border}`,
            color: statusPalette.fg,
            fontSize: 12,
            fontWeight: 500,
          }}
        >
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: statusPalette.fg,
              flexShrink: 0,
            }}
          />
          <span>{status.label}</span>
          <span style={{ opacity: 0.78, fontWeight: 400 }}>· {status.detail}</span>
        </div>

        <a
          className="ew-link"
          href={wokwiUrl}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            fontSize: 12,
            fontWeight: 500,
            color: 'var(--text-secondary, #9A968E)',
            textDecoration: 'none',
            transition: 'color 120ms ease',
          }}
        >
          Open in Wokwi / Falstad ↗
        </a>
      </div>
    </div>
  )
}

function SliderField({
  label,
  valueLabel,
  min,
  max,
  step,
  value,
  onChange,
}: {
  label: string
  valueLabel: string
  min: number
  max: number
  step: number
  value: number
  onChange: (next: number) => void
}): ReactElement {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <span style={{ fontSize: 12, color: 'var(--text-secondary, #9A968E)', fontWeight: 500 }}>{label}</span>
        <span
          style={{
            fontSize: 12.5,
            fontWeight: 600,
            color: 'var(--text-primary, #F2F0EB)',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {valueLabel}
        </span>
      </div>
      <input
        className="ew-slider"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  )
}

function SvgGridPattern({ id }: { id: string }): ReactElement {
  return (
    <defs>
      <pattern id={id} width="24" height="24" patternUnits="userSpaceOnUse">
        <circle cx="1" cy="1" r="0.8" fill="rgba(255,255,255,0.08)" />
      </pattern>
    </defs>
  )
}

function OhmLoopWidget({
  preset,
  wokwiUrl,
}: {
  preset?: Record<string, number | string>
  wokwiUrl: string
}): ReactElement {
  const [voltage, setVoltage] = useState<number>(() => clamp(toNum(preset?.V ?? preset?.Vs, 5), 1, 12))
  const [resistance, setResistance] = useState<number>(() => clamp(toNum(preset?.R, 220), 47, 10000))

  const currentMa = (voltage / resistance) * 1000
  const powerMw = voltage * currentMa
  const isOverload = powerMw > 250
  const isLow = currentMa < 1

  const status: StatusInfo = isOverload
    ? {
        tone: 'danger',
        label: 'Danger: Overcurrent',
        detail: `${formatPower(powerMw)} exceeds 1/4 W (250 mW) resistor limit`,
      }
    : isLow
      ? {
          tone: 'underdriven',
          label: 'Underdriven',
          detail: 'Very small current flow',
        }
      : {
          tone: 'optimal',
          label: 'Optimal · Safe',
          detail: 'Within 1/4 W dissipation rating',
        }

  const flow = getFlowStyle(currentMa, isOverload)

  return (
    <WidgetFrame
      title="Ohm's Law Loop"
      subtitle="I = V / R · P = V × I (standard 1/4 W resistor)"
      metrics={[
        { label: 'V_total', value: formatVolts(voltage) },
        { label: 'I', value: formatCurrent(currentMa), tone: isOverload ? 'danger' : isLow ? 'underdriven' : 'optimal' },
        { label: 'P', value: formatPower(powerMw), tone: isOverload ? 'danger' : undefined },
      ]}
      status={status}
      wokwiUrl={wokwiUrl}
      controls={
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14 }}>
          <SliderField
            label="Source Voltage (V)"
            valueLabel={`${voltage.toFixed(1)} V`}
            min={1}
            max={12}
            step={0.5}
            value={voltage}
            onChange={setVoltage}
          />
          <SliderField
            label="Resistance (R)"
            valueLabel={formatOhms(resistance)}
            min={47}
            max={10000}
            step={1}
            value={resistance}
            onChange={setResistance}
          />
        </div>
      }
    >
      <svg viewBox="0 0 560 210" width="100%" style={{ display: 'block', maxHeight: 220 }} role="img" aria-label="Interactive Ohm's law circuit loop">
        <SvgGridPattern id="ew-grid-ohm" />
        <rect width="560" height="210" fill="url(#ew-grid-ohm)" />

        {/* Base copper/slate loop */}
        <path
          d="M 105 90 L 105 48 L 455 48 L 455 162 L 105 162 L 105 126"
          fill="none"
          stroke="#475569"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />

        {/* Animated current flow */}
        <path
          className="ew-flow-line"
          d="M 105 90 L 105 48 L 455 48 L 455 162 L 105 162 L 105 126"
          fill="none"
          stroke={flow.stroke}
          strokeWidth={flow.strokeWidth}
          strokeDasharray={flow.strokeDasharray}
          strokeLinecap="round"
          style={{
            animationDuration: flow.animationDuration,
            animationPlayState: flow.animationPlayState,
            opacity: flow.opacity,
          }}
        />

        {/* Battery symbol on left */}
        <g transform="translate(105, 108)">
          <line x1="-18" y1="-12" x2="18" y2="-12" stroke="#F8FAFC" strokeWidth="2.5" />
          <line x1="-10" y1="-2" x2="10" y2="-2" stroke="#A78BFA" strokeWidth="4" />
          <line x1="-18" y1="8" x2="18" y2="8" stroke="#F8FAFC" strokeWidth="2.5" />
          <line x1="-10" y1="18" x2="10" y2="18" stroke="#64748B" strokeWidth="4" />
          <text x="-30" y="-14" fill="#A78BFA" fontSize="12" fontWeight="700" textAnchor="end">+</text>
          <text x="-30" y="20" fill="#94A3B8" fontSize="12" fontWeight="700" textAnchor="end">−</text>
          <text x="-36" y="4" fill="#F2F0EB" fontSize="12.5" fontWeight="600" textAnchor="end" style={{ fontVariantNumeric: 'tabular-nums' }}>
            {voltage.toFixed(1)} V
          </text>
          <text x="-36" y="19" fill="#94A3B8" fontSize="10" textAnchor="end">V_total</text>
        </g>

        {/* Resistor on top branch */}
        <g transform="translate(280, 48)">
          <rect
            x="-48"
            y="-18"
            width="96"
            height="36"
            rx="7"
            fill={isOverload ? '#3A1F22' : '#2A2C33'}
            stroke={isOverload ? '#EF4444' : '#94A3B8'}
            strokeWidth="2"
          />
          <polyline
            points="-36,0 -27,-8 -18,8 -9,-8 0,8 9,-8 18,8 27,-8 36,0"
            fill="none"
            stroke={isOverload ? '#FCA5A5' : '#E2E8F0'}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <text x="0" y="-26" fill="#F2F0EB" fontSize="12" fontWeight="600" textAnchor="middle" style={{ fontVariantNumeric: 'tabular-nums' }}>
            R = {formatOhms(resistance)}
          </text>
          <text x="0" y="34" fill={isOverload ? '#FCA5A5' : '#C4B5FD'} fontSize="11" fontWeight="500" textAnchor="middle" style={{ fontVariantNumeric: 'tabular-nums' }}>
            V_R = {formatVolts(voltage)} · P = {formatPower(powerMw)}
          </text>
        </g>

        {/* Ammeter badge on right branch */}
        <g transform="translate(455, 105)">
          <circle cx="0" cy="0" r="26" fill="#23252C" stroke={isOverload ? '#EF4444' : '#A78BFA'} strokeWidth="2" />
          <text x="0" y="-4" fill="#94A3B8" fontSize="9.5" fontWeight="600" textAnchor="middle">CURRENT</text>
          <text
            x="0"
            y="10"
            fill={isOverload ? '#FCA5A5' : '#F2F0EB'}
            fontSize="11.5"
            fontWeight="700"
            textAnchor="middle"
            style={{ fontVariantNumeric: 'tabular-nums' }}
          >
            {formatCurrent(currentMa)}
          </text>
        </g>

        {/* Ground reference symbol on bottom */}
        <g transform="translate(280, 162)">
          <line x1="0" y1="0" x2="0" y2="12" stroke="#94A3B8" strokeWidth="2" />
          <line x1="-14" y1="12" x2="14" y2="12" stroke="#94A3B8" strokeWidth="2" />
          <line x1="-9" y1="18" x2="9" y2="18" stroke="#94A3B8" strokeWidth="2" />
          <line x1="-4" y1="24" x2="4" y2="24" stroke="#94A3B8" strokeWidth="2" />
          <text x="20" y="17" fill="#94A3B8" fontSize="10.5">GND (0 V)</text>
        </g>
      </svg>
    </WidgetFrame>
  )
}

function VoltageDividerWidget({
  preset,
  wokwiUrl,
}: {
  preset?: Record<string, number | string>
  wokwiUrl: string
}): ReactElement {
  const [vin, setVin] = useState<number>(() => clamp(toNum(preset?.Vin ?? preset?.Vs, 5), 3, 12))
  const [r1, setR1] = useState<number>(() => clamp(toNum(preset?.R1, 1000), 100, 10000))
  const [r2, setR2] = useState<number>(() => clamp(toNum(preset?.R2, 1000), 100, 10000))

  const rTotal = r1 + r2
  const currentMa = (vin / rTotal) * 1000
  const vout = vin * (r2 / rTotal)
  const vR1 = vin - vout
  const ratioPct = (r2 / rTotal) * 100

  const isOverload = currentMa > 50 || (vR1 * currentMa) > 250 || (vout * currentMa) > 250
  const isLow = currentMa < 0.25

  const status: StatusInfo = isOverload
    ? {
        tone: 'danger',
        label: 'Danger: Overcurrent',
        detail: 'High divider current or resistor wattage exceeded',
      }
    : isLow
      ? {
          tone: 'underdriven',
          label: 'Underdriven',
          detail: 'Very high impedance; weak output drive',
        }
      : {
          tone: 'optimal',
          label: 'Optimal · Safe',
          detail: `Output is ${ratioPct.toFixed(0)}% of Vin`,
        }

  const flow = getFlowStyle(currentMa, isOverload)

  const handlePotRatio = (pct: number) => {
    const total = r1 + r2
    const nextR2 = clamp(Math.round((total * pct) / 100 / 10) * 10, 100, 10000)
    const nextR1 = clamp(Math.round((total - nextR2) / 10) * 10, 100, 10000)
    setR1(nextR1)
    setR2(nextR2)
  }

  return (
    <WidgetFrame
      title="Voltage Divider"
      subtitle="Vout = Vin × R2 / (R1 + R2)"
      metrics={[
        { label: 'V_R1', value: formatVolts(vR1) },
        { label: 'Vout', value: formatVolts(vout), tone: isOverload ? 'danger' : 'optimal' },
        { label: 'I', value: formatCurrent(currentMa), tone: isOverload ? 'danger' : isLow ? 'underdriven' : undefined },
      ]}
      status={status}
      wokwiUrl={wokwiUrl}
      controls={
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 14 }}>
          <SliderField
            label="Input Voltage (Vin)"
            valueLabel={`${vin.toFixed(1)} V`}
            min={3}
            max={12}
            step={0.5}
            value={vin}
            onChange={setVin}
          />
          <SliderField
            label="Top Resistor (R1)"
            valueLabel={formatOhms(r1)}
            min={100}
            max={10000}
            step={10}
            value={r1}
            onChange={setR1}
          />
          <SliderField
            label="Bottom Resistor (R2)"
            valueLabel={formatOhms(r2)}
            min={100}
            max={10000}
            step={10}
            value={r2}
            onChange={setR2}
          />
          <SliderField
            label="Pot Wipe Ratio"
            valueLabel={`${ratioPct.toFixed(0)}%`}
            min={5}
            max={95}
            step={1}
            value={Math.round(ratioPct)}
            onChange={handlePotRatio}
          />
        </div>
      }
    >
      <svg viewBox="0 0 560 225" width="100%" style={{ display: 'block', maxHeight: 235 }} role="img" aria-label="Interactive voltage divider circuit">
        <SvgGridPattern id="ew-grid-div" />
        <rect width="560" height="225" fill="url(#ew-grid-div)" />

        {/* Vertical divider path */}
        <path d="M 220 34 L 220 185" fill="none" stroke="#475569" strokeWidth="2.5" />
        <path
          className="ew-flow-line"
          d="M 220 34 L 220 185"
          fill="none"
          stroke={flow.stroke}
          strokeWidth={flow.strokeWidth}
          strokeDasharray={flow.strokeDasharray}
          style={{
            animationDuration: flow.animationDuration,
            animationPlayState: flow.animationPlayState,
            opacity: flow.opacity,
          }}
        />

        {/* Vin rail */}
        <g transform="translate(220, 34)">
          <circle cx="0" cy="0" r="5" fill="#A78BFA" />
          <line x1="-22" y1="0" x2="22" y2="0" stroke="#A78BFA" strokeWidth="2" />
          <text x="-30" y="4" fill="#F2F0EB" fontSize="12" fontWeight="600" textAnchor="end" style={{ fontVariantNumeric: 'tabular-nums' }}>
            Vin = {vin.toFixed(1)} V
          </text>
        </g>

        {/* R1 body */}
        <g transform="translate(220, 74)">
          <rect x="-18" y="-24" width="36" height="48" rx="6" fill="#2A2C33" stroke="#94A3B8" strokeWidth="2" />
          <polyline points="0,-19 -7,-12 7,-5 -7,2 7,9 -7,16 0,19" fill="none" stroke="#E2E8F0" strokeWidth="1.8" strokeLinejoin="round" />
          <text x="-28" y="-4" fill="#F2F0EB" fontSize="12" fontWeight="600" textAnchor="end" style={{ fontVariantNumeric: 'tabular-nums' }}>
            R1 = {formatOhms(r1)}
          </text>
          <text x="-28" y="12" fill="#94A3B8" fontSize="11" textAnchor="end" style={{ fontVariantNumeric: 'tabular-nums' }}>
            V_R1 = {formatVolts(vR1)}
          </text>
        </g>

        {/* Midpoint tap Vout */}
        <g transform="translate(220, 114)">
          <line x1="0" y1="0" x2="112" y2="0" stroke="#A78BFA" strokeWidth="2.5" />
          <circle cx="0" cy="0" r="5.5" fill="#C4B5FD" stroke="#1D1E22" strokeWidth="2" />
          <rect x="114" y="-24" width="152" height="48" rx="10" fill="#23252C" stroke="#A78BFA" strokeWidth="1.6" />
          <text x="128" y="-6" fill="#94A3B8" fontSize="10.5" fontWeight="600">OUTPUT TAP (Vout)</text>
          <text x="128" y="14" fill="#F2F0EB" fontSize="16" fontWeight="700" style={{ fontVariantNumeric: 'tabular-nums' }}>
            {formatVolts(vout)}
          </text>
          <text x="252" y="13" fill="#C4B5FD" fontSize="11" fontWeight="600" textAnchor="end" style={{ fontVariantNumeric: 'tabular-nums' }}>
            {ratioPct.toFixed(0)}%
          </text>
        </g>

        {/* R2 body */}
        <g transform="translate(220, 154)">
          <rect x="-18" y="-24" width="36" height="48" rx="6" fill="#2A2C33" stroke="#94A3B8" strokeWidth="2" />
          <polyline points="0,-19 -7,-12 7,-5 -7,2 7,9 -7,16 0,19" fill="none" stroke="#E2E8F0" strokeWidth="1.8" strokeLinejoin="round" />
          <text x="-28" y="-4" fill="#F2F0EB" fontSize="12" fontWeight="600" textAnchor="end" style={{ fontVariantNumeric: 'tabular-nums' }}>
            R2 = {formatOhms(r2)}
          </text>
          <text x="-28" y="12" fill="#94A3B8" fontSize="11" textAnchor="end" style={{ fontVariantNumeric: 'tabular-nums' }}>
            I = {formatCurrent(currentMa)}
          </text>
        </g>

        {/* Ground */}
        <g transform="translate(220, 185)">
          <line x1="-15" y1="0" x2="15" y2="0" stroke="#94A3B8" strokeWidth="2" />
          <line x1="-10" y1="6" x2="10" y2="6" stroke="#94A3B8" strokeWidth="2" />
          <line x1="-5" y1="12" x2="5" y2="12" stroke="#94A3B8" strokeWidth="2" />
          <text x="22" y="6" fill="#94A3B8" fontSize="10.5">GND (0 V)</text>
        </g>

        {/* Visual bar gauge on far right */}
        <g transform="translate(500, 38)">
          <rect x="-8" y="0" width="16" height="145" rx="8" fill="#2B2D35" stroke="rgba(255,255,255,0.08)" />
          <rect
            x="-6"
            y={145 - clamp((vout / Math.max(vin, 0.1)) * 141, 4, 141) - 2}
            width="12"
            height={clamp((vout / Math.max(vin, 0.1)) * 141, 4, 141)}
            rx="6"
            fill="#A78BFA"
          />
          <text x="0" y="162" fill="#94A3B8" fontSize="10" textAnchor="middle">Vout/Vin</text>
        </g>
      </svg>
    </WidgetFrame>
  )
}

function LedResistorWidget({
  preset,
  wokwiUrl,
}: {
  preset?: Record<string, number | string>
  wokwiUrl: string
}): ReactElement {
  const initialColor: LedColorKey =
    preset?.ledColor === 'green' || preset?.ledColor === 'blue' || preset?.ledColor === 'red'
      ? preset.ledColor
      : 'red'

  const [vs, setVs] = useState<number>(() => clamp(toNum(preset?.Vs ?? preset?.V, 5), 3, 12))
  const [ledColor, setLedColor] = useState<LedColorKey>(initialColor)
  const [resistance, setResistance] = useState<number>(() => clamp(toNum(preset?.R, 220), 47, 2200))

  const spec = LED_SPECS[ledColor]
  const vResistor = Math.max(0, vs - spec.vf)
  const vLed = Math.min(vs, spec.vf)
  const currentMa = (vResistor / resistance) * 1000
  const isBurn = currentMa > 25
  const isDim = currentMa < 2

  const glowIntensity = useMemo(() => {
    if (currentMa <= 0.1) return 0
    return clamp(currentMa / 20, 0.15, 1)
  }, [currentMa])

  const bands = useMemo(() => computeFourBands(resistance), [resistance])
  const flow = getFlowStyle(currentMa, isBurn)

  const status: StatusInfo = isBurn
    ? {
        tone: 'danger',
        label: 'Danger: Overcurrent',
        detail: `LED current ${formatCurrent(currentMa)} > 25 mA max rating`,
      }
    : isDim
      ? {
          tone: 'underdriven',
          label: 'Underdriven',
          detail: 'LED will appear very dim or barely lit',
        }
      : {
          tone: 'optimal',
          label: 'Optimal · Safe',
          detail: `Safe brightness (${formatCurrent(currentMa)} of 20 mA typical)`,
        }

  return (
    <WidgetFrame
      title="LED Current-Limiting Resistor"
      subtitle="R = (Vs − Vf) / I_LED with live 4-band color code"
      metrics={[
        { label: 'V_total', value: formatVolts(vs) },
        { label: 'V_R', value: formatVolts(vResistor) },
        { label: 'V_LED', value: formatVolts(vLed) },
        { label: 'I_LED', value: formatCurrent(currentMa), tone: isBurn ? 'danger' : isDim ? 'underdriven' : 'optimal' },
      ]}
      status={status}
      wokwiUrl={wokwiUrl}
      controls={
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, color: 'var(--text-secondary, #9A968E)', fontWeight: 500, marginRight: 4 }}>
              LED Color:
            </span>
            {(['red', 'green', 'blue'] as LedColorKey[]).map((key) => {
              const item = LED_SPECS[key]
              const active = ledColor === key
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setLedColor(key)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '5px 11px',
                    borderRadius: 999,
                    border: active ? `1px solid ${item.core}` : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: active ? 'var(--bg-subtle, #262623)' : 'transparent',
                    color: active ? 'var(--text-primary, #F2F0EB)' : 'var(--text-secondary, #9A968E)',
                    fontSize: 12,
                    fontWeight: active ? 600 : 500,
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: item.core }} />
                  <span>{item.label} {item.vf.toFixed(1)}V</span>
                </button>
              )
            })}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14 }}>
            <SliderField
              label="Supply Voltage (Vs)"
              valueLabel={`${vs.toFixed(1)} V`}
              min={3}
              max={12}
              step={0.5}
              value={vs}
              onChange={setVs}
            />
            <SliderField
              label="Resistor (R)"
              valueLabel={formatOhms(resistance)}
              min={47}
              max={2200}
              step={1}
              value={resistance}
              onChange={setResistance}
            />
          </div>
        </div>
      }
    >
      <svg viewBox="0 0 560 220" width="100%" style={{ display: 'block', maxHeight: 230 }} role="img" aria-label="Interactive LED and current limiting resistor circuit">
        <defs>
          <pattern id="ew-grid-led" width="24" height="24" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="0.8" fill="rgba(255,255,255,0.08)" />
          </pattern>
          <radialGradient id="ew-led-halo" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={isBurn ? '#EF4444' : spec.core} stopOpacity={glowIntensity * 0.95} />
            <stop offset="55%" stopColor={isBurn ? '#EF4444' : spec.core} stopOpacity={glowIntensity * 0.35} />
            <stop offset="100%" stopColor={isBurn ? '#EF4444' : spec.core} stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="560" height="220" fill="url(#ew-grid-led)" />

        {/* Base loop */}
        <path
          d="M 96 90 L 96 52 L 456 52 L 456 170 L 96 170 L 96 130"
          fill="none"
          stroke="#475569"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />

        {/* Animated current flow */}
        <path
          className="ew-flow-line"
          d="M 96 90 L 96 52 L 456 52 L 456 170 L 96 170 L 96 130"
          fill="none"
          stroke={flow.stroke}
          strokeWidth={flow.strokeWidth}
          strokeDasharray={flow.strokeDasharray}
          style={{
            animationDuration: flow.animationDuration,
            animationPlayState: flow.animationPlayState,
            opacity: flow.opacity,
          }}
        />

        {/* Battery */}
        <g transform="translate(96, 110)">
          <line x1="-18" y1="-12" x2="18" y2="-12" stroke="#F8FAFC" strokeWidth="2.5" />
          <line x1="-10" y1="-2" x2="10" y2="-2" stroke="#A78BFA" strokeWidth="4" />
          <line x1="-18" y1="8" x2="18" y2="8" stroke="#F8FAFC" strokeWidth="2.5" />
          <line x1="-10" y1="18" x2="10" y2="18" stroke="#64748B" strokeWidth="4" />
          <text x="-28" y="-12" fill="#A78BFA" fontSize="12" fontWeight="700" textAnchor="end">+</text>
          <text x="-28" y="18" fill="#94A3B8" fontSize="12" fontWeight="700" textAnchor="end">−</text>
          <text x="-34" y="4" fill="#F2F0EB" fontSize="12.5" fontWeight="600" textAnchor="end" style={{ fontVariantNumeric: 'tabular-nums' }}>
            {vs.toFixed(1)} V
          </text>
        </g>

        {/* Dynamic 4-band color-coded resistor */}
        <g transform="translate(274, 52)">
          <line x1="-70" y1="0" x2="70" y2="0" stroke="#94A3B8" strokeWidth="3" />
          <rect x="-48" y="-16" width="96" height="32" rx="10" fill="#D8C29B" stroke="#786A50" strokeWidth="1.5" />
          {/* 4 dynamic bands */}
          <rect x="-32" y="-15.5" width="9" height="31" fill={bands[0]} />
          <rect x="-15" y="-15.5" width="9" height="31" fill={bands[1]} />
          <rect x="2" y="-15.5" width="9" height="31" fill={bands[2]} />
          <rect x="24" y="-15.5" width="8" height="31" fill={bands[3]} />
          <text x="0" y="-26" fill="#F2F0EB" fontSize="12" fontWeight="600" textAnchor="middle" style={{ fontVariantNumeric: 'tabular-nums' }}>
            R = {formatOhms(resistance)}
          </text>
          <text x="0" y="34" fill="#C4B5FD" fontSize="11" fontWeight="500" textAnchor="middle" style={{ fontVariantNumeric: 'tabular-nums' }}>
            V_R = {formatVolts(vResistor)}
          </text>
        </g>

        {/* LED with dynamic glow halo */}
        <g transform="translate(456, 111)">
          {glowIntensity > 0 && (
            <circle cx="0" cy="0" r={isBurn ? 48 : 38} fill="url(#ew-led-halo)" />
          )}
          <circle
            cx="0"
            cy="0"
            r="19"
            fill={currentMa > 0.1 ? spec.core : spec.dim}
            fillOpacity={currentMa > 0.1 ? 0.35 + glowIntensity * 0.65 : 0.7}
            stroke={isBurn ? '#EF4444' : spec.core}
            strokeWidth={isBurn ? 2.8 : 2}
          />
          {/* LED diode triangle inside */}
          <polygon points="-8,-8 8,-8 0,7" fill={currentMa > 0.1 ? '#F8FAFC' : '#94A3B8'} />
          <line x1="-8" y1="8" x2="8" y2="8" stroke={currentMa > 0.1 ? '#F8FAFC' : '#94A3B8'} strokeWidth="2.2" />
          <text x="-30" y="-6" fill="#F2F0EB" fontSize="12" fontWeight="600" textAnchor="end" style={{ fontVariantNumeric: 'tabular-nums' }}>
            {spec.label} LED
          </text>
          <text x="-30" y="10" fill={isBurn ? '#FCA5A5' : '#94A3B8'} fontSize="11" textAnchor="end" style={{ fontVariantNumeric: 'tabular-nums' }}>
            V_LED = {formatVolts(vLed)} · {formatCurrent(currentMa)}
          </text>
          {isBurn && (
            <text x="0" y="-28" fill="#FCA5A5" fontSize="10.5" fontWeight="700" textAnchor="middle">
              BURN RISK
            </text>
          )}
        </g>

        {/* Ground */}
        <g transform="translate(274, 170)">
          <line x1="0" y1="0" x2="0" y2="10" stroke="#94A3B8" strokeWidth="2" />
          <line x1="-13" y1="10" x2="13" y2="10" stroke="#94A3B8" strokeWidth="2" />
          <line x1="-8" y1="16" x2="8" y2="16" stroke="#94A3B8" strokeWidth="2" />
          <line x1="-4" y1="22" x2="4" y2="22" stroke="#94A3B8" strokeWidth="2" />
          <text x="20" y="15" fill="#94A3B8" fontSize="10.5">GND (0 V)</text>
        </g>
      </svg>
    </WidgetFrame>
  )
}

function SeriesParallelWidget({
  preset,
  wokwiUrl,
}: {
  preset?: Record<string, number | string>
  wokwiUrl: string
}): ReactElement {
  const initialMode: SeriesParallelMode = preset?.mode === 'parallel' ? 'parallel' : 'series'
  const [mode, setMode] = useState<SeriesParallelMode>(initialMode)
  const [vs, setVs] = useState<number>(() => clamp(toNum(preset?.Vs ?? preset?.V, 9), 3, 12))
  const [r1, setR1] = useState<number>(() => clamp(toNum(preset?.R1, 330), 47, 10000))
  const [r2, setR2] = useState<number>(() => clamp(toNum(preset?.R2, 680), 47, 10000))

  const calc = useMemo(() => {
    if (mode === 'series') {
      const rEq = r1 + r2
      const iTotal = (vs / rEq) * 1000
      const v1 = (iTotal / 1000) * r1
      const v2 = (iTotal / 1000) * r2
      const p1 = v1 * iTotal
      const p2 = v2 * iTotal
      return { rEq, iTotal, i1: iTotal, i2: iTotal, v1, v2, maxPower: Math.max(p1, p2) }
    }
    const rEq = (r1 * r2) / (r1 + r2)
    const i1 = (vs / r1) * 1000
    const i2 = (vs / r2) * 1000
    const iTotal = i1 + i2
    const p1 = vs * i1
    const p2 = vs * i2
    return { rEq, iTotal, i1, i2, v1: vs, v2: vs, maxPower: Math.max(p1, p2) }
  }, [mode, vs, r1, r2])

  const isOverload = calc.iTotal > 100 || calc.maxPower > 250
  const isLow = calc.iTotal < 1

  const status: StatusInfo = isOverload
    ? {
        tone: 'danger',
        label: 'Danger: Overcurrent',
        detail: `Max branch power ${formatPower(calc.maxPower)} or total current too high`,
      }
    : isLow
      ? {
          tone: 'underdriven',
          label: 'Underdriven',
          detail: 'Very small total current',
        }
      : {
          tone: 'optimal',
          label: 'Optimal · Safe',
          detail: mode === 'series' ? 'Same current flows through R1 and R2' : 'Same voltage across both branches',
        }

  const flowTotal = getFlowStyle(calc.iTotal, isOverload)
  const flow1 = getFlowStyle(calc.i1, isOverload)
  const flow2 = getFlowStyle(calc.i2, isOverload)

  return (
    <WidgetFrame
      title="Series vs. Parallel Network"
      subtitle={mode === 'series' ? 'R_eq = R1 + R2 · Same current' : '1/R_eq = 1/R1 + 1/R2 · Same voltage'}
      metrics={[
        { label: 'R_eq', value: formatOhms(calc.rEq) },
        { label: 'I_total', value: formatCurrent(calc.iTotal), tone: isOverload ? 'danger' : isLow ? 'underdriven' : 'optimal' },
        { label: 'I_1', value: formatCurrent(calc.i1) },
        { label: 'I_2', value: formatCurrent(calc.i2) },
      ]}
      status={status}
      wokwiUrl={wokwiUrl}
      controls={
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            {(['series', 'parallel'] as SeriesParallelMode[]).map((m) => {
              const active = mode === m
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  style={{
                    padding: '6px 14px',
                    borderRadius: 999,
                    border: active ? '1px solid var(--accent, #A78BFA)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: active ? 'var(--accent-soft, rgba(167,139,250,0.14))' : 'transparent',
                    color: active ? 'var(--accent, #A78BFA)' : 'var(--text-secondary, #9A968E)',
                    fontSize: 12.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                    textTransform: 'capitalize',
                  }}
                >
                  {m}
                </button>
              )
            })}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 14 }}>
            <SliderField
              label="Supply (Vs)"
              valueLabel={`${vs.toFixed(1)} V`}
              min={3}
              max={12}
              step={0.5}
              value={vs}
              onChange={setVs}
            />
            <SliderField
              label="Resistor R1"
              valueLabel={formatOhms(r1)}
              min={47}
              max={10000}
              step={1}
              value={r1}
              onChange={setR1}
            />
            <SliderField
              label="Resistor R2"
              valueLabel={formatOhms(r2)}
              min={47}
              max={10000}
              step={1}
              value={r2}
              onChange={setR2}
            />
          </div>
        </div>
      }
    >
      <svg viewBox="0 0 560 220" width="100%" style={{ display: 'block', maxHeight: 230 }} role="img" aria-label="Interactive series and parallel resistor circuit">
        <SvgGridPattern id="ew-grid-sp" />
        <rect width="560" height="220" fill="url(#ew-grid-sp)" />

        {/* Battery shared left */}
        <g transform="translate(88, 110)">
          <line x1="-16" y1="-12" x2="16" y2="-12" stroke="#F8FAFC" strokeWidth="2.5" />
          <line x1="-9" y1="-2" x2="9" y2="-2" stroke="#A78BFA" strokeWidth="4" />
          <line x1="-16" y1="8" x2="16" y2="8" stroke="#F8FAFC" strokeWidth="2.5" />
          <line x1="-9" y1="18" x2="9" y2="18" stroke="#64748B" strokeWidth="4" />
          <text x="-26" y="-12" fill="#A78BFA" fontSize="12" fontWeight="700" textAnchor="end">+</text>
          <text x="-26" y="18" fill="#94A3B8" fontSize="12" fontWeight="700" textAnchor="end">−</text>
          <text x="-30" y="4" fill="#F2F0EB" fontSize="12" fontWeight="600" textAnchor="end" style={{ fontVariantNumeric: 'tabular-nums' }}>
            {vs.toFixed(1)} V
          </text>
        </g>

        {mode === 'series' ? (
          <>
            <path d="M 88 92 L 88 52 L 468 52 L 468 172 L 88 172 L 88 128" fill="none" stroke="#475569" strokeWidth="2.5" strokeLinejoin="round" />
            <path
              className="ew-flow-line"
              d="M 88 92 L 88 52 L 468 52 L 468 172 L 88 172 L 88 128"
              fill="none"
              stroke={flowTotal.stroke}
              strokeWidth={flowTotal.strokeWidth}
              strokeDasharray={flowTotal.strokeDasharray}
              style={{
                animationDuration: flowTotal.animationDuration,
                animationPlayState: flowTotal.animationPlayState,
                opacity: flowTotal.opacity,
              }}
            />

            {/* R1 */}
            <g transform="translate(215, 52)">
              <rect x="-42" y="-16" width="84" height="32" rx="6" fill="#2A2C33" stroke="#94A3B8" strokeWidth="2" />
              <polyline points="-30,0 -22,-7 -14,7 -6,-7 2,7 10,-7 18,7 26,-7 30,0" fill="none" stroke="#E2E8F0" strokeWidth="1.8" />
              <text x="0" y="-24" fill="#F2F0EB" fontSize="11.5" fontWeight="600" textAnchor="middle" style={{ fontVariantNumeric: 'tabular-nums' }}>
                R1 = {formatOhms(r1)}
              </text>
              <text x="0" y="32" fill="#C4B5FD" fontSize="10.5" textAnchor="middle" style={{ fontVariantNumeric: 'tabular-nums' }}>
                V1 = {formatVolts(calc.v1)}
              </text>
            </g>

            {/* R2 */}
            <g transform="translate(360, 52)">
              <rect x="-42" y="-16" width="84" height="32" rx="6" fill="#2A2C33" stroke="#94A3B8" strokeWidth="2" />
              <polyline points="-30,0 -22,-7 -14,7 -6,-7 2,7 10,-7 18,7 26,-7 30,0" fill="none" stroke="#E2E8F0" strokeWidth="1.8" />
              <text x="0" y="-24" fill="#F2F0EB" fontSize="11.5" fontWeight="600" textAnchor="middle" style={{ fontVariantNumeric: 'tabular-nums' }}>
                R2 = {formatOhms(r2)}
              </text>
              <text x="0" y="32" fill="#C4B5FD" fontSize="10.5" textAnchor="middle" style={{ fontVariantNumeric: 'tabular-nums' }}>
                V2 = {formatVolts(calc.v2)}
              </text>
            </g>

            <text x="278" y="152" fill="#94A3B8" fontSize="11.5" textAnchor="middle" style={{ fontVariantNumeric: 'tabular-nums' }}>
              I_total = I_1 = I_2 = {formatCurrent(calc.iTotal)}  ·  R_eq = {formatOhms(calc.rEq)}
            </text>
          </>
        ) : (
          <>
            {/* Top & bottom rails */}
            <path d="M 88 92 L 88 46 L 448 46" fill="none" stroke="#475569" strokeWidth="2.5" />
            <path d="M 88 128 L 88 176 L 448 176" fill="none" stroke="#475569" strokeWidth="2.5" />

            {/* Branch 1 */}
            <path d="M 270 46 L 270 176" fill="none" stroke="#475569" strokeWidth="2.5" />
            <path
              className="ew-flow-line"
              d="M 270 46 L 270 176"
              fill="none"
              stroke={flow1.stroke}
              strokeWidth={flow1.strokeWidth}
              strokeDasharray={flow1.strokeDasharray}
              style={{
                animationDuration: flow1.animationDuration,
                animationPlayState: flow1.animationPlayState,
                opacity: flow1.opacity,
              }}
            />

            {/* Branch 2 */}
            <path d="M 448 46 L 448 176" fill="none" stroke="#475569" strokeWidth="2.5" />
            <path
              className="ew-flow-line"
              d="M 448 46 L 448 176"
              fill="none"
              stroke={flow2.stroke}
              strokeWidth={flow2.strokeWidth}
              strokeDasharray={flow2.strokeDasharray}
              style={{
                animationDuration: flow2.animationDuration,
                animationPlayState: flow2.animationPlayState,
                opacity: flow2.opacity,
              }}
            />

            {/* Main feeder flow */}
            <path
              className="ew-flow-line"
              d="M 88 92 L 88 46 L 270 46"
              fill="none"
              stroke={flowTotal.stroke}
              strokeWidth={flowTotal.strokeWidth}
              strokeDasharray={flowTotal.strokeDasharray}
              style={{
                animationDuration: flowTotal.animationDuration,
                animationPlayState: flowTotal.animationPlayState,
                opacity: flowTotal.opacity,
              }}
            />

            {/* R1 vertical */}
            <g transform="translate(270, 111)">
              <rect x="-17" y="-26" width="34" height="52" rx="6" fill="#2A2C33" stroke="#94A3B8" strokeWidth="2" />
              <polyline points="0,-20 -7,-13 7,-6 -7,1 7,8 -7,15 0,20" fill="none" stroke="#E2E8F0" strokeWidth="1.8" />
              <text x="-26" y="-8" fill="#F2F0EB" fontSize="11.5" fontWeight="600" textAnchor="end" style={{ fontVariantNumeric: 'tabular-nums' }}>
                R1 = {formatOhms(r1)}
              </text>
              <text x="-26" y="7" fill="#C4B5FD" fontSize="10.5" textAnchor="end" style={{ fontVariantNumeric: 'tabular-nums' }}>
                I_1 = {formatCurrent(calc.i1)}
              </text>
              <text x="-26" y="21" fill="#94A3B8" fontSize="10" textAnchor="end" style={{ fontVariantNumeric: 'tabular-nums' }}>
                V1 = {formatVolts(calc.v1)}
              </text>
            </g>

            {/* R2 vertical */}
            <g transform="translate(448, 111)">
              <rect x="-17" y="-26" width="34" height="52" rx="6" fill="#2A2C33" stroke="#94A3B8" strokeWidth="2" />
              <polyline points="0,-20 -7,-13 7,-6 -7,1 7,8 -7,15 0,20" fill="none" stroke="#E2E8F0" strokeWidth="1.8" />
              <text x="-26" y="-8" fill="#F2F0EB" fontSize="11.5" fontWeight="600" textAnchor="end" style={{ fontVariantNumeric: 'tabular-nums' }}>
                R2 = {formatOhms(r2)}
              </text>
              <text x="-26" y="7" fill="#C4B5FD" fontSize="10.5" textAnchor="end" style={{ fontVariantNumeric: 'tabular-nums' }}>
                I_2 = {formatCurrent(calc.i2)}
              </text>
              <text x="-26" y="21" fill="#94A3B8" fontSize="10" textAnchor="end" style={{ fontVariantNumeric: 'tabular-nums' }}>
                V2 = {formatVolts(calc.v2)}
              </text>
            </g>

            <text x="178" y="34" fill="#C4B5FD" fontSize="10.5" fontWeight="600" textAnchor="middle" style={{ fontVariantNumeric: 'tabular-nums' }}>
              I_total = {formatCurrent(calc.iTotal)}
            </text>
          </>
        )}
      </svg>
    </WidgetFrame>
  )
}

export function CircuitWidget({ kind, preset, wokwiUrl }: CircuitWidgetProps): ReactElement {
  const safeUrl = wokwiUrl || DEFAULT_WOKWI_URL
  switch (kind) {
    case 'ohm-loop':
      return <OhmLoopWidget preset={preset} wokwiUrl={safeUrl} />
    case 'voltage-divider':
      return <VoltageDividerWidget preset={preset} wokwiUrl={safeUrl} />
    case 'led-resistor':
      return <LedResistorWidget preset={preset} wokwiUrl={safeUrl} />
    case 'series-parallel':
      return <SeriesParallelWidget preset={preset} wokwiUrl={safeUrl} />
  }
}
