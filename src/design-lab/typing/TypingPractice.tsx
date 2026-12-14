import { useEffect, useMemo, useRef, useState } from 'react'
import { computeTypingStats30d } from '../../gamification/mentalAgilityEngine'
import { addDays, toISODate, todayISO, uid } from '../../lib/dates'
import { useDiskFile } from '../../lib/useDiskFile'
import type { TypingKeyStat, TypingProgressFile, TypingSessionRecord } from '../../types'
import {
  KEYBOARD_ROWS,
  KEY_GROUPS,
  LETTERS,
  clampStep,
  computeConsistency,
  fingerForKey,
  generateText,
  keyAccuracy,
  stepLabel,
  unlockedKeys,
} from './typingEngine'

type TypingMode = 'structured' | 'free'

interface SessionResult {
  wpm: number
  cps: number
  accuracy: number
  consistency: number
  durationMs: number
  charsTyped: number
  perKey: Record<string, TypingKeyStat>
}

const EMPTY_PROGRESS: TypingProgressFile = {
  keyStats: {},
  sessions: [],
  bestWpm: 0,
  currentStep: 0,
  totalCharsTyped: 0,
  streak: { lastDate: null, count: 0 },
}

function fingerLabel(f: string | null): string {
  if (!f) return '—'
  return f
    .split('-')
    .map((p) =>
      p === 'L' ? 'LEFT' : p === 'R' ? 'RIGHT' : p === 'MID' ? 'MIDDLE' : p,
    )
    .join(' ')
}

function fmtTime(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000))
  const m = Math.floor(totalSec / 60)
  const s = totalSec % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

/* ── Keyboard visualization ─────────────────────────────────────────────────────────────── */

function KeyboardViz({
  expected,
  keyStats,
  lockedSet,
}: {
  expected: string | null
  keyStats: Record<string, TypingKeyStat>
  lockedSet: Set<string> | null
}) {
  const expectedKey = expected ? (expected === ' ' ? ' ' : expected.toLowerCase()) : null

  return (
    <div className="dlab-kbd" aria-hidden="true">
      {KEYBOARD_ROWS.map((row, ri) => (
        <div key={ri} className="dlab-kbd__row">
          {row.map((ch) => {
            const stat = keyStats[ch]
            const acc = keyAccuracy(stat)
            const isTarget = expectedKey === ch
            const locked = lockedSet ? !lockedSet.has(ch) : false
            const tone =
              acc !== null && stat && stat.typed >= 3
                ? acc < 0.9
                  ? 'is-weak'
                  : acc >= 0.97
                    ? 'is-strong'
                    : 'is-mid'
                : 'is-empty'
            return (
              <span
                key={ch}
                className={`dlab-kbd__key ${tone}${isTarget ? ' is-target' : ''}${
                  locked ? ' is-locked' : ''
                }`}
              >
                {ch.toUpperCase()}
              </span>
            )
          })}
        </div>
      ))}
      <div className="dlab-kbd__row dlab-kbd__row--space">
        <span className={`dlab-kbd__key dlab-kbd__space${expectedKey === ' ' ? ' is-target' : ''}`}>
          SPACE
        </span>
      </div>
    </div>
  )
}

/* ── Session runner ────────────────────────────────────────────────────────────────────── */

