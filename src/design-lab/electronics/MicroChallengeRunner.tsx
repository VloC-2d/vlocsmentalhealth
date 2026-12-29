import { type ReactElement, useMemo, useState } from 'react'
import { MathText } from '../../learning/renderers/MathText'
import type {
  ColorCodeChallenge,
  CommercialCalcChallenge,
  MicroChallenge,
  SpotFaultChallenge,
  SymbolPinoutChallenge,
} from './types'

export interface MicroChallengeRunnerProps {
  challenges: MicroChallenge[]
  onComplete: (summary: { total: number; firstTryCorrect: number }) => void
  onExit: () => void
}

interface BandColorSpec {
  id: string
  label: string
  hex: string
  digit?: number
  multiplier?: number
  tolerance?: string
}

const BAND_PALETTE: BandColorSpec[] = [
  { id: 'black', label: 'Black', hex: '#232428', digit: 0, multiplier: 1 },
  { id: 'brown', label: 'Brown', hex: '#7C4A26', digit: 1, multiplier: 10, tolerance: '±1%' },
  { id: 'red', label: 'Red', hex: '#DC2626', digit: 2, multiplier: 100, tolerance: '±2%' },
  { id: 'orange', label: 'Orange', hex: '#EA580C', digit: 3, multiplier: 1000 },
  { id: 'yellow', label: 'Yellow', hex: '#EAB308', digit: 4, multiplier: 10000 },
  { id: 'green', label: 'Green', hex: '#16A34A', digit: 5, multiplier: 100000, tolerance: '±0.5%' },
  { id: 'blue', label: 'Blue', hex: '#2563EB', digit: 6, multiplier: 1000000 },
  { id: 'violet', label: 'Violet', hex: '#9333EA', digit: 7, multiplier: 10000000 },
  { id: 'gray', label: 'Gray', hex: '#6B7280', digit: 8 },
  { id: 'white', label: 'White', hex: '#F3F4F6', digit: 9 },
  { id: 'gold', label: 'Gold', hex: '#D4A537', multiplier: 0.1, tolerance: '±5%' },
  { id: 'silver', label: 'Silver', hex: '#9CA3AF', multiplier: 0.01, tolerance: '±10%' },
]

const BAND_BY_ID: Record<string, BandColorSpec> = Object.fromEntries(
  BAND_PALETTE.map((b) => [b.id, b]),
)

function resolveBandHex(name: string): string {
  const normalized = name.trim().toLowerCase()
  if (normalized === 'grey') return BAND_BY_ID.gray?.hex ?? '#6B7280'
  return BAND_BY_ID[normalized]?.hex ?? '#94A3B8'
}

function formatOhms(ohms: number): string {
  if (ohms >= 1_000_000) {
    const m = ohms / 1_000_000
    return `${Number.isInteger(m) ? m : m.toFixed(1)} MΩ`
  }
  if (ohms >= 1000) {
    const k = ohms / 1000
    return `${Number.isInteger(k) ? k : k.toFixed(k < 10 ? 1 : 0).replace(/\.0$/, '')} kΩ`
  }
  return `${Math.round(ohms * 100) / 100} Ω`
}

function computeBuiltOhms(b1: string, b2: string, mult: string): number {
  const d1 = BAND_BY_ID[b1]?.digit ?? 0
  const d2 = BAND_BY_ID[b2]?.digit ?? 0
  const m = BAND_BY_ID[mult]?.multiplier ?? 1
  return (d1 * 10 + d2) * m
}

function buildFallbackOptions(target: number): number[] {
  const set = new Set<number>([target])
  const candidates = [target * 10, target / 10, target * 2, Math.max(10, Math.round(target / 2))]
  for (const c of candidates) {
    if (set.size < 4 && c > 0 && Number.isFinite(c)) {
      set.add(Math.round(c))
    }
  }
  return Array.from(set).sort((a, b) => a - b)
}

function SvgResistorGraphic({ bands, label }: { bands: [string, string, string, string]; label?: string }): ReactElement {
  return (
    <svg
      viewBox="0 0 420 140"
      width="100%"
      style={{ display: 'block', maxHeight: 150 }}
      role="img"
      aria-label={label ?? 'Four-band axial resistor'}
    >
      <defs>
        <pattern id="mc-grid-res" width="24" height="24" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="0.8" fill="rgba(255,255,255,0.08)" />
        </pattern>
      </defs>
      <rect width="420" height="140" fill="url(#mc-grid-res)" />

      {/* Metal leads */}
      <line x1="36" y1="70" x2="384" y2="70" stroke="#CBD5E1" strokeWidth="7" strokeLinecap="round" />

      {/* Ceramic resistor body */}
      <rect x="96" y="34" width="228" height="72" rx="22" fill="#D8C29B" stroke="#857458" strokeWidth="2.5" />

      {/* Subtle highlight strip for cylindrical depth */}
      <rect x="108" y="42" width="204" height="10" rx="5" fill="rgba(255,255,255,0.16)" />

      {/* 4 color bands */}
      <rect x="128" y="35.5" width="22" height="69" fill={resolveBandHex(bands[0])} />
      <rect x="168" y="35.5" width="22" height="69" fill={resolveBandHex(bands[1])} />
      <rect x="208" y="35.5" width="22" height="69" fill={resolveBandHex(bands[2])} />
      <rect x="268" y="35.5" width="20" height="69" fill={resolveBandHex(bands[3])} />

      {/* Subtle band markers */}
      <text x="139" y="124" fill="#94A3B8" fontSize="10.5" fontWeight="600" textAnchor="middle">1st</text>
      <text x="179" y="124" fill="#94A3B8" fontSize="10.5" fontWeight="600" textAnchor="middle">2nd</text>
      <text x="219" y="124" fill="#94A3B8" fontSize="10.5" fontWeight="600" textAnchor="middle">Mult</text>
      <text x="278" y="124" fill="#94A3B8" fontSize="10.5" fontWeight="600" textAnchor="middle">Tol</text>
    </svg>
  )
}

