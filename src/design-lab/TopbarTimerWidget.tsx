import { useEffect, useMemo, useRef, useState } from 'react'
import type { UseGamificationReturn } from '../gamification/useGamification'
import {
  SESSION_TIMER_PRESETS,
  formatTimerClock,
  useGlobalTimer,
  type SessionTimerMode,
} from '../lib/GlobalTimerContext'

function StopwatchIcon() {
  return (
    <svg
      className="dlab-timer-trigger__svg"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path d="M6.25 1.75h3.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
      <path d="M8 1.75v1.6" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
      <circle cx="8" cy="9" r="5.25" stroke="currentColor" strokeWidth="1.35" />
      <path
        d="M8 6.4V9l1.85 1.15"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export interface TopbarTimerWidgetProps {
  placement?: 'topbar' | 'sidebar' | 'mobile'
  compact?: boolean
  gamification?: UseGamificationReturn
  onStatsRouted?: (message: string, targetTab: 'ioai' | 'academic') => void
}

const SESSION_MODES: ReadonlyArray<{ id: SessionTimerMode; label: string }> = [
  { id: 'free', label: 'Free' },
  { id: 'ioai', label: 'IOAI' },
  { id: 'academic', label: 'Study' },
]

export function TopbarTimerWidget({
  placement = 'topbar',
  compact = false,
  gamification,
  onStatsRouted,
}: TopbarTimerWidgetProps = {}) {
  const { sessionTimer, gymRestTimer } = useGlobalTimer()
  const [open, setOpen] = useState(false)
  const [isLogging, setIsLogging] = useState(false)
  const wrapRef = useRef<HTMLDivElement | null>(null)

  const openExams = useMemo(() => {
    if (!gamification) return []
    return gamification.state.exams
      .filter((e) => !e.settledAt)
      .slice()
      .sort((a, b) => a.examDate.localeCompare(b.examDate))
  }, [gamification])

  useEffect(() => {
    if (sessionTimer.sessionMode !== 'academic') return
    if (openExams.length === 0) return
    const valid = openExams.some((e) => e.id === sessionTimer.targetExamId)
    if (!valid && openExams[0]) {
      sessionTimer.setTargetExamId(openExams[0].id)
    }
  }, [openExams, sessionTimer.sessionMode, sessionTimer.targetExamId, sessionTimer.setTargetExamId])

  const unloggedMins = Math.max(0, sessionTimer.elapsedMinutes - sessionTimer.loggedMinutes)
  const selectedExam = useMemo(
    () => openExams.find((e) => e.id === sessionTimer.targetExamId) ?? openExams[0] ?? null,
    [openExams, sessionTimer.targetExamId],
  )
  const canLog =
    Boolean(gamification) &&
    sessionTimer.sessionMode !== 'free' &&
    unloggedMins >= 1 &&
    (sessionTimer.sessionMode === 'ioai' || Boolean(selectedExam)) &&
    !isLogging

  const handleLogSession = async (): Promise<void> => {
    if (!gamification || !canLog) return
    const mins = unloggedMins
    const targetElapsed = sessionTimer.elapsedMinutes
    setIsLogging(true)
    try {
      if (sessionTimer.sessionMode === 'ioai') {
        const res = await gamification.logIoaiPracticeMinutes({
          title: 'Focus timer session',
          minutes: mins,
          category: 'ioai',
        })
        sessionTimer.markLoggedMinutes(targetElapsed)
        const crNote = res.creditsAwarded > 0 ? ` (+${res.creditsAwarded} cr)` : ''
        onStatsRouted?.(`Logged +${mins}m to IOAI${crNote}`, 'ioai')
      } else if (sessionTimer.sessionMode === 'academic' && selectedExam) {
        await gamification.logExamStudySession({
          examId: selectedExam.id,
          minutes: mins,
          note: 'Focus timer session',
        })
        sessionTimer.markLoggedMinutes(targetElapsed)
        onStatsRouted?.(`Logged +${mins}m to ${selectedExam.title}`, 'academic')
      }
    } finally {
      setIsLogging(false)
    }
  }

  useEffect(() => {
    if (!open) return

    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
      }
    }

    const onMouseDown = (e: MouseEvent): void => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }

    window.addEventListener('keydown', onKeyDown, true)
    document.addEventListener('mousedown', onMouseDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      document.removeEventListener('mousedown', onMouseDown)
    }
  }, [open])

  const rest = gymRestTimer.active
  const sessionHasActivity =
    sessionTimer.running || sessionTimer.completed || sessionTimer.elapsedSeconds > 0

  let triggerText: string | null = null
  let triggerStatusClass = ''

  if (sessionTimer.running) {
    triggerText = sessionTimer.formattedClock
    triggerStatusClass = ' is-running'
  } else if (rest) {
    triggerText = `REST ${formatTimerClock(rest.remainingSec)}`
    triggerStatusClass = rest.running ? ' is-running' : ' is-paused'
  } else if (sessionTimer.completed) {
    triggerText = '00:00'
    triggerStatusClass = ' is-done'
  } else if (sessionTimer.elapsedSeconds > 0) {
    triggerText = sessionTimer.formattedClock
    triggerStatusClass = ' is-paused'
  }

  const showLabel = Boolean(triggerText) && !compact
  const showSidebarLabel = placement === 'sidebar' && !compact && !triggerText

  const statusLabel = sessionTimer.running
    ? 'RUNNING'
    : sessionTimer.completed
      ? 'DONE'
      : sessionTimer.elapsedSeconds > 0
        ? 'PAUSED'
        : 'READY'

  const statusBadgeClass = sessionTimer.running
    ? ' is-running'
    : sessionTimer.completed
      ? ' is-done'
      : sessionTimer.elapsedSeconds > 0
        ? ' is-paused'
        : ''

  const progressPct =
    sessionTimer.targetSeconds !== null && sessionTimer.targetSeconds > 0
      ? Math.min(
          100,
          Math.max(0, (sessionTimer.elapsedSeconds / sessionTimer.targetSeconds) * 100),
        )
      : null

  const primaryLabel = sessionTimer.running
    ? 'Pause'
    : sessionTimer.elapsedSeconds > 0 && !sessionTimer.completed
      ? 'Resume'
      : 'Start'

  const placementClass = ` is-placement-${placement}`

  return (
    <div className={`dlab-timer-wrap${placementClass}`} ref={wrapRef}>
      <button
        type="button"
        className={`dlab-timer-trigger${triggerStatusClass}${open ? ' is-open' : ''}${
          showLabel || showSidebarLabel ? ' has-label' : ''
        }${placementClass}${compact ? ' is-compact' : ''}`}
        onClick={() => setOpen((prev) => !prev)}
        aria-label={triggerText ? `Open timer (${triggerText})` : 'Open timer'}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={triggerText ? `Timer · ${triggerText}` : 'Timer'}
      >
        <StopwatchIcon />
        {showLabel && <span className="dlab-timer-trigger__label">{triggerText}</span>}
        {showSidebarLabel && <span className="dlab-timer-trigger__label">Timer</span>}
        {compact && triggerText && (
          <span className="dlab-timer-trigger__dot" aria-hidden="true" />
        )}
      </button>

      {open && (
        <div
          className={`dlab-timer-popover${placementClass}`}
          role="dialog"
          aria-label="Session and rest timer"
        >
          <div className="dlab-timer-popover__head">
            <div className="dlab-timer-popover__title-wrap">
              <span className="dlab-timer-popover__title">TIMER</span>
              <span className={`dlab-timer-status${statusBadgeClass}`}>{statusLabel}</span>
            </div>
            <button
              type="button"
              className="dlab-timer-close"
              onClick={() => setOpen(false)}
              aria-label="Close timer"
              title="Close (Esc)"
            >
              ×
            </button>
          </div>

          <div className="dlab-timer-readout">
            <div className="dlab-timer-readout__row">
              <span
                className={`dlab-timer-readout__clock${
                  sessionTimer.running
                    ? ' is-running'
                    : sessionTimer.completed
                      ? ' is-done'
                      : ''
                }`}
              >
                {sessionTimer.formattedClock}
              </span>
              <span className="dlab-timer-readout__mode">
                {sessionTimer.targetSeconds !== null
                  ? `${sessionTimer.preset.toUpperCase()} COUNTDOWN`
                  : 'STOPWATCH'}
              </span>
            </div>

            {progressPct !== null && (
              <div className="dlab-timer-progress" aria-hidden="true">
                <div
                  className="dlab-timer-progress__fill"
                  style={{ width: `${progressPct.toFixed(1)}%` }}
                />
              </div>
            )}
          </div>

          <div className="dlab-timer-presets" role="group" aria-label="Timer presets">
            {SESSION_TIMER_PRESETS.map((item) => {
              const active = sessionTimer.preset === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  className={`dlab-timer-preset-btn${active ? ' is-active' : ''}`}
                  onClick={() => sessionTimer.selectPreset(item.id)}
                >
                  {item.label}
                </button>
              )
            })}
          </div>

          <div className="dlab-timer-controls">
            <button
              type="button"
              className={`dlab-timer-btn${
                sessionTimer.running ? ' is-running' : ' is-primary'
              }`}
              onClick={sessionTimer.toggle}
            >
              {primaryLabel}
            </button>
            <button
              type="button"
              className="dlab-timer-btn"
              onClick={() => sessionTimer.addSeconds(60)}
              title="Add 1 minute"
            >
              +1m
            </button>
            <button
              type="button"
              className="dlab-timer-btn"
              onClick={sessionTimer.reset}
              disabled={!sessionHasActivity}
            >
              Reset
            </button>
          </div>

          <div className="dlab-timer-route">
            <div
              className="dlab-timer-mode-seg"
              role="group"
              aria-label="Session type"
            >
              {SESSION_MODES.map((m) => {
                const active = sessionTimer.sessionMode === m.id
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={active}
                    className={`dlab-timer-mode-btn${active ? ' is-active' : ''}`}
                    onClick={() => sessionTimer.setSessionMode(m.id)}
                  >
                    {m.label}
                  </button>
                )
              })}
            </div>

            {sessionTimer.sessionMode === 'free' && (
              <p className="dlab-timer-route__hint">
                Focus only · not logged to Stats
              </p>
            )}

            {sessionTimer.sessionMode === 'ioai' && (
              <p className="dlab-timer-route__hint">
                Logs minutes to Stats → IOAI
              </p>
            )}

            {sessionTimer.sessionMode === 'academic' &&
              (openExams.length > 0 ? (
                <select
                  className="dlab-timer-route__select"
                  aria-label="Target exam"
                  value={selectedExam?.id ?? ''}
                  onChange={(e) => sessionTimer.setTargetExamId(e.target.value)}
                >
                  {openExams.map((exam) => (
                    <option key={exam.id} value={exam.id}>
                      {exam.title} · {exam.examDate}
                    </option>
                  ))}
                </select>
              ) : (
                <p className="dlab-timer-route__hint">
                  No open exams · add one in Stats → Academic
                </p>
              ))}

            {sessionTimer.sessionMode !== 'free' && unloggedMins >= 1 && (
              <button
                type="button"
                className={`dlab-timer-btn is-primary dlab-timer-route__log${
                  sessionTimer.completed ? ' is-highlight' : ''
                }`}
                onClick={() => void handleLogSession()}
                disabled={!canLog}
              >
                {isLogging ? 'Logging…' : `Log +${unloggedMins}m`}
              </button>
            )}
          </div>

          {rest && (
            <div className="dlab-timer-rest" role="status" aria-live="polite">
              <div className="dlab-timer-rest__head">
                <div className="dlab-timer-rest__meta">
                  <span className="dlab-timer-rest__tag">REST</span>
                  <span className="dlab-timer-rest__ex">{rest.exerciseName}</span>
                </div>
                <span className="dlab-timer-rest__clock">
                  {formatTimerClock(rest.remainingSec)}
                </span>
              </div>

              <div className="dlab-timer-rest__actions">
                <button
                  type="button"
                  className="dlab-timer-btn is-sm"
                  onClick={() => gymRestTimer.adjustRest(-15)}
                >
                  -15s
                </button>
                <button
                  type="button"
                  className="dlab-timer-btn is-sm"
                  onClick={() => gymRestTimer.adjustRest(15)}
                >
                  +15s
                </button>
                <button
                  type="button"
                  className="dlab-timer-btn is-sm"
                  onClick={gymRestTimer.toggleRest}
                >
                  {rest.running ? 'Pause' : 'Resume'}
                </button>
                <button
                  type="button"
                  className="dlab-timer-btn is-sm is-danger"
                  onClick={gymRestTimer.clearRest}
                  aria-label="Clear rest timer"
                >
                  × Clear
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