function TypingRunner({
  target,
  keyStats,
  lockedSet,
  onComplete,
}: {
  target: string
  keyStats: Record<string, TypingKeyStat>
  lockedSet: Set<string> | null
  onComplete: (result: SessionResult) => void
}) {
  const [pos, setPos] = useState(0)
  const [errorFlash, setErrorFlash] = useState(false)
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [, setTick] = useState(0)

  const perfRef = useRef({
    attempts: 0,
    correct: 0,
    times: [] as number[],
    perKey: {} as Record<string, TypingKeyStat>,
    startWall: 0,
  })
  const doneRef = useRef(false)
  const stageRef = useRef<HTMLDivElement>(null)
  const errorTimer = useRef<number | null>(null)

  useEffect(() => {
    stageRef.current?.focus()
    return () => {
      if (errorTimer.current) window.clearTimeout(errorTimer.current)
    }
  }, [])

  useEffect(() => {
    if (startedAt === null) return
    const id = window.setInterval(() => setTick((t) => t + 1), 250)
    return () => window.clearInterval(id)
  }, [startedAt])

  const finish = (correctChars: number): void => {
    if (doneRef.current) return
    doneRef.current = true
    const perf = perfRef.current
    const times = perf.times
    const last = times.length > 0 ? times[times.length - 1]! : perf.startWall
    const durationMs = perf.startWall > 0 ? last - perf.startWall : 0
    const minutes = durationMs / 60000
    const wpm = minutes > 0 ? correctChars / 5 / minutes : 0
    const cps = durationMs > 0 ? correctChars / (durationMs / 1000) : 0
    const accuracy = perf.attempts > 0 ? perf.correct / perf.attempts : 0
    const consistency = computeConsistency(times)
    onComplete({
      wpm,
      cps,
      accuracy,
      consistency,
      durationMs,
      charsTyped: correctChars,
      perKey: perf.perKey,
    })
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    if (doneRef.current) return
    if (e.metaKey || e.ctrlKey || e.altKey) return
    // Keep typing keys from triggering global shortcuts (e.g. Escape → Home).
    e.stopPropagation()
    if (e.key.length !== 1) return
    e.preventDefault()

    const expected = target[pos]
    if (expected === undefined) return

    const ch = e.key.toLowerCase()
    const now = performance.now()
    const perf = perfRef.current
    if (perf.startWall === 0) perf.startWall = now
    if (startedAt === null) setStartedAt(now)
    perf.attempts += 1

    const keyId = ch === ' ' ? 'space' : ch
    const existing = perf.perKey[keyId] ?? { typed: 0, correct: 0 }
    existing.typed += 1
    perf.perKey[keyId] = existing

    if (ch === expected) {
      perf.correct += 1
      existing.correct += 1
      perf.times.push(now)
      const next = pos + 1
      setPos(next)
      if (next >= target.length) finish(next)
    } else {
      setErrorFlash(true)
      if (errorTimer.current) window.clearTimeout(errorTimer.current)
      errorTimer.current = window.setTimeout(() => setErrorFlash(false), 120)
    }
  }

  const perf = perfRef.current
  const elapsedMs = startedAt !== null ? performance.now() - startedAt : 0
  const liveWpm = elapsedMs > 0 ? pos / 5 / (elapsedMs / 60000) : 0
  const liveAcc = perf.attempts > 0 ? perf.correct / perf.attempts : 1
  const expected = target[pos] ?? null
  const finger = expected ? fingerForKey(expected) : null
  const progressPct = target.length > 0 ? Math.round((pos / target.length) * 100) : 0

  return (
    <>
      <div className="dlab-typing__live">
        <div className="dlab-typing__metric">
          <span className="dlab-typing__metric-val">{Math.round(liveWpm)}</span>
          <span className="dlab-typing__metric-lbl">WPM</span>
        </div>
        <div className="dlab-typing__metric">
          <span className="dlab-typing__metric-val">{Math.round(liveAcc * 100)}%</span>
          <span className="dlab-typing__metric-lbl">ACC</span>
        </div>
        <div className="dlab-typing__metric">
          <span className="dlab-typing__metric-val">{fmtTime(elapsedMs)}</span>
          <span className="dlab-typing__metric-lbl">TIME</span>
        </div>
        <div className="dlab-typing__progress">
          <div className="dlab-typing__progress-track">
            <div className="dlab-typing__progress-fill" style={{ width: `${progressPct}%` }} />
          </div>
          <span className="dlab-mono-label">
            {pos}/{target.length}
          </span>
        </div>
      </div>

      <div
        ref={stageRef}
        className="dlab-typing__stage"
        tabIndex={0}
        onKeyDown={handleKeyDown}
        role="textbox"
        aria-label="Typing practice input"
      >
        {target.split('').map((ch, i) => {
          const state = i < pos ? 'is-done' : i === pos ? 'is-current' : 'is-todo'
          const err = i === pos && errorFlash ? ' is-error' : ''
          const display = ch === ' ' && i === pos ? '\u00A0' : ch
          return (
            <span key={i} className={`dlab-typing__char ${state}${err}`}>
              {display}
            </span>
          )
        })}
      </div>

      <div className="dlab-typing__finger">
        <span className="dlab-mono-label">NEXT</span>
        <span className="dlab-typing__finger-key">{expected === ' ' ? 'SPACE' : (expected?.toUpperCase() ?? '—')}</span>
        <span className="dlab-typing__finger-name">{fingerLabel(finger)}</span>
      </div>

      <KeyboardViz expected={expected} keyStats={keyStats} lockedSet={lockedSet} />
    </>
  )
}