function SchematicSymbolSvg({ symbol }: { symbol: SymbolPinoutChallenge['symbol'] }): ReactElement {
  return (
    <svg
      viewBox="0 0 360 150"
      width="100%"
      style={{ display: 'block', maxHeight: 160 }}
      role="img"
      aria-label={`Schematic symbol: ${symbol}`}
    >
      <defs>
        <pattern id="mc-grid-sym" width="24" height="24" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="0.8" fill="rgba(255,255,255,0.08)" />
        </pattern>
      </defs>
      <rect width="360" height="150" fill="url(#mc-grid-sym)" />

      <g transform="translate(180, 75)" stroke="#F2F0EB" strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round">
        {symbol === 'resistor' && (
          <>
            <line x1="-110" y1="0" x2="-55" y2="0" />
            <polyline points="-55,0 -42,-18 -25,18 -8,-18 8,18 25,-18 42,18 55,0" stroke="#C4B5FD" />
            <line x1="55" y1="0" x2="110" y2="0" />
          </>
        )}

        {symbol === 'led' && (
          <>
            <line x1="-100" y1="0" x2="-22" y2="0" />
            <polygon points="-22,-22 -22,22 22,0" fill="rgba(167,139,250,0.2)" stroke="#C4B5FD" />
            <line x1="22" y1="-22" x2="22" y2="22" stroke="#F2F0EB" />
            <line x1="22" y1="0" x2="100" y2="0" />
            {/* Emitted light arrows */}
            <line x1="-4" y1="-28" x2="14" y2="-46" stroke="#A78BFA" strokeWidth="2.4" />
            <polyline points="6,-46 14,-46 14,-38" stroke="#A78BFA" strokeWidth="2.4" />
            <line x1="12" y1="-20" x2="30" y2="-38" stroke="#A78BFA" strokeWidth="2.4" />
            <polyline points="22,-38 30,-38 30,-30" stroke="#A78BFA" strokeWidth="2.4" />
          </>
        )}

        {symbol === 'diode' && (
          <>
            <line x1="-100" y1="0" x2="-24" y2="0" />
            <polygon points="-24,-22 -24,22 22,0" fill="rgba(167,139,250,0.16)" stroke="#C4B5FD" />
            <line x1="22" y1="-22" x2="22" y2="22" stroke="#F2F0EB" />
            <line x1="22" y1="0" x2="100" y2="0" />
          </>
        )}

        {symbol === 'battery' && (
          <>
            <line x1="-100" y1="0" x2="-18" y2="0" />
            <line x1="-18" y1="-28" x2="-18" y2="28" stroke="#A78BFA" strokeWidth="3.5" />
            <line x1="-4" y1="-15" x2="-4" y2="15" stroke="#94A3B8" strokeWidth="5.5" />
            <line x1="10" y1="-28" x2="10" y2="28" stroke="#A78BFA" strokeWidth="3.5" />
            <line x1="24" y1="-15" x2="24" y2="15" stroke="#94A3B8" strokeWidth="5.5" />
            <line x1="24" y1="0" x2="100" y2="0" />
            <text x="-34" y="-22" fill="#A78BFA" fontSize="16" stroke="none" fontWeight="700">+</text>
            <text x="34" y="-22" fill="#94A3B8" fontSize="16" stroke="none" fontWeight="700">−</text>
          </>
        )}

        {symbol === 'switch' && (
          <>
            <line x1="-100" y1="0" x2="-34" y2="0" />
            <circle cx="-34" cy="0" r="6" fill="#1D1E22" stroke="#C4B5FD" />
            <line x1="-29" y1="-4" x2="28" y2="-28" stroke="#A78BFA" strokeWidth="3.5" />
            <circle cx="34" cy="0" r="6" fill="#1D1E22" stroke="#C4B5FD" />
            <line x1="34" y1="0" x2="100" y2="0" />
          </>
        )}

        {symbol === 'potentiometer' && (
          <>
            <line x1="-105" y1="10" x2="-52" y2="10" />
            <polyline points="-52,10 -40,-8 -24,26 -8,-8 8,26 24,-8 40,26 52,10" stroke="#C4B5FD" />
            <line x1="52" y1="10" x2="105" y2="10" />
            {/* Wiper arrow */}
            <line x1="0" y1="-46" x2="0" y2="-10" stroke="#A78BFA" />
            <polyline points="-8,-19 0,-10 8,-19" stroke="#A78BFA" />
          </>
        )}

        {symbol === 'capacitor' && (
          <>
            <line x1="-100" y1="0" x2="-12" y2="0" />
            <line x1="-12" y1="-30" x2="-12" y2="30" stroke="#C4B5FD" strokeWidth="4" />
            <line x1="12" y1="-30" x2="12" y2="30" stroke="#C4B5FD" strokeWidth="4" />
            <line x1="12" y1="0" x2="100" y2="0" />
          </>
        )}

        {symbol === 'ground' && (
          <>
            <line x1="0" y1="-48" x2="0" y2="0" />
            <line x1="-34" y1="0" x2="34" y2="0" stroke="#C4B5FD" strokeWidth="3.8" />
            <line x1="-22" y1="13" x2="22" y2="13" stroke="#C4B5FD" strokeWidth="3.4" />
            <line x1="-10" y1="26" x2="10" y2="26" stroke="#C4B5FD" strokeWidth="3" />
          </>
        )}
      </g>
    </svg>
  )
}

