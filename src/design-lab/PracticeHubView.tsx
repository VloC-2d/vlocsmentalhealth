import { useMemo, type ReactNode } from 'react'
import { toLocalIsoDate } from '../gamification/engine'
import { computeMentalAgilityDailyCap } from '../gamification/mentalAgilityEngine'
import type { UseGamificationReturn } from '../gamification/useGamification'
import { computeZetamacStats } from '../gamification/zetamacEngine'
import { getInitialDocument } from '../lib/defaultSeed'
import { useDiskFile } from '../lib/useDiskFile'
import type {
  OlympiadDrillsFile,
  TypingProgressFile,
  WhiteboardBoard,
  WhiteboardFile,
  WhiteboardStroke,
} from '../types'
import './practice.css'

export type PracticeToolId = 'hub' | 'typing' | 'zetamac' | 'timed' | 'whiteboard'

export interface PracticeHubViewProps {
  activeTool: PracticeToolId
  onSelectTool: (tool: PracticeToolId) => void
  gamification: UseGamificationReturn
  typingProgress: TypingProgressFile
  onOpenMentalStats: () => void
  whiteboardFile?: WhiteboardFile
  children: ReactNode
}

const TOOL_TABS: ReadonlyArray<{ id: Exclude<PracticeToolId, 'hub'>; label: string }> = [
  { id: 'typing', label: 'Typing Lab' },
  { id: 'zetamac', label: 'Zetamac' },
  { id: 'timed', label: 'Timed Practice' },
  { id: 'whiteboard', label: 'Whiteboard Lab' },
]

const EMPTY_DRILLS: OlympiadDrillsFile = getInitialDocument<OlympiadDrillsFile>('olympiad-drills')
const EMPTY_WHITEBOARD: WhiteboardFile = getInitialDocument<WhiteboardFile>('whiteboard')

function TypingPreviewArtwork() {
  return (
    <div className="practice-card__art practice-art--typing" aria-hidden="true">
      <svg
        className="practice-art__keyboard"
        viewBox="0 0 320 120"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <g stroke="currentColor" strokeWidth="1" opacity="0.28">
          {/* Row 1 */}
          {Array.from({ length: 11 }).map((_, i) => (
            <rect key={`r1-${i}`} x={14 + i * 27} y="16" width="21" height="20" rx="4" />
          ))}
          {/* Row 2 */}
          {Array.from({ length: 10 }).map((_, i) => (
            <rect key={`r2-${i}`} x={26 + i * 27} y="42" width="21" height="20" rx="4" />
          ))}
          {/* Row 3 */}
          {Array.from({ length: 9 }).map((_, i) => (
            <rect key={`r3-${i}`} x={39 + i * 27} y="68" width="21" height="20" rx="4" />
          ))}
          {/* Spacebar row */}
          <rect x="30" y="94" width="38" height="16" rx="4" />
          <rect x="76" y="94" width="168" height="16" rx="4" />
          <rect x="252" y="94" width="38" height="16" rx="4" />
        </g>
      </svg>

      <div className="practice-art__typing-line">
        <span className="practice-art__typing-typed">the quick </span>
        <span className="practice-art__caret" />
        <span className="practice-art__typing-rest">signal…</span>
      </div>
    </div>
  )
}

function ZetamacPreviewArtwork() {
  return (
    <div className="practice-card__art practice-art--zetamac" aria-hidden="true">
      <div className="practice-art__timer-bar">
        <div className="practice-art__timer-fill" />
      </div>

      <span className="practice-art__math-glyph is-a">+</span>
      <span className="practice-art__math-glyph is-b">−</span>
      <span className="practice-art__math-glyph is-c">×</span>
      <span className="practice-art__math-glyph is-d">÷</span>

      <div className="practice-art__zetamac-center">
        <span className="practice-art__equation">18 × 7</span>
        <span className="practice-art__answer-box">
          <span className="practice-art__answer-ghost">126</span>
          <span className="practice-art__answer-caret" />
        </span>
      </div>
    </div>
  )
}