/* ── Results ───────────────────────────────────────────────────────────────────────────── */

function ResultPanel({ result, onAgain }: { result: SessionResult; onAgain: () => void }) {
  const validated = result.accuracy >= 0.96
  const weakKeys = Object.entries(result.perKey)
    .filter(([k]) => k !== 'space')
    .map(([k, v]) => ({ key: k, acc: v.typed > 0 ? v.correct / v.typed : 0, typed: v.typed }))
    .filter((k) => k.typed >= 3)
    .sort((a, b) => a.acc - b.acc)
    .slice(0, 6)

  return (
    <div className="dlab-typing__result">
      <div className="dlab-typing__result-head">
        <p className="dlab-mono-label">SESSION COMPLETE</p>
        <span className={`dlab-typing__acc-pill ${validated ? 'is-valid' : 'is-invalid'}`}>
          {validated ? '>= 96% · VALIDATED' : '< 96% · 0 CR'}
        </span>
      </div>
      <div className="dlab-typing__result-grid">
        <div className="dlab-typing__result-cell is-hero">
          <span className="dlab-typing__result-val">{Math.round(result.wpm)}</span>
          <span className="dlab-typing__result-lbl">WPM</span>
        </div>
        <div className="dlab-typing__result-cell">
          <span className="dlab-typing__result-val">{Math.round(result.accuracy * 100)}%</span>
          <span className="dlab-typing__result-lbl">ACCURACY</span>
        </div>
        <div className="dlab-typing__result-cell">
          <span className="dlab-typing__result-val">{Math.round(result.consistency * 100)}%</span>
          <span className="dlab-typing__result-lbl">CONSISTENCY</span>
        </div>
        <div className="dlab-typing__result-cell">
          <span className="dlab-typing__result-val">{fmtTime(result.durationMs)}</span>
          <span className="dlab-typing__result-lbl">TIME</span>
        </div>
        <div className="dlab-typing__result-cell">
          <span className="dlab-typing__result-val">{Math.round(result.cps)}</span>
          <span className="dlab-typing__result-lbl">CPS</span>
        </div>
        <div className="dlab-typing__result-cell">
          <span className="dlab-typing__result-val">{result.charsTyped}</span>
          <span className="dlab-typing__result-lbl">CHARS</span>
        </div>
      </div>

      {weakKeys.length > 0 && (
        <div className="dlab-typing__weak">
          <span className="dlab-mono-label">WEAKEST KEYS</span>
          <div className="dlab-typing__weak-list">
            {weakKeys.map((k) => (
              <span key={k.key} className="dlab-typing__weak-chip">
                {k.key.toUpperCase()} · {Math.round(k.acc * 100)}%
              </span>
            ))}
          </div>
        </div>
      )}

      <button type="button" className="dlab-white-btn dlab-typing__again" onClick={onAgain}>
        Practice again →
      </button>
    </div>
  )
}

/* ── Charts ───────────────────────────────────────────────────────────────────────────── */