function SpotFaultSchematic({
  challenge,
  selectedPartId,
  answered,
  onPickPart,
}: {
  challenge: SpotFaultChallenge
  selectedPartId: string | null
  answered: boolean
  onPickPart: (partId: string) => void
}): ReactElement {
  const getPartStroke = (partId: string, base: string): string => {
    if (!answered) {
      return selectedPartId === partId ? '#A78BFA' : base
    }
    if (partId === challenge.faultPartId) return '#22C55E'
    if (partId === selectedPartId) return '#EF4444'
    return base
  }

  const interactiveStyle = (partId: string) => ({
    cursor: answered ? 'default' : 'pointer',
    outline: 'none',
    filter: selectedPartId === partId ? 'brightness(1.18)' : undefined,
  })

  // Match canonical part IDs safely so clicking hotspots always maps to a real part in challenge.parts
  const findPartId = (keywords: string[], fallbackIndex: number): string => {
    const exact = challenge.parts.find((p) => keywords.includes(p.id.toLowerCase()))
    if (exact) return exact.id
    const partial = challenge.parts.find((p) =>
      keywords.some((k) => p.id.toLowerCase().includes(k) || p.label.toLowerCase().includes(k)),
    )
    if (partial) return partial.id
    return challenge.parts[fallbackIndex]?.id ?? challenge.faultPartId
  }

  const batteryId = findPartId(['battery', 'source', 'supply', 'power', 'vs'], 0)
  const resistorId = findPartId(['resistor', 'r1', 'wire', 'bypass', 'path', 'gap', 'missing'], 1)
  const ledId = findPartId(['led', 'diode', 'lamp', 'load'], Math.min(2, challenge.parts.length - 1))
  const groundId = findPartId(['ground', 'gnd', 'return', 'rail', 'floating', 'open'], Math.min(3, challenge.parts.length - 1))

  return (
    <svg
      viewBox="0 0 540 205"
      width="100%"
      style={{ display: 'block', maxHeight: 215 }}
      role="img"
      aria-label={`Interactive fault-finding schematic: ${challenge.scene}`}
    >
      <defs>
        <pattern id="mc-grid-fault" width="24" height="24" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="0.8" fill="rgba(255,255,255,0.08)" />
        </pattern>
      </defs>
      <rect width="540" height="205" fill="url(#mc-grid-fault)" />

      {/* Base outer loop */}
      {challenge.scene === 'led-no-resistor' && (
        <>
          <path d="M 96 86 L 96 46 L 444 46 L 444 162 L 96 162 L 96 122" fill="none" stroke="#64748B" strokeWidth="2.6" />
          {/* Missing resistor direct wire hotspot */}
          <g
            onClick={() => !answered && onPickPart(resistorId)}
            style={interactiveStyle(resistorId)}
          >
            <rect x="205" y="24" width="130" height="44" rx="8" fill="rgba(167,139,250,0.08)" stroke={getPartStroke(resistorId, '#475569')} strokeWidth="2" strokeDasharray="5 4" />
            <line x1="212" y1="46" x2="328" y2="46" stroke={getPartStroke(resistorId, '#CBD5E1')} strokeWidth="3" />
            <text x="270" y="18" fill="#CBD5E1" fontSize="10.5" fontWeight="600" textAnchor="middle">Direct Wire (Top Path)</text>
          </g>
        </>
      )}

      {challenge.scene === 'reversed-led' && (
        <>
          <path d="M 96 86 L 96 46 L 444 46 L 444 162 L 96 162 L 96 122" fill="none" stroke="#64748B" strokeWidth="2.6" />
          {/* Resistor */}
          <g onClick={() => !answered && onPickPart(resistorId)} style={interactiveStyle(resistorId)}>
            <rect x="224" y="28" width="92" height="36" rx="7" fill="#2A2C33" stroke={getPartStroke(resistorId, '#94A3B8')} strokeWidth="2.2" />
            <polyline points="236,46 244,38 252,54 260,38 268,54 276,38 284,54 292,38 304,46" fill="none" stroke="#E2E8F0" strokeWidth="2" />
            <text x="270" y="19" fill="#CBD5E1" fontSize="10.5" fontWeight="600" textAnchor="middle">R1 = 330 Ω</text>
          </g>
        </>
      )}

      {challenge.scene === 'short-circuit' && (
        <>
          <path d="M 96 86 L 96 46 L 444 46 L 444 162 L 96 162 L 96 122" fill="none" stroke="#64748B" strokeWidth="2.6" />
          {/* Short bypass wire directly across battery rails */}
          <g onClick={() => !answered && onPickPart(resistorId)} style={interactiveStyle(resistorId)}>
            <rect x="236" y="42" width="44" height="124" rx="8" fill="rgba(239,68,68,0.08)" stroke={getPartStroke(resistorId, '#F87171')} strokeWidth="2" strokeDasharray="5 4" />
            <line x1="258" y1="46" x2="258" y2="162" stroke={getPartStroke(resistorId, '#F87171')} strokeWidth="3.5" />
            <text x="258" y="34" fill="#FCA5A5" fontSize="10.5" fontWeight="600" textAnchor="middle">Bypass Wire</text>
          </g>
          {/* Normal load resistor on right */}
          <g transform="translate(362, 46)">
            <rect x="-32" y="-14" width="64" height="28" rx="6" fill="#2A2C33" stroke="#94A3B8" strokeWidth="1.8" />
            <text x="0" y="4" fill="#E2E8F0" fontSize="10" fontWeight="600" textAnchor="middle">330 Ω</text>
          </g>
        </>
      )}

      {challenge.scene === 'floating-rail' && (
        <>
          <path d="M 96 86 L 96 46 L 444 46 L 444 162 L 320 162" fill="none" stroke="#64748B" strokeWidth="2.6" />
          <path d="M 218 162 L 96 162 L 96 122" fill="none" stroke="#64748B" strokeWidth="2.6" />
          {/* Resistor */}
          <g onClick={() => !answered && onPickPart(resistorId)} style={interactiveStyle(resistorId)}>
            <rect x="224" y="28" width="92" height="36" rx="7" fill="#2A2C33" stroke={getPartStroke(resistorId, '#94A3B8')} strokeWidth="2.2" />
            <polyline points="236,46 244,38 252,54 260,38 268,54 276,38 284,54 292,38 304,46" fill="none" stroke="#E2E8F0" strokeWidth="2" />
            <text x="270" y="19" fill="#CBD5E1" fontSize="10.5" fontWeight="600" textAnchor="middle">R1 = 330 Ω</text>
          </g>
          {/* Floating open return rail */}
          <g onClick={() => !answered && onPickPart(groundId)} style={interactiveStyle(groundId)}>
            <rect x="206" y="138" width="126" height="48" rx="8" fill="rgba(245,158,11,0.08)" stroke={getPartStroke(groundId, '#F59E0B')} strokeWidth="2" strokeDasharray="5 4" />
            <circle cx="218" cy="162" r="4.5" fill="#F59E0B" />
            <circle cx="320" cy="162" r="4.5" fill="#F59E0B" />
            <text x="269" y="156" fill="#FCD34D" fontSize="10.5" fontWeight="600" textAnchor="middle">Open Gap (No GND)</text>
          </g>
        </>
      )}

      {/* Battery (always left) */}
      <g transform="translate(96, 104)" onClick={() => !answered && onPickPart(batteryId)} style={interactiveStyle(batteryId)}>
        <rect x="-42" y="-34" width="76" height="68" rx="10" fill="rgba(255,255,255,0.03)" stroke={getPartStroke(batteryId, 'rgba(255,255,255,0.12)')} strokeWidth="2" />
        <line x1="-14" y1="-12" x2="14" y2="-12" stroke="#F8FAFC" strokeWidth="2.5" />
        <line x1="-8" y1="-2" x2="8" y2="-2" stroke="#A78BFA" strokeWidth="4" />
        <line x1="-14" y1="8" x2="14" y2="8" stroke="#F8FAFC" strokeWidth="2.5" />
        <line x1="-8" y1="18" x2="8" y2="18" stroke="#64748B" strokeWidth="4" />
        <text x="-22" y="-12" fill="#A78BFA" fontSize="11" fontWeight="700" textAnchor="end">+</text>
        <text x="-22" y="18" fill="#94A3B8" fontSize="11" fontWeight="700" textAnchor="end">−</text>
        <text x="-2" y="47" fill="#CBD5E1" fontSize="10.5" fontWeight="600" textAnchor="middle">Battery (5 V)</text>
      </g>

      {/* LED (always right) */}
      <g transform="translate(444, 104)" onClick={() => !answered && onPickPart(ledId)} style={interactiveStyle(ledId)}>
        <rect x="-34" y="-34" width="68" height="68" rx="10" fill="rgba(255,255,255,0.03)" stroke={getPartStroke(ledId, 'rgba(255,255,255,0.12)')} strokeWidth="2" />
        <circle cx="0" cy="0" r="18" fill={challenge.scene === 'led-no-resistor' ? 'rgba(239,68,68,0.28)' : 'rgba(167,139,250,0.18)'} stroke={challenge.scene === 'led-no-resistor' ? '#EF4444' : '#C4B5FD'} strokeWidth="2" />
        {challenge.scene === 'reversed-led' ? (
          <>
            {/* Reversed: cathode bar at top facing + */}
            <line x1="-8" y1="-8" x2="8" y2="-8" stroke="#F8FAFC" strokeWidth="2.4" />
            <polygon points="-8,8 8,8 0,-7" fill="#F8FAFC" />
          </>
        ) : (
          <>
            <polygon points="-8,-8 8,-8 0,7" fill="#F8FAFC" />
            <line x1="-8" y1="8" x2="8" y2="8" stroke="#F8FAFC" strokeWidth="2.4" />
          </>
        )}
        <text x="0" y="47" fill="#CBD5E1" fontSize="10.5" fontWeight="600" textAnchor="middle">
          {challenge.scene === 'reversed-led' ? 'LED (Reversed)' : 'LED'}
        </text>
      </g>
    </svg>
  )
}

