import { useMemo, type ReactNode } from 'react'
import { toLocalIsoDate } from '../gamification/engine'
import { computeMentalAgilityDailyCap } from '../gamification/mentalAgilityEngine'
import type { UseGamificationReturn } from '../gamification/useGamification'
import { computeZetamacStats } from '../gamification/zetamacEngine'
import { getInitialDocument } from '../lib/defaultSeed'
import { useDiskFile } from '../lib/useDiskFile'
import type { OlympiadDrillsFile, TypingProgressFile, WhiteboardFile } from '../types'
import './practice.css'

export type PracticeToolId = 'hub' | 'typing' | 'zetamac' | 'timed' | 'whiteboard'

export interface PracticeHubViewProps {
  activeTool: PracticeToolId
  onSelectTool: (tool: PracticeToolId) => void
  gamification: UseGamificationReturn
  typingProgress: TypingProgressFile
  onOpenMentalStats: () => void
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

function KeyboardIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <line x1="6" y1="9" x2="6.01" y2="9" />
      <line x1="10" y1="9" x2="10.01" y2="9" />
      <line x1="14" y1="9" x2="14.01" y2="9" />
      <line x1="18" y1="9" x2="18.01" y2="9" />
      <line x1="6" y1="13" x2="6.01" y2="13" />
      <line x1="10" y1="13" x2="10.01" y2="13" />
      <line x1="14" y1="13" x2="14.01" y2="13" />
      <line x1="18" y1="13" x2="18.01" y2="13" />
      <line x1="8" y1="16" x2="16" y2="16" />
    </svg>
  )
}

function BoltIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
    </svg>
  )
}

function TimerIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="10" y1="2" x2="14" y2="2" />
      <line x1="12" y1="14" x2="15" y2="11" />
      <circle cx="12" cy="14" r="8" />
    </svg>
  )
}

function PenToolIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 19l7-7 3 3-7 7-3-3z" />
      <path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" />
      <path d="M2 2l7.586 7.586" />
      <circle cx="11" cy="11" r="2" />
    </svg>
  )
}

export function PracticeHubView({
  activeTool,
  onSelectTool,
  gamification,
  typingProgress,
  onOpenMentalStats,
  children,
}: PracticeHubViewProps) {
  const drillsFile = useDiskFile<OlympiadDrillsFile>('olympiad-drills', 'json', EMPTY_DRILLS)
  const whiteboardFile = useDiskFile<WhiteboardFile>('whiteboard', 'json', EMPTY_WHITEBOARD)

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

  const boardSummary = useMemo(() => {
    const boards = whiteboardFile.data.boards
    let strokes = 0
    for (const board of boards) {
      strokes += board.strokes.length
    }
    return {
      count: boards.length,
      strokes,
    }
  }, [whiteboardFile.data.boards])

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
          <div className="practice-card__top">
            <span className="practice-card__icon">
              <KeyboardIcon />
            </span>
            <span className={`practice-card__credit${dailyCap.typingClaimed ? ' is-earned' : ''}`}>
              {dailyCap.typingClaimed ? '✓ +5 cr' : 'Pending · +5 cr'}
            </span>
          </div>

          <div className="practice-card__body">
            <h2 className="practice-card__title">Typing Lab</h2>
            <p className="practice-card__desc">
              Touch-typing drills scored at 96%+ accuracy.
            </p>
          </div>

          <div className="practice-card__footer">
            <span className="practice-card__metric">
              {typingBestWpm > 0 ? `${typingBestWpm} WPM` : 'No runs yet'}{' '}
              {typingBestWpm > 0 && (
                <span className="practice-card__metric-sub">best</span>
              )}
            </span>
            <span className="practice-card__arrow" aria-hidden="true">→</span>
          </div>
        </button>

        {/* 2. Zetamac */}
        <button
          type="button"
          className="practice-card"
          onClick={() => onSelectTool('zetamac')}
        >
          <div className="practice-card__top">
            <span className="practice-card__icon">
              <BoltIcon />
            </span>
            <span className={`practice-card__credit${dailyCap.zetamacClaimed ? ' is-earned' : ''}`}>
              {dailyCap.zetamacClaimed ? '✓ +5 cr' : 'Pending · +5 cr'}
            </span>
          </div>

          <div className="practice-card__body">
            <h2 className="practice-card__title">Zetamac</h2>
            <p className="practice-card__desc">
              Rapid arithmetic sprints with instant auto-advance.
            </p>
          </div>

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
        </button>

        {/* 3. Timed Practice */}
        <button
          type="button"
          className="practice-card"
          onClick={() => onSelectTool('timed')}
        >
          <div className="practice-card__top">
            <span className="practice-card__icon">
              <TimerIcon />
            </span>
            <span className="practice-card__credit">
              IOAI · Academic
            </span>
          </div>

          <div className="practice-card__body">
            <h2 className="practice-card__title">Timed Practice</h2>
            <p className="practice-card__desc">
              Focused study blocks linked to upcoming exams and drills.
            </p>
          </div>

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
        </button>

        {/* 4. Whiteboard Lab */}
        <button
          type="button"
          className="practice-card"
          onClick={() => onSelectTool('whiteboard')}
        >
          <div className="practice-card__top">
            <span className="practice-card__icon">
              <PenToolIcon />
            </span>
            <span className="practice-card__credit">
              Scratchpad
            </span>
          </div>

          <div className="practice-card__body">
            <h2 className="practice-card__title">Whiteboard Lab</h2>
            <p className="practice-card__desc">
              Vector sketches, physics planes, and dihedral plates.
            </p>
          </div>

          <div className="practice-card__footer">
            <span className="practice-card__metric">
              {boardSummary.count} {boardSummary.count === 1 ? 'board' : 'boards'}{' '}
              <span className="practice-card__metric-sub">
                · {boardSummary.strokes} {boardSummary.strokes === 1 ? 'stroke' : 'strokes'}
              </span>
            </span>
            <span className="practice-card__arrow" aria-hidden="true">→</span>
          </div>
        </button>
      </div>
    </section>
  )
}