function TimedPreviewArtwork() {
  const cx = 80
  const cy = 80
  const radius = 58
  const circumference = 2 * Math.PI * radius
  const progress = 0.68
  const dashOffset = circumference * (1 - progress)

  const ticks = Array.from({ length: 24 }, (_, idx) => {
    const angle = (idx / 24) * Math.PI * 2 - Math.PI / 2
    const isMajor = idx % 6 === 0
    const inner = isMajor ? radius - 11 : radius - 7
    const outer = radius - 2
    return {
      idx,
      isMajor,
      x1: cx + Math.cos(angle) * inner,
      y1: cy + Math.sin(angle) * inner,
      x2: cx + Math.cos(angle) * outer,
      y2: cy + Math.sin(angle) * outer,
    }
  })

  return (
    <div className="practice-card__art practice-art--timed" aria-hidden="true">
      <svg
        className="practice-art__dial"
        viewBox="0 0 160 160"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          stroke="currentColor"
          strokeWidth="2.5"
          opacity="0.14"
        />
        {ticks.map((tick) => (
          <line
            key={tick.idx}
            x1={tick.x1}
            y1={tick.y1}
            x2={tick.x2}
            y2={tick.y2}
            stroke="currentColor"
            strokeWidth={tick.isMajor ? 1.8 : 1}
            strokeLinecap="round"
            opacity={tick.isMajor ? 0.42 : 0.18}
          />
        ))}
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          className="practice-art__dial-arc"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform={`rotate(-90 ${cx} ${cy})`}
        />
        <text
          x={cx}
          y={cy + 5}
          textAnchor="middle"
          className="practice-art__dial-text"
        >
          25:00
        </text>
      </svg>
    </div>
  )
}

interface NormalizedStrokeView {
  viewBoxW: number
  viewBoxH: number
  strokes: WhiteboardStroke[]
  scale: number
  offsetX: number
  offsetY: number
}