function normalizeLatexDisplay(formula: string): string {
  const trimmed = formula.trim()
  if (trimmed.includes('$')) return trimmed
  return `$$${trimmed}$$`
}

export function MicroChallengeRunner({
  challenges,
  onComplete,
  onExit,
}: MicroChallengeRunnerProps): ReactElement {
  const total = challenges.length

  const [queue, setQueue] = useState<MicroChallenge[]>(() => [...challenges])
  const [masteredIds, setMasteredIds] = useState<Set<string>>(() => new Set())
  const [attemptedIds, setAttemptedIds] = useState<Set<string>>(() => new Set())
  const [firstTryCorrectIds, setFirstTryCorrectIds] = useState<Set<string>>(() => new Set())
  const [requeuedIds, setRequeuedIds] = useState<Set<string>>(() => new Set())

  // Per-turn answer state
  const [selectedOption, setSelectedOption] = useState<string | number | null>(null)
  const [feedback, setFeedback] = useState<{ correct: boolean; message: string } | null>(null)

  // Builder state for color-code build mode
  const [b1, setB1] = useState<string>('brown')
  const [b2, setB2] = useState<string>('black')
  const [bMult, setBMult] = useState<string>('brown')
  const [bTol, setBTol] = useState<string>('gold')

  const current = queue[0] ?? null
  const isFinished = total > 0 && queue.length === 0

  const firstTryAccuracyPct = useMemo(() => {
    if (total === 0) return 100
    return Math.round((firstTryCorrectIds.size / total) * 100)
  }, [firstTryCorrectIds.size, total])

  const resetTurnState = () => {
    setSelectedOption(null)
    setFeedback(null)
  }

  const recordOutcome = (challenge: MicroChallenge, correct: boolean, picked?: string | number) => {
    if (feedback) return
    if (picked !== undefined) setSelectedOption(picked)

    const isFirstAttempt = !attemptedIds.has(challenge.id)
    setAttemptedIds((prev) => {
      const next = new Set(prev)
      next.add(challenge.id)
      return next
    })

    if (correct) {
      if (isFirstAttempt) {
        setFirstTryCorrectIds((prev) => {
          const next = new Set(prev)
          next.add(challenge.id)
          return next
        })
      }
      setMasteredIds((prev) => {
        const next = new Set(prev)
        next.add(challenge.id)
        return next
      })
      setRequeuedIds((prev) => {
        if (!prev.has(challenge.id)) return prev
        const next = new Set(prev)
        next.delete(challenge.id)
        return next
      })
      setFeedback({ correct: true, message: challenge.explanation })
    } else {
      setRequeuedIds((prev) => {
        const next = new Set(prev)
        next.add(challenge.id)
        return next
      })
      setFeedback({ correct: false, message: challenge.explanation })
    }
  }

  const handleNext = () => {
    if (!current || !feedback) return
    setQueue((prev) => {
      const [, ...rest] = prev
      if (feedback.correct) return rest
      return [...rest, current]
    })
    resetTurnState()
  }

  if (total === 0) {
    return (
      <div
        style={{
          background: 'var(--bg-surface, #1D1D1B)',
          border: '1px solid var(--border-subtle, rgba(255,255,255,0.06))',
          borderRadius: 18,
          padding: 28,
          textAlign: 'center',
        }}
      >
        <p style={{ color: 'var(--text-secondary, #9A968E)', fontSize: 14, margin: '0 0 16px' }}>
          No challenges available for this lesson yet.
        </p>
        <button
          type="button"
          onClick={() => onComplete({ total: 0, firstTryCorrect: 0 })}
          style={{
            padding: '10px 20px',
            borderRadius: 10,
            border: 'none',
            background: 'var(--accent, #A78BFA)',
            color: '#FFFFFF',
            fontWeight: 600,
            fontSize: 13.5,
            cursor: 'pointer',
          }}
        >
          Finish Lesson →
        </button>
      </div>
    )
  }

  if (isFinished || !current) {
    return (
      <div
        style={{
          background: 'var(--bg-surface, #1D1D1B)',
          border: '1px solid var(--border-subtle, rgba(255,255,255,0.06))',
          borderRadius: 18,
          padding: 32,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          gap: 18,
          boxShadow: 'var(--shadow-card, none)',
        }}
      >
        <div
          style={{
            width: 52,
            height: 52,
            borderRadius: '50%',
            background: 'rgba(34, 197, 94, 0.14)',
            border: '1px solid rgba(34, 197, 94, 0.34)',
            color: '#22C55E',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 24,
            fontWeight: 700,
          }}
        >
          ✓
        </div>

        <div>
          <h3 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: 28, fontWeight: 400, color: 'var(--text-primary, #F2F0EB)' }}>
            All Challenges Mastered
          </h3>
          <p style={{ margin: '6px 0 0', fontSize: 13.5, color: 'var(--text-secondary, #9A968E)' }}>
            Every concept checked cleanly with zero penalties.
          </p>
        </div>

        <div
          style={{
            display: 'flex',
            gap: 14,
            flexWrap: 'wrap',
            justifyContent: 'center',
            width: '100%',
            maxWidth: 380,
          }}
        >
          <div
            style={{
              flex: '1 1 150px',
              background: 'var(--bg-subtle, #262623)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.06))',
              borderRadius: 12,
              padding: '12px 16px',
            }}
          >
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary, #9A968E)' }}>First-try accuracy</div>
            <div
              style={{
                fontSize: 22,
                fontWeight: 700,
                color: 'var(--text-primary, #F2F0EB)',
                marginTop: 4,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {firstTryAccuracyPct}%
            </div>
          </div>

          <div
            style={{
              flex: '1 1 150px',
              background: 'var(--bg-subtle, #262623)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.06))',
              borderRadius: 12,
              padding: '12px 16px',
            }}
          >
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary, #9A968E)' }}>First-try score</div>
            <div
              style={{
                fontSize: 22,
                fontWeight: 700,
                color: 'var(--text-primary, #F2F0EB)',
                marginTop: 4,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {firstTryCorrectIds.size} / {total}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onComplete({ total, firstTryCorrect: firstTryCorrectIds.size })}
          style={{
            marginTop: 6,
            padding: '11px 24px',
            borderRadius: 10,
            border: 'none',
            background: 'var(--accent, #A78BFA)',
            color: '#FFFFFF',
            fontWeight: 600,
            fontSize: 14,
            cursor: 'pointer',
          }}
        >
          Finish Lesson →
        </button>
      </div>
    )
  }

  const progressPct = (masteredIds.size / total) * 100
  const isRequeued = current ? requeuedIds.has(current.id) : false

  const renderChallengeBody = (challenge: MicroChallenge): ReactElement => {
    if (challenge.mechanic === 'color-code') {
      const c: ColorCodeChallenge = challenge
      if (c.mode === 'read') {
        const opts = c.options && c.options.length > 0 ? c.options : buildFallbackOptions(c.targetOhms)
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ background: '#1D1E22', borderRadius: 12, border: '1px solid rgba(255,255,255,0.08)', overflow: 'hidden' }}>
              <SvgResistorGraphic bands={c.bands} label="Resistor color bands to decode" />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10 }}>
              {opts.map((val) => {
                const picked = selectedOption === val
                const isRight = Math.abs(val - c.targetOhms) < 0.01
                const bg =
                  feedback && isRight
                    ? 'rgba(34, 197, 94, 0.14)'
                    : feedback && picked && !isRight
                      ? 'rgba(239, 68, 68, 0.14)'
                      : 'var(--bg-subtle, #262623)'
                const border =
                  feedback && isRight
                    ? '1px solid rgba(34, 197, 94, 0.5)'
                    : feedback && picked && !isRight
                      ? '1px solid rgba(239, 68, 68, 0.5)'
                      : '1px solid var(--border-subtle, rgba(255,255,255,0.08))'
                return (
                  <button
                    key={val}
                    type="button"
                    disabled={!!feedback}
                    onClick={() => recordOutcome(c, isRight, val)}
                    style={{
                      padding: '12px 14px',
                      borderRadius: 10,
                      border,
                      background: bg,
                      color: 'var(--text-primary, #F2F0EB)',
                      fontWeight: 600,
                      fontSize: 14,
                      cursor: feedback ? 'default' : 'pointer',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {formatOhms(val)}
                  </button>
                )
              })}
            </div>
          </div>
        )
      }

      // Build mode
      const builtOhms = computeBuiltOhms(b1, b2, bMult)
      const digitOptions = BAND_PALETTE.filter((p) => p.digit !== undefined)
      const multOptions = BAND_PALETTE.filter((p) => p.multiplier !== undefined)
      const tolOptions = BAND_PALETTE.filter((p) => p.tolerance !== undefined)
      const isMatch = Math.abs(builtOhms - c.targetOhms) <= Math.max(0.5, c.targetOhms * 0.01)

      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <span
              style={{
                padding: '4px 10px',
                borderRadius: 999,
                background: 'var(--accent-soft, rgba(167,139,250,0.14))',
                color: 'var(--accent, #A78BFA)',
                fontSize: 12,
                fontWeight: 600,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              Target: {formatOhms(c.targetOhms)}
            </span>
            <span
              style={{
                fontSize: 12.5,
                color: 'var(--text-secondary, #9A968E)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              Your build: <strong style={{ color: 'var(--text-primary, #F2F0EB)' }}>{formatOhms(builtOhms)}</strong>
            </span>
          </div>

          <div style={{ background: '#1D1E22', borderRadius: 12, border: '1px solid rgba(255,255,255,0.08)', overflow: 'hidden' }}>
            <SvgResistorGraphic bands={[b1, b2, bMult, bTol]} label="Interactive resistor band builder" />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: 10 }}>
            <BandSelect label="Band 1 (1st digit)" value={b1} options={digitOptions} disabled={!!feedback} onChange={setB1} />
            <BandSelect label="Band 2 (2nd digit)" value={b2} options={digitOptions} disabled={!!feedback} onChange={setB2} />
            <BandSelect label="Band 3 (Multiplier)" value={bMult} options={multOptions} disabled={!!feedback} onChange={setBMult} />
            <BandSelect label="Band 4 (Tolerance)" value={bTol} options={tolOptions} disabled={!!feedback} onChange={setBTol} />
          </div>

          {!feedback && (
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => recordOutcome(c, isMatch)}
                style={{
                  padding: '10px 18px',
                  borderRadius: 10,
                  border: 'none',
                  background: 'var(--accent, #A78BFA)',
                  color: '#FFFFFF',
                  fontWeight: 600,
                  fontSize: 13.5,
                  cursor: 'pointer',
                }}
              >
                Check Bands
              </button>
            </div>
          )}
        </div>
      )
    }

    if (challenge.mechanic === 'spot-fault') {
      const s: SpotFaultChallenge = challenge
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ background: '#1D1E22', borderRadius: 12, border: '1px solid rgba(255,255,255,0.08)', overflow: 'hidden' }}>
            <SpotFaultSchematic
              challenge={s}
              selectedPartId={typeof selectedOption === 'string' ? selectedOption : null}
              answered={!!feedback}
              onPickPart={(partId) => recordOutcome(s, partId === s.faultPartId, partId)}
            />
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {s.parts.map((part) => {
              const picked = selectedOption === part.id
              const isFault = part.id === s.faultPartId
              const bg =
                feedback && isFault
                  ? 'rgba(34, 197, 94, 0.14)'
                  : feedback && picked && !isFault
                    ? 'rgba(239, 68, 68, 0.14)'
                    : 'var(--bg-subtle, #262623)'
              const border =
                feedback && isFault
                  ? '1px solid rgba(34, 197, 94, 0.5)'
                  : feedback && picked && !isFault
                    ? '1px solid rgba(239, 68, 68, 0.5)'
                    : '1px solid var(--border-subtle, rgba(255,255,255,0.08))'
              return (
                <button
                  key={part.id}
                  type="button"
                  disabled={!!feedback}
                  onClick={() => recordOutcome(s, isFault, part.id)}
                  style={{
                    padding: '9px 14px',
                    borderRadius: 999,
                    border,
                    background: bg,
                    color: 'var(--text-primary, #F2F0EB)',
                    fontSize: 13,
                    fontWeight: 500,
                    cursor: feedback ? 'default' : 'pointer',
                  }}
                >
                  {part.label}
                </button>
              )
            })}
          </div>
        </div>
      )
    }

    if (challenge.mechanic === 'commercial-calc') {
      const m: CommercialCalcChallenge = challenge
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {m.formulaLatex && (
            <div
              style={{
                background: '#1D1E22',
                borderRadius: 12,
                border: '1px solid rgba(255,255,255,0.08)',
                padding: '18px 20px',
                color: '#F2F0EB',
                textAlign: 'center',
                fontSize: 16,
              }}
            >
              <MathText text={normalizeLatexDisplay(m.formulaLatex)} as="div" />
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
            {m.options.map((opt) => {
              const picked = selectedOption === opt.id
              const isRight = opt.id === m.correctOptionId
              const bg =
                feedback && isRight
                  ? 'rgba(34, 197, 94, 0.14)'
                  : feedback && picked && !isRight
                    ? 'rgba(239, 68, 68, 0.14)'
                    : 'var(--bg-subtle, #262623)'
              const border =
                feedback && isRight
                  ? '1px solid rgba(34, 197, 94, 0.5)'
                  : feedback && picked && !isRight
                    ? '1px solid rgba(239, 68, 68, 0.5)'
                    : '1px solid var(--border-subtle, rgba(255,255,255,0.08))'
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!!feedback}
                  onClick={() => recordOutcome(m, isRight, opt.id)}
                  style={{
                    padding: '12px 14px',
                    borderRadius: 10,
                    border,
                    background: bg,
                    color: 'var(--text-primary, #F2F0EB)',
                    fontWeight: 600,
                    fontSize: 13.5,
                    cursor: feedback ? 'default' : 'pointer',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>
        </div>
      )
    }

    // symbol-pinout
    const sym: SymbolPinoutChallenge = challenge
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ background: '#1D1E22', borderRadius: 12, border: '1px solid rgba(255,255,255,0.08)', overflow: 'hidden' }}>
          <SchematicSymbolSvg symbol={sym.symbol} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
          {sym.options.map((opt) => {
            const picked = selectedOption === opt.id
            const isRight = opt.id === sym.correctOptionId
            const bg =
              feedback && isRight
                ? 'rgba(34, 197, 94, 0.14)'
                : feedback && picked && !isRight
                  ? 'rgba(239, 68, 68, 0.14)'
                  : 'var(--bg-subtle, #262623)'
            const border =
              feedback && isRight
                ? '1px solid rgba(34, 197, 94, 0.5)'
                : feedback && picked && !isRight
                  ? '1px solid rgba(239, 68, 68, 0.5)'
                  : '1px solid var(--border-subtle, rgba(255,255,255,0.08))'
            return (
              <button
                key={opt.id}
                type="button"
                disabled={!!feedback}
                onClick={() => recordOutcome(sym, isRight, opt.id)}
                style={{
                  padding: '12px 14px',
                  borderRadius: 10,
                  border,
                  background: bg,
                  color: 'var(--text-primary, #F2F0EB)',
                  fontWeight: 600,
                  fontSize: 13.5,
                  cursor: feedback ? 'default' : 'pointer',
                }}
              >
                {opt.label}
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        background: 'var(--bg-surface, #1D1D1B)',
        border: '1px solid var(--border-subtle, rgba(255,255,255,0.06))',
        borderRadius: 18,
        padding: 20,
        boxShadow: 'var(--shadow-card, none)',
      }}
    >
      {/* Top Progress Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <button
          type="button"
          onClick={onExit}
          style={{
            padding: '6px 10px',
            borderRadius: 8,
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            background: 'transparent',
            color: 'var(--text-secondary, #9A968E)',
            fontSize: 12.5,
            fontWeight: 500,
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          ← Exit
        </button>

        <div
          style={{
            flex: 1,
            height: 7,
            borderRadius: 999,
            background: 'var(--bg-subtle, #262623)',
            overflow: 'hidden',
          }}
          aria-label="Challenge progress"
        >
          <div
            style={{
              height: '100%',
              width: `${progressPct}%`,
              background: 'var(--accent, #A78BFA)',
              borderRadius: 999,
              transition: 'width 240ms ease',
            }}
          />
        </div>

        <span
          style={{
            fontSize: 12,
            color: 'var(--text-secondary, #9A968E)',
            fontWeight: 600,
            flexShrink: 0,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {masteredIds.size} / {total}
        </span>
      </div>

      {/* Prompt + subtle Re-queued pill */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span
            style={{
              fontSize: 11,
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              color: 'var(--text-secondary, #9A968E)',
            }}
          >
            {current.mechanic.replace('-', ' ')}
          </span>
          {isRequeued && (
            <span
              style={{
                padding: '2px 8px',
                borderRadius: 999,
                background: 'rgba(245, 158, 11, 0.14)',
                border: '1px solid rgba(245, 158, 11, 0.34)',
                color: '#F59E0B',
                fontSize: 11,
                fontWeight: 600,
              }}
            >
              Re-queued
            </span>
          )}
        </div>
        <h4
          style={{
            margin: 0,
            fontSize: 17,
            fontWeight: 600,
            lineHeight: 1.4,
            color: 'var(--text-primary, #F2F0EB)',
          }}
        >
          <MathText text={current.prompt} />
        </h4>
      </div>

      {/* Interactive Challenge Mechanic */}
      {renderChallengeBody(current)}

      {/* Immediate Physical Feedback */}
      {feedback && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
            flexWrap: 'wrap',
            padding: '14px 16px',
            borderRadius: 12,
            background: feedback.correct ? 'rgba(34, 197, 94, 0.12)' : 'rgba(245, 158, 11, 0.12)',
            border: feedback.correct
              ? '1px solid rgba(34, 197, 94, 0.32)'
              : '1px solid rgba(245, 158, 11, 0.32)',
          }}
        >
          <div style={{ flex: '1 1 260px', display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div
              style={{
                fontSize: 13,
                fontWeight: 700,
                color: feedback.correct ? '#22C55E' : '#F59E0B',
              }}
            >
              {feedback.correct ? 'Correct' : 'Not quite — re-queued for retry'}
            </div>
            <div style={{ fontSize: 13, lineHeight: 1.45, color: 'var(--text-primary, #F2F0EB)' }}>
              <MathText text={feedback.message} />
            </div>
          </div>

          <button
            type="button"
            onClick={handleNext}
            style={{
              padding: '9px 18px',
              borderRadius: 10,
              border: 'none',
              background: feedback.correct ? '#22C55E' : 'var(--accent, #A78BFA)',
              color: '#FFFFFF',
              fontWeight: 600,
              fontSize: 13,
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            {queue.length === 1 && feedback.correct ? 'See Summary →' : 'Continue →'}
          </button>
        </div>
      )}
    </div>
  )
}

function BandSelect({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string
  value: string
  options: BandColorSpec[]
  disabled: boolean
  onChange: (next: string) => void
}): ReactElement {
  const color = BAND_BY_ID[value]?.hex ?? '#94A3B8'
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      <span style={{ fontSize: 11.5, color: 'var(--text-secondary, #9A968E)', fontWeight: 500 }}>
        {label}
      </span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
        <span
          style={{
            width: 12,
            height: 12,
            borderRadius: 3,
            background: color,
            border: '1px solid rgba(255,255,255,0.2)',
            flexShrink: 0,
          }}
        />
        <select
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          style={{
            flex: 1,
            padding: '7px 10px',
            borderRadius: 8,
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.1))',
            background: 'var(--bg-subtle, #262623)',
            color: 'var(--text-primary, #F2F0EB)',
            fontSize: 12.5,
            cursor: disabled ? 'default' : 'pointer',
          }}
        >
          {options.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
              {opt.digit !== undefined && label.includes('digit') ? ` (${opt.digit})` : ''}
              {opt.multiplier !== undefined && label.includes('Multiplier') ? ` (×${opt.multiplier})` : ''}
              {opt.tolerance && label.includes('Tolerance') ? ` (${opt.tolerance})` : ''}
            </option>
          ))}
        </select>
      </div>
    </label>
  )
}