function WpmSparkline({ sessions }: { sessions: TypingProgressFile['sessions'] }) {
  const values = sessions.slice(-24).map((s) => s.wpm)
  if (values.length < 2) {
    return <p className="dlab-muted-line">Complete a session to plot your WPM trend.</p>
  }
  const w = 360
  const h = 76
  const pad = 6
  const max = Math.max(10, ...values)
  const stepX = (w - pad * 2) / (values.length - 1)
  const points = values
    .map((v, i) => {
      const x = pad + i * stepX
      const y = h - pad - (v / max) * (h - pad * 2)
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="dlab-typing__spark" preserveAspectRatio="none">
      <polyline points={points} className="dlab-typing__spark-line" />
    </svg>
  )
}

function KeyAccuracyGrid({ keyStats }: { keyStats: Record<string, TypingKeyStat> }) {
  return (
    <div className="dlab-typing__keygrid">
      {LETTERS.map((ch) => {
        const stat = keyStats[ch]
        const acc = keyAccuracy(stat)
        const tone =
          acc === null
            ? 'is-empty'
            : acc < 0.9
              ? 'is-weak'
              : acc >= 0.97
                ? 'is-strong'
                : 'is-mid'
        return (
          <span key={ch} className={`dlab-typing__keycell ${tone}`}>
            <span className="dlab-typing__keycell-l">{ch.toUpperCase()}</span>
            <span className="dlab-typing__keycell-v">
              {acc === null ? '—' : `${Math.round(acc * 100)}`}
            </span>
          </span>
        )
      })}
    </div>
  )
}

/* ── Main ──────────────────────────────────────────────────────────────────────────────── */

export interface TypingPracticeProps {
  onSessionComplete?: (session: TypingSessionRecord) => void
}

export function TypingPractice({ onSessionComplete }: TypingPracticeProps = {}) {
  const progressFile = useDiskFile<TypingProgressFile>('typing', 'json', EMPTY_PROGRESS)
  const progress = progressFile.data
  const safeStats = progress.keyStats ?? {}
  const safeSessions = progress.sessions ?? []
  const safeStreak = progress.streak ?? { lastDate: null, count: 0 }

  const [mode, setMode] = useState<TypingMode>('structured')
  const [step, setStep] = useState<number>(() => clampStep(progress.currentStep ?? 0))
  const [round, setRound] = useState(0)
  const [summary, setSummary] = useState<SessionResult | null>(null)

  const syncedRef = useRef(false)
  useEffect(() => {
    if (syncedRef.current || progressFile.status !== 'ready') return
    syncedRef.current = true
    setStep(clampStep(progress.currentStep ?? 0))
  }, [progressFile.status, progress.currentStep])

  // Snapshot key stats for the active round without regenerating mid-run.
  const statsRef = useRef(progress.keyStats)
  statsRef.current = safeStats

  const stepIndex = clampStep(step)

  const target = useMemo(() => {
    const totalChars = mode === 'structured' ? 120 + stepIndex * 6 : 170
    return generateText({
      step: stepIndex,
      free: mode === 'free',
      keyStats: statsRef.current,
      totalChars,
    })
    // Regenerate only when configuration or round changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, stepIndex, round])

  const lockedSet = useMemo(
    () => (mode === 'structured' ? new Set(unlockedKeys(stepIndex)) : null),
    [mode, stepIndex],
  )

  const restart = (): void => {
    setSummary(null)
    setRound((r) => r + 1)
  }

  const changeMode = (next: TypingMode): void => {
    if (next === mode) return
    setMode(next)
    setSummary(null)
    setRound((r) => r + 1)
  }

  const changeStep = (delta: number): void => {
    const next = clampStep(stepIndex + delta)
    if (next === stepIndex) return
    setStep(next)
    setSummary(null)
    setRound((r) => r + 1)
  }

  const handleComplete = (result: SessionResult): void => {
    const today = todayISO()
    const session: TypingSessionRecord = {
      id: uid(),
      at: new Date().toISOString(),
      wpm: Math.round(result.wpm),
      cps: Math.round(result.cps * 10) / 10,
      accuracy: result.accuracy,
      consistency: result.consistency,
      durationMs: result.durationMs,
      charsTyped: result.charsTyped,
      step: stepIndex,
    }

    progressFile.update((prev) => {
      const prevKeyStats = prev.keyStats ?? {}
      const prevSessions = prev.sessions ?? []
      const prevStreak = prev.streak ?? { lastDate: null, count: 0 }

      const keyStats = { ...prevKeyStats }
      for (const [k, v] of Object.entries(result.perKey)) {
        const existing = keyStats[k] ?? { typed: 0, correct: 0 }
        keyStats[k] = {
          typed: existing.typed + v.typed,
          correct: existing.correct + v.correct,
        }
      }

      let currentStep = prev.currentStep ?? 0
      if (mode === 'structured' && result.accuracy >= 0.97 && currentStep < KEY_GROUPS.length - 1) {
        currentStep += 1
      }

      const yesterday = toISODate(addDays(new Date(), -1))
      const streak =
        prevStreak.lastDate === today
          ? prevStreak
          : {
              lastDate: today,
              count: prevStreak.lastDate === yesterday ? prevStreak.count + 1 : 1,
            }

      return {
        ...prev,
        keyStats,
        sessions: [...prevSessions, session].slice(-60),
        bestWpm: Math.max(prev.bestWpm ?? 0, session.wpm),
        currentStep,
        totalCharsTyped: (prev.totalCharsTyped ?? 0) + result.charsTyped,
        streak,
      }
    })

    onSessionComplete?.(session)

    if (
      mode === 'structured' &&
      result.accuracy >= 0.97 &&
      stepIndex < KEY_GROUPS.length - 1
    ) {
      setStep(clampStep(stepIndex + 1))
    }

    setSummary(result)
  }

  const sessionCount = safeSessions.length
  const stats30d = useMemo(() => computeTypingStats30d(safeSessions, []), [safeSessions])

  return (
    <article className="dlab-surface-card dlab-typing">
      <div className="dlab-typing__head">
        <div className="dlab-typing__title-col">
          <h2 className="dlab-surface-card__title">Typing Lab</h2>
          <div className="dlab-typing__stat-pills">
            <span className="dlab-typing__stat-pill is-sage">
              BEST {progress.bestWpm ?? 0} WPM
            </span>
            <span className="dlab-typing__stat-pill">
              30D AVG {stats30d.avgWpm30d} WPM
            </span>
            <span className="dlab-typing__stat-pill is-sage">
              &gt;= 96% VALID {stats30d.validSessions30d}
            </span>
          </div>
        </div>
        <div className="dlab-typing__controls">
          <div className="dlab-order-toggle" role="tablist" aria-label="Typing mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'structured'}
              className={`dlab-filter-btn${mode === 'structured' ? ' is-active' : ''}`}
              onClick={() => changeMode('structured')}
            >
              Steps
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'free'}
              className={`dlab-filter-btn${mode === 'free' ? ' is-active' : ''}`}
              onClick={() => changeMode('free')}
            >
              Free
            </button>
          </div>

          {mode === 'structured' && (
            <div className="dlab-typing__step">
              <button
                type="button"
                className="dlab-dark-btn dlab-typing__step-btn"
                onClick={() => changeStep(-1)}
                disabled={stepIndex === 0}
                aria-label="Previous step"
              >
                ‹
              </button>
              <span className="dlab-typing__step-label">
                {stepIndex + 1}/{KEY_GROUPS.length} · {stepLabel(stepIndex)}
              </span>
              <button
                type="button"
                className="dlab-dark-btn dlab-typing__step-btn"
                onClick={() => changeStep(1)}
                disabled={stepIndex === KEY_GROUPS.length - 1}
                aria-label="Next step"
              >
                ›
              </button>
            </div>
          )}

          <button type="button" className="dlab-dark-btn" onClick={restart}>
            Restart
          </button>
        </div>
      </div>

      {summary ? (
        <ResultPanel result={summary} onAgain={restart} />
      ) : (
        <TypingRunner
          key={round}
          target={target}
          keyStats={safeStats}
          lockedSet={lockedSet}
          onComplete={handleComplete}
        />
      )}

      <div className="dlab-typing__bottom">
        <div className="dlab-typing__bottom-head">
          <span className="dlab-mono-label">
            BEST {progress.bestWpm ?? 0} WPM · {sessionCount} SESSIONS ·{' '}
            {progress.totalCharsTyped ?? 0} CHARS · STREAK {safeStreak.count}D
          </span>
        </div>
        <div className="dlab-typing__charts">
          <div className="dlab-typing__chart">
            <span className="dlab-typing__chart-title">WPM TREND</span>
            <WpmSparkline sessions={safeSessions} />
          </div>
          <div className="dlab-typing__chart">
            <span className="dlab-typing__chart-title">PER-KEY ACCURACY</span>
            <KeyAccuracyGrid keyStats={safeStats} />
          </div>
        </div>
      </div>
    </article>
  )
}
