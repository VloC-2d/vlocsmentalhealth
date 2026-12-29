import { useMemo, useRef, type ReactNode } from 'react'
import { DesktopOnlyCard, useIsMobile } from '../components/ModalPortal'
import { useTabGlide } from '../components/MotionPrimitives'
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
import practiceTimedImg from './assets/practice-timed.jpg'
import practiceTypingImg from './assets/practice-typing.jpg'
import practiceWhiteboardImg from './assets/practice-whiteboard.jpg'
import practiceZetamacImg from './assets/practice-zetamac.jpg'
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

function TypingBadgeIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2" y="6" width="20" height="12" rx="2" />
      <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8" />
    </svg>
  )
}

function ZetamacBadgeIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M13 2 4 14h7l-1 8 10-12h-7l0-8Z" />
    </svg>
  )
}

function TimedBadgeIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2.5 2.5" />
      <path d="M9 2h6" />
    </svg>
  )
}

function WhiteboardBadgeIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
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

  if (normalized) {
    return (
      <div className="practice-card__art practice-art--whiteboard" aria-hidden="true">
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
      </div>
    )
  }

  return (
    <img
      src={practiceWhiteboardImg}
      alt=""
      className="practice-card__media"
      loading="lazy"
      decoding="async"
    />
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
  const isMobile = useIsMobile()
  const drillsFile = useDiskFile<OlympiadDrillsFile>('olympiad-drills', 'json', EMPTY_DRILLS)
  const whiteboardDiskFile = useDiskFile<WhiteboardFile>('whiteboard', 'json', EMPTY_WHITEBOARD)
  const whiteboardData = whiteboardFileProp ?? whiteboardDiskFile.data
  const tabsRef = useRef<HTMLElement>(null)
  const tabGlide = useTabGlide(tabsRef, activeTool)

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
    const visibleTabs = isMobile
      ? TOOL_TABS.filter((tab) => tab.id === 'zetamac' || tab.id === 'timed')
      : TOOL_TABS
    const isDesktopOnlyTool = isMobile && (activeTool === 'typing' || activeTool === 'whiteboard')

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

          <nav
            ref={tabsRef}
            className="practice-subshell__tabs"
            aria-label="Switch practice tool"
          >
            {visibleTabs.map((tab) => {
              const isActive = activeTool === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  data-tab-active={isActive ? 'true' : undefined}
                  className={`practice-subshell__tab${isActive ? ' is-active' : ''}`}
                  onClick={() => onSelectTool(tab.id)}
                >
                  {tab.label}
                </button>
              )
            })}
            <span
              className="dos-tab-indicator dos-tab-indicator--underline"
              aria-hidden="true"
              style={{
                transform: `translate3d(${tabGlide.x}px, 0, 0) scaleX(${tabGlide.width})`,
                opacity: tabGlide.ready && !isDesktopOnlyTool ? 1 : 0,
              }}
            />
          </nav>
        </div>

        <div key={activeTool} className="practice-subshell__content dos-view-enter">
          {isDesktopOnlyTool ? (
            <DesktopOnlyCard
              title={activeTool === 'typing' ? 'Typing Lab' : 'Whiteboard Lab'}
              onBack={() => onSelectTool('hub')}
            />
          ) : (
            children
          )}
        </div>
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

      <div className={`practice-hub__grid dos-stagger-grid${isMobile ? ' is-mobile' : ''}`}>
        {/* 1. Typing Lab (desktop only) */}
        {!isMobile && (
        <button
          type="button"
          className="practice-card"
          onClick={() => onSelectTool('typing')}
        >
          <div className="practice-card__stage">
            <img
              src={practiceTypingImg}
              alt=""
              className="practice-card__media"
              loading="lazy"
              decoding="async"
            />
            <div className="practice-card__scrim" aria-hidden="true" />
            <div className="practice-card__fade" aria-hidden="true" />
            <span className="practice-card__icon-badge" aria-hidden="true">
              <TypingBadgeIcon />
            </span>
            <span className={`practice-card__status-pill${dailyCap.typingClaimed ? ' is-earned' : ''}`}>
              {dailyCap.typingClaimed ? '✓ +5 cr' : '0 / 5 cr'}
            </span>
          </div>

          <div className="practice-card__content">
            <div className="practice-card__head-row">
              <h2 className="practice-card__title">Typing Lab</h2>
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
        )}

        {/* 2. Zetamac */}
        <button
          type="button"
          className="practice-card"
          onClick={() => onSelectTool('zetamac')}
        >
          <div className="practice-card__stage">
            <img
              src={practiceZetamacImg}
              alt=""
              className="practice-card__media"
              loading="lazy"
              decoding="async"
            />
            <div className="practice-card__scrim" aria-hidden="true" />
            <div className="practice-card__fade" aria-hidden="true" />
            <span className="practice-card__icon-badge" aria-hidden="true">
              <ZetamacBadgeIcon />
            </span>
            <span className={`practice-card__status-pill${dailyCap.zetamacClaimed ? ' is-earned' : ''}`}>
              {dailyCap.zetamacClaimed ? '✓ +5 cr' : '0 / 5 cr'}
            </span>
          </div>

          <div className="practice-card__content">
            <div className="practice-card__head-row">
              <h2 className="practice-card__title">Zetamac</h2>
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
            <img
              src={practiceTimedImg}
              alt=""
              className="practice-card__media"
              loading="lazy"
              decoding="async"
            />
            <div className="practice-card__scrim" aria-hidden="true" />
            <div className="practice-card__fade" aria-hidden="true" />
            <span className="practice-card__icon-badge" aria-hidden="true">
              <TimedBadgeIcon />
            </span>
            <span className="practice-card__status-pill">
              IOAI · Academic
            </span>
          </div>

          <div className="practice-card__content">
            <div className="practice-card__head-row">
              <h2 className="practice-card__title">Timed Practice</h2>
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

        {/* 4. Whiteboard Lab (desktop only) */}
        {!isMobile && (
        <button
          type="button"
          className="practice-card"
          onClick={() => onSelectTool('whiteboard')}
        >
          <div className="practice-card__stage">
            <WhiteboardPreviewArtwork activeBoard={activeBoard} />
            <div className="practice-card__scrim" aria-hidden="true" />
            <div className="practice-card__fade" aria-hidden="true" />
            <span className="practice-card__icon-badge" aria-hidden="true">
              <WhiteboardBadgeIcon />
            </span>
            <span className="practice-card__status-pill">
              {boardSummary.strokes} {boardSummary.strokes === 1 ? 'stroke' : 'strokes'}
            </span>
          </div>

          <div className="practice-card__content">
            <div className="practice-card__head-row">
              <h2 className="practice-card__title">Whiteboard Lab</h2>
            </div>
            <p className="practice-card__desc">
              Vector sketches, Cartesian axes, and dihedral plates.
            </p>
            <div className="practice-card__footer">
              <span className="practice-card__metric">
                {boardSummary.count} {boardSummary.count === 1 ? 'board' : 'boards'}
              </span>
              <span className="practice-card__arrow" aria-hidden="true">→</span>
            </div>
          </div>
        </button>
        )}
      </div>

      {isMobile && (
        <p className="practice-hub__desktop-note">
          Desktop only: Typing, Whiteboard, Technical Drawing &amp; Physics
        </p>
      )}
    </section>
  )
}