function buildNormalizedBoardView(strokes: WhiteboardStroke[]): NormalizedStrokeView | null {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (const stroke of strokes) {
    const pts = stroke.points
    if (pts.length === 0) continue

    if (stroke.tool === 'circle' && pts.length >= 2) {
      const start = pts[0]!
      const end = pts[pts.length - 1]!
      const r = Math.hypot(end.x - start.x, end.y - start.y)
      minX = Math.min(minX, start.x - r)
      maxX = Math.max(maxX, start.x + r)
      minY = Math.min(minY, start.y - r)
      maxY = Math.max(maxY, start.y + r)
      continue
    }

    for (const pt of pts) {
      if (pt.x < minX) minX = pt.x
      if (pt.x > maxX) maxX = pt.x
      if (pt.y < minY) minY = pt.y
      if (pt.y > maxY) maxY = pt.y
    }
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null

  const viewBoxW = 320
  const viewBoxH = 160
  const padX = 32
  const padY = 22
  const rawW = Math.max(1, maxX - minX)
  const rawH = Math.max(1, maxY - minY)
  const scale = Math.min((viewBoxW - padX * 2) / rawW, (viewBoxH - padY * 2) / rawH)
  const drawnW = rawW * scale
  const drawnH = rawH * scale
  const offsetX = (viewBoxW - drawnW) / 2 - minX * scale
  const offsetY = (viewBoxH - drawnH) / 2 - minY * scale

  return { viewBoxW, viewBoxH, strokes, scale, offsetX, offsetY }
}

function WhiteboardStrokeSvg({ stroke, scale, offsetX, offsetY }: {
  stroke: WhiteboardStroke
  scale: number
  offsetX: number
  offsetY: number
}) {
  const pts = stroke.points
  const start = pts[0]
  const end = pts[pts.length - 1]
  if (!start || !end) return null

  const tx = (x: number) => x * scale + offsetX
  const ty = (y: number) => y * scale + offsetY
  const strokeWidth = Math.max(1.2, Math.min(3.2, stroke.width * Math.max(0.45, Math.min(1, scale * 1.4))))

  if (stroke.tool === 'pen') {
    if (pts.length === 1) {
      return <circle cx={tx(start.x)} cy={ty(start.y)} r={strokeWidth * 0.6} fill={stroke.color} />
    }
    const d = pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${tx(p.x).toFixed(1)},${ty(p.y).toFixed(1)}`)
      .join(' ')
    return (
      <path
        d={d}
        fill="none"
        stroke={stroke.color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    )
  }

  if (stroke.tool === 'line') {
    return (
      <line
        x1={tx(start.x)}
        y1={ty(start.y)}
        x2={tx(end.x)}
        y2={ty(end.y)}
        stroke={stroke.color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    )
  }

  if (stroke.tool === 'vector') {
    const x1 = tx(start.x)
    const y1 = ty(start.y)
    const x2 = tx(end.x)
    const y2 = ty(end.y)
    const angle = Math.atan2(y2 - y1, x2 - x1)
    const headLen = Math.min(11, Math.max(6, Math.hypot(x2 - x1, y2 - y1) * 0.35))
    const wing = Math.PI / 7
    const p1x = x2 - headLen * Math.cos(angle - wing)
    const p1y = y2 - headLen * Math.sin(angle - wing)
    const p2x = x2 - headLen * Math.cos(angle + wing)
    const p2y = y2 - headLen * Math.sin(angle + wing)
    return (
      <g>
        <line
          x1={x1}
          y1={y1}
          x2={x2 - Math.cos(angle) * (headLen * 0.7)}
          y2={y2 - Math.sin(angle) * (headLen * 0.7)}
          stroke={stroke.color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />
        <polygon
          points={`${x2.toFixed(1)},${y2.toFixed(1)} ${p1x.toFixed(1)},${p1y.toFixed(1)} ${p2x.toFixed(1)},${p2y.toFixed(1)}`}
          fill={stroke.color}
        />
      </g>
    )
  }

  if (stroke.tool === 'circle') {
    const r = Math.hypot(end.x - start.x, end.y - start.y) * scale
    return (
      <circle
        cx={tx(start.x)}
        cy={ty(start.y)}
        r={Math.max(1, r)}
        fill="none"
        stroke={stroke.color}
        strokeWidth={strokeWidth}
      />
    )
  }

  if (stroke.tool === 'rect') {
    const x = Math.min(tx(start.x), tx(end.x))
    const y = Math.min(ty(start.y), ty(end.y))
    const w = Math.abs(tx(end.x) - tx(start.x))
    const h = Math.abs(ty(end.y) - ty(start.y))
    return (
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        fill="none"
        stroke={stroke.color}
        strokeWidth={strokeWidth}
      />
    )
  }

  return null
}

function WhiteboardPreviewArtwork({ activeBoard }: { activeBoard: WhiteboardBoard | undefined }) {
  const normalized = useMemo(() => {
    if (!activeBoard || activeBoard.strokes.length === 0) return null
    return buildNormalizedBoardView(activeBoard.strokes)
  }, [activeBoard])

  return (
    <div className="practice-card__art practice-art--whiteboard" aria-hidden="true">
      {normalized ? (
        <svg
          className="practice-art__wb-svg"
          viewBox={`0 0 ${normalized.viewBoxW} ${normalized.viewBoxH}`}
          preserveAspectRatio="xMidYMid meet"
        >
          {normalized.strokes.map((stroke) => (
            <WhiteboardStrokeSvg
              key={stroke.id}
              stroke={stroke}
              scale={normalized.scale}
              offsetX={normalized.offsetX}
              offsetY={normalized.offsetY}
            />
          ))}
        </svg>
      ) : (
        <svg
          className="practice-art__wb-svg"
          viewBox="0 0 320 160"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Minimalist geometric sample sketch */}
          <line x1="72" y1="126" x2="256" y2="126" stroke="currentColor" strokeWidth="1.2" opacity="0.28" />
          <line x1="94" y1="140" x2="94" y2="28" stroke="currentColor" strokeWidth="1.2" opacity="0.28" />
          <line
            x1="94"
            y1="126"
            x2="210"
            y2="54"
            className="practice-art__wb-accent"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <polygon points="216,50 203,51 209,61" className="practice-art__wb-accent-fill" />
          <line
            x1="212"
            y1="52"
            x2="212"
            y2="126"
            stroke="currentColor"
            strokeWidth="1"
            strokeDasharray="3 4"
            opacity="0.26"
          />
          <line
            x1="94"
            y1="52"
            x2="212"
            y2="52"
            stroke="currentColor"
            strokeWidth="1"
            strokeDasharray="3 4"
            opacity="0.26"
          />
          <circle
            cx="154"
            cy="88"
            r="28"
            stroke="currentColor"
            strokeWidth="1.1"
            opacity="0.16"
          />
          <circle cx="94" cy="126" r="2.8" className="practice-art__wb-accent-fill" />
        </svg>
      )}
    </div>
  )
}

export function PracticeHubView({
  activeTool,
  onSelectTool,
  gamification,
  typingProgress,
  onOpenMentalStats,
  whiteboardFile: whiteboardFileProp,
  children,
}: PracticeHubViewProps) {
  const drillsFile = useDiskFile<OlympiadDrillsFile>('olympiad-drills', 'json', EMPTY_DRILLS)
  const whiteboardDiskFile = useDiskFile<WhiteboardFile>('whiteboard', 'json', EMPTY_WHITEBOARD)
  const whiteboardData = whiteboardFileProp ?? whiteboardDiskFile.data

  const todayIso = toLocalIsoDate()

  const dailyCap = useMemo(
    () => computeMentalAgilityDailyCap(gamification.state.ledger, todayIso),
    [gamification.state.ledger, todayIso],
  )

  const zetamacStats = useMemo(
    () => computeZetamacStats(gamification.state.mentalMathSessions),
    [gamification.state.mentalMathSessions],
  )

  const drillSummary = useMemo(() => {
    const drills = drillsFile.data.drills
    let solved = 0
    let totalMins = 0
    for (const drill of drills) {
      if (drill.status === 'solved') solved += 1
      totalMins += drill.minutesSpent
    }
    return {
      total: drills.length,
      solved,
      totalMins,
    }
  }, [drillsFile.data.drills])

  const activeBoard = useMemo(() => {
    const boards = whiteboardData.boards
    if (boards.length === 0) return undefined
    return boards.find((b) => b.id === whiteboardData.activeBoardId) ?? boards[0]
  }, [whiteboardData])

  const boardSummary = useMemo(() => {
    const boards = whiteboardData.boards
    let strokes = 0
    for (const board of boards) {
      strokes += board.strokes.length
    }
    return {
      count: boards.length,
      strokes,
    }
  }, [whiteboardData.boards])

  if (activeTool !== 'hub') {
    return (
      <section className="practice-subshell">
        <div className="practice-subshell__bar">
          <button
            type="button"
            className="practice-subshell__back"
            onClick={() => onSelectTool('hub')}
          >
            <span aria-hidden="true">←</span>
            <span>Practice</span>
          </button>

          <nav className="practice-subshell__tabs" aria-label="Switch practice tool">
            {TOOL_TABS.map((tab) => {
              const isActive = activeTool === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  className={`practice-subshell__tab${isActive ? ' is-active' : ''}`}
                  onClick={() => onSelectTool(tab.id)}
                >
                  {tab.label}
                </button>
              )
            })}
          </nav>
        </div>

        <div className="practice-subshell__content">{children}</div>
      </section>
    )
  }

  const typingBestWpm = Math.round(typingProgress.bestWpm || 0)
  const capComplete = dailyCap.totalCr >= dailyCap.cap

  return (
    <section className="practice-hub">
      <header className="practice-hub__header">
        <div className="practice-hub__title-group">
          <h1 className="practice-hub__title">Practice</h1>
          <p className="practice-hub__subtitle">Choose your training session</p>
        </div>

        <div className="practice-hub__meta">
          <span
            className={`practice-hub__daily-pill${capComplete ? ' is-complete' : ''}`}
            aria-live="polite"
          >
            <span className="practice-hub__daily-dot" aria-hidden="true" />
            <span>
              Mental Agility · {dailyCap.totalCr} / {dailyCap.cap} cr today
            </span>
          </span>

          <button
            type="button"
            className="practice-hub__stats-link"
            onClick={onOpenMentalStats}
          >
            <span>View Mental Stats</span>
            <span aria-hidden="true">→</span>
          </button>
        </div>
      </header>

      <div className="practice-hub__grid dos-stagger-grid">
        {/* 1. Typing Lab */}
        <button
          type="button"
          className="practice-card"
          onClick={() => onSelectTool('typing')}
        >
          <div className="practice-card__stage">
            <TypingPreviewArtwork />
            <div className="practice-card__fade" aria-hidden="true" />
          </div>

          <div className="practice-card__content">
            <div className="practice-card__head-row">
              <h2 className="practice-card__title">Typing Lab</h2>
              <span className={`practice-card__credit${dailyCap.typingClaimed ? ' is-earned' : ''}`}>
                {dailyCap.typingClaimed ? '✓ +5 cr' : 'Pending · +5 cr'}
              </span>
            </div>
            <p className="practice-card__desc">
              Touch-typing drills scored at 96%+ accuracy.
            </p>
            <div className="practice-card__footer">
              <span className="practice-card__metric">
                {typingBestWpm > 0 ? `${typingBestWpm} WPM` : 'No runs yet'}{' '}
                {typingBestWpm > 0 && (
                  <span className="practice-card__metric-sub">best</span>
                )}
              </span>
              <span className="practice-card__arrow" aria-hidden="true">→</span>
            </div>
          </div>
        </button>

        {/* 2. Zetamac */}
        <button
          type="button"
          className="practice-card"
          onClick={() => onSelectTool('zetamac')}
        >
          <div className="practice-card__stage">
            <ZetamacPreviewArtwork />
            <div className="practice-card__fade" aria-hidden="true" />
          </div>

          <div className="practice-card__content">
            <div className="practice-card__head-row">
              <h2 className="practice-card__title">Zetamac</h2>
              <span className={`practice-card__credit${dailyCap.zetamacClaimed ? ' is-earned' : ''}`}>
                {dailyCap.zetamacClaimed ? '✓ +5 cr' : 'Pending · +5 cr'}
              </span>
            </div>
            <p className="practice-card__desc">
              Rapid arithmetic sprints with instant auto-advance.
            </p>
            <div className="practice-card__footer">
              <span className="practice-card__metric">
                {zetamacStats.prScore > 0 ? `PR ${zetamacStats.prScore}` : 'No sprints yet'}{' '}
                {zetamacStats.avg30d > 0 && (
                  <span className="practice-card__metric-sub">
                    · {zetamacStats.avg30d} avg
                  </span>
                )}
              </span>
              <span className="practice-card__arrow" aria-hidden="true">→</span>
            </div>
          </div>
        </button>

        {/* 3. Timed Practice */}
        <button
          type="button"
          className="practice-card"
          onClick={() => onSelectTool('timed')}
        >
          <div className="practice-card__stage">
            <TimedPreviewArtwork />
            <div className="practice-card__fade" aria-hidden="true" />
          </div>

          <div className="practice-card__content">
            <div className="practice-card__head-row">
              <h2 className="practice-card__title">Timed Practice</h2>
              <span className="practice-card__credit">
                IOAI · Academic
              </span>
            </div>
            <p className="practice-card__desc">
              Focused study blocks linked to upcoming exams and drills.
            </p>
            <div className="practice-card__footer">
              <span className="practice-card__metric">
                {drillSummary.total > 0
                  ? `${drillSummary.solved} / ${drillSummary.total} solved`
                  : '0 sessions'}{' '}
                {drillSummary.totalMins > 0 && (
                  <span className="practice-card__metric-sub">
                    · {drillSummary.totalMins}m logged
                  </span>
                )}
              </span>
              <span className="practice-card__arrow" aria-hidden="true">→</span>
            </div>
          </div>
        </button>

        {/* 4. Whiteboard Lab */}
        <button
          type="button"
          className="practice-card"
          onClick={() => onSelectTool('whiteboard')}
        >
          <div className="practice-card__stage">
            <WhiteboardPreviewArtwork activeBoard={activeBoard} />
            <div className="practice-card__fade" aria-hidden="true" />
          </div>

          <div className="practice-card__content">
            <div className="practice-card__head-row">
              <h2 className="practice-card__title">Whiteboard Lab</h2>
              <span className="practice-card__credit">
                Scratchpad
              </span>
            </div>
            <p className="practice-card__desc">
              Vector sketches, Cartesian axes, and dihedral plates.
            </p>
            <div className="practice-card__footer">
              <span className="practice-card__metric">
                {boardSummary.count} {boardSummary.count === 1 ? 'board' : 'boards'}{' '}
                <span className="practice-card__metric-sub">
                  · {boardSummary.strokes} {boardSummary.strokes === 1 ? 'stroke' : 'strokes'}
                </span>
              </span>
              <span className="practice-card__arrow" aria-hidden="true">→</span>
            </div>
          </div>
        </button>
      </div>
    </section>
  )
}
