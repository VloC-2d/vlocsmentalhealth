import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SmoothCollapse, useTransientFlag } from '../components/MotionPrimitives'
import { toLocalIsoDate } from '../gamification/engine'
import type { UseGamificationReturn } from '../gamification/useGamification'
import {
  computeZetamacStats,
  DEFAULT_ZETAMAC_CONFIG,
  generateZetamacQuestion,
  type ZetamacConfig,
  type ZetamacOp,
  type ZetamacQuestion,
} from '../gamification/zetamacEngine'
import './practice.css'

export interface ZetamacPracticeProps {
  gamification: UseGamificationReturn
  onSprintSaved?: (res: { score: number; creditsAwarded: number; isNewPr: boolean }) => void
}

type SprintPhase = 'idle' | 'running' | 'finished'

interface SprintResult {
  score: number
  mistakes: number
  accuracy: number
  durationSec: number
  creditsAwarded: number
  isNewPr: boolean
  prBefore: number
}

const OP_OPTIONS: ReadonlyArray<{ id: ZetamacOp; symbol: string; name: string }> = [
  { id: 'add', symbol: '+', name: 'Addition' },
  { id: 'sub', symbol: '−', name: 'Subtraction' },
  { id: 'mul', symbol: '×', name: 'Multiplication' },
  { id: 'div', symbol: '÷', name: 'Division' },
]

const DURATION_OPTIONS: ReadonlyArray<{ sec: number; label: string }> = [
  { sec: 60, label: '60s · +5 cr' },
  { sec: 120, label: '120s · +5 cr' },
  { sec: 180, label: '180s · +5 cr' },
]

function formatCountdown(totalMs: number): string {
  const clampedSec = Math.max(0, Math.ceil(totalMs / 1000))
  const mins = Math.floor(clampedSec / 60)
  const secs = clampedSec % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

function clampNonNegInt(raw: string, fallback: number): number {
  const parsed = Number.parseInt(raw, 10)
  if (!Number.isFinite(parsed)) return fallback
  return Math.max(0, Math.min(9999, parsed))
}

function stripTrailingEquals(prompt: string): string {
  return prompt.replace(/\s*=\s*$/, '')
}

export function ZetamacPractice({ gamification, onSprintSaved }: ZetamacPracticeProps) {
  const { state, logMentalMathSession } = gamification

  const [config, setConfig] = useState<ZetamacConfig>(() => ({
    ...DEFAULT_ZETAMAC_CONFIG,
    ops: { ...DEFAULT_ZETAMAC_CONFIG.ops },
    addRange: [...DEFAULT_ZETAMAC_CONFIG.addRange],
    mulLeftRange: [...DEFAULT_ZETAMAC_CONFIG.mulLeftRange],
    mulRightRange: [...DEFAULT_ZETAMAC_CONFIG.mulRightRange],
  }))

  const [configOpen, setConfigOpen] = useState<boolean>(false)
  const [historyOpen, setHistoryOpen] = useState<boolean>(false)
  const [shakeActive, triggerShake] = useTransientFlag(240)
  const [phase, setPhase] = useState<SprintPhase>('idle')
  const [activeDurationSec, setActiveDurationSec] = useState<number>(DEFAULT_ZETAMAC_CONFIG.durationSec)
  const [remainingMs, setRemainingMs] = useState<number>(DEFAULT_ZETAMAC_CONFIG.durationSec * 1000)
  const [score, setScore] = useState<number>(0)
  const [question, setQuestion] = useState<ZetamacQuestion>(() =>
    generateZetamacQuestion(DEFAULT_ZETAMAC_CONFIG),
  )
  const [answerInput, setAnswerInput] = useState<string>('')
  const [pulseActive, setPulseActive] = useState<boolean>(false)
  const [lastResult, setLastResult] = useState<SprintResult | null>(null)
  const [saving, setSaving] = useState<boolean>(false)

  const inputRef = useRef<HTMLInputElement>(null)
  const topbarWrapRef = useRef<HTMLDivElement>(null)
  const endTimeRef = useRef<number>(0)
  const scoreRef = useRef<number>(0)
  const mistakesRef = useRef<number>(0)
  const prBeforeRef = useRef<number>(0)
  const configRef = useRef<ZetamacConfig>(config)
  const countedWrongRef = useRef<boolean>(false)
  const finishedGuardRef = useRef<boolean>(false)
  const pulseTimerRef = useRef<number | null>(null)

  configRef.current = config

  const todayIso = toLocalIsoDate()
  const stats = useMemo(
    () => computeZetamacStats(state.mentalMathSessions),
    [state.mentalMathSessions],
  )

  const dailyCreditsClaimed = useMemo(
    () =>
      stats.dailyCreditsClaimedToday ||
      state.ledger.some(
        (entry) => entry.kind === 'mental_math' && entry.date === todayIso && entry.amount > 0,
      ),
    [stats.dailyCreditsClaimedToday, state.ledger, todayIso],
  )

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (!configOpen) return
    const handlePointerDown = (event: MouseEvent): void => {
      if (
        topbarWrapRef.current &&
        event.target instanceof Node &&
        !topbarWrapRef.current.contains(event.target)
      ) {
        setConfigOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setConfigOpen(false)
      }
    }
    window.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [configOpen])

  const finishSprint = useCallback(async (): Promise<void> => {
    if (finishedGuardRef.current) return
    finishedGuardRef.current = true

    const finalScore = scoreRef.current
    const finalMistakes = mistakesRef.current
    const finalConfig = configRef.current
    const prBefore = prBeforeRef.current
    const totalAttempts = finalScore + finalMistakes
    const accuracy =
      totalAttempts > 0 ? Math.round((finalScore / totalAttempts) * 1000) / 10 : 100

    setRemainingMs(0)
    setSaving(true)
    try {
      const outcome = await logMentalMathSession({
        durationSec: finalConfig.durationSec,
        score: finalScore,
        mistakes: finalMistakes,
        accuracy,
        config: finalConfig,
      })

      const result: SprintResult = {
        score: outcome.session.score,
        mistakes: outcome.session.mistakes,
        accuracy: outcome.session.accuracy,
        durationSec: outcome.session.durationSec,
        creditsAwarded: outcome.creditsAwarded,
        isNewPr: outcome.isNewPr,
        prBefore,
      }
      setLastResult(result)
      setPhase('finished')
      onSprintSaved?.({
        score: outcome.session.score,
        creditsAwarded: outcome.creditsAwarded,
        isNewPr: outcome.isNewPr,
      })
    } catch {
      setLastResult({
        score: finalScore,
        mistakes: finalMistakes,
        accuracy,
        durationSec: finalConfig.durationSec,
        creditsAwarded: 0,
        isNewPr: finalScore > prBefore && finalScore > 0,
        prBefore,
      })
      setPhase('finished')
    } finally {
      setSaving(false)
    }
  }, [logMentalMathSession, onSprintSaved])

  useEffect(() => {
    if (phase !== 'running') return

    const tick = (): void => {
      const msLeft = Math.max(0, endTimeRef.current - Date.now())
      setRemainingMs(msLeft)
      if (msLeft <= 0) {
        void finishSprint()
      }
    }

    tick()
    const intervalId = window.setInterval(tick, 50)
    return () => window.clearInterval(intervalId)
  }, [phase, finishSprint])

  useEffect(() => {
    if (phase === 'running') {
      inputRef.current?.focus()
    }
  }, [phase, question])

  const startSprint = (): void => {
    const activeConfig: ZetamacConfig = {
      ...config,
      ops: { ...config.ops },
      addRange: [...config.addRange],
      mulLeftRange: [...config.mulLeftRange],
      mulRightRange: [...config.mulRightRange],
    }
    configRef.current = activeConfig
    finishedGuardRef.current = false
    countedWrongRef.current = false
    scoreRef.current = 0
    mistakesRef.current = 0
    prBeforeRef.current = stats.prScore

    setConfigOpen(false)
    setScore(0)
    setAnswerInput('')
    setPulseActive(false)
    setLastResult(null)
    setQuestion(generateZetamacQuestion(activeConfig))
    setActiveDurationSec(activeConfig.durationSec)
    setRemainingMs(activeConfig.durationSec * 1000)
    endTimeRef.current = Date.now() + activeConfig.durationSec * 1000
    setPhase('running')
  }

  const abortSprint = (): void => {
    finishedGuardRef.current = true
    setAnswerInput('')
    setPulseActive(false)
    setRemainingMs(config.durationSec * 1000)
    setPhase('idle')
  }

  const toggleOp = (op: ZetamacOp): void => {
    setConfig((prev) => {
      const enabledCount = OP_OPTIONS.filter((item) => prev.ops[item.id]).length
      if (prev.ops[op] && enabledCount <= 1) {
        return prev
      }
      return {
        ...prev,
        ops: {
          ...prev.ops,
          [op]: !prev.ops[op],
        },
      }
    })
  }

  const updateRange = (
    key: 'addRange' | 'mulLeftRange' | 'mulRightRange',
    index: 0 | 1,
    rawValue: string,
  ): void => {
    setConfig((prev) => {
      const nextTuple: [number, number] = [...prev[key]] as [number, number]
      nextTuple[index] = clampNonNegInt(rawValue, prev[key][index])
      return {
        ...prev,
        [key]: nextTuple,
      }
    })
  }

  const handleAnswerChange = (raw: string): void => {
    if (phase !== 'running' || finishedGuardRef.current) return
    const digits = raw.replace(/\D+/g, '')
    setAnswerInput(digits)

    if (digits === '') {
      countedWrongRef.current = false
      return
    }

    const numericVal = Number(digits)
    if (numericVal === question.answer) {
      const nextScore = scoreRef.current + 1
      scoreRef.current = nextScore
      setScore(nextScore)
      setAnswerInput('')
      countedWrongRef.current = false
      setQuestion(generateZetamacQuestion(configRef.current))

      setPulseActive(true)
      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current)
      }
      pulseTimerRef.current = window.setTimeout(() => {
        setPulseActive(false)
        pulseTimerRef.current = null
      }, 190)
      return
    }

    const expectedLen = String(question.answer).length
    if (digits.length >= expectedLen) {
      if (!countedWrongRef.current) {
        mistakesRef.current += 1
        countedWrongRef.current = true
      }
      triggerShake()
    } else {
      countedWrongRef.current = false
    }
  }

  const handleAnswerKeyDown = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    if (event.key !== 'Enter') return
    if (phase !== 'running' || finishedGuardRef.current) return
    event.preventDefault()
    if (answerInput === '') return
    const numericVal = Number(answerInput)
    if (numericVal !== question.answer) {
      if (!countedWrongRef.current) {
        mistakesRef.current += 1
        countedWrongRef.current = true
      }
      triggerShake()
    }
  }

  const remainingSec = Math.ceil(remainingMs / 1000)
  const timerToneClass =
    remainingSec <= 10 ? ' is-crimson' : remainingSec <= 20 ? ' is-amber' : ''

  const progressPct =
    phase === 'idle'
      ? 100
      : phase === 'finished'
        ? 0
        : Math.max(0, Math.min(100, (remainingMs / (activeDurationSec * 1000)) * 100))

  const activeOpsSummary = OP_OPTIONS.filter((op) => config.ops[op.id])
    .map((op) => op.symbol)
    .join(' ')

  const recentSessions = useMemo(
    () => state.mentalMathSessions.slice(0, 20),
    [state.mentalMathSessions],
  )

  const prDeltaLabel = useMemo(() => {
    if (!lastResult) return ''
    const delta = lastResult.score - lastResult.prBefore
    if (lastResult.isNewPr || (delta > 0 && lastResult.score > 0)) {
      return lastResult.prBefore > 0 ? `NEW PR · +${delta} vs PR` : 'NEW PR'
    }
    if (delta === 0) return 'TIED PR'
    return `${delta} vs PR`
  }, [lastResult])

  return (
    <div className="dlab-zetamac">
      <div className={`dlab-zetamac-card${pulseActive ? ' is-pulse' : ''}`}>
        {/* ── Thin Violet Progress Bar Flush Across Top Edge ───────────────────────────── */}
        <div className="dlab-zetamac-progress" aria-hidden="true">
          <div
            className="dlab-zetamac-progress__fill"
            style={{ width: `${progressPct.toFixed(2)}%` }}
          />
        </div>

        {/* ── Quiet Top Bar: Left KPIs · Center Clock · Right Config Popover ───────────── */}
        <div className="dlab-zetamac-topbar-wrap" ref={topbarWrapRef}>
          <div className="dlab-zetamac-topbar">
            <div className="dlab-zetamac-kpis-bar">
              <span>
                PR <span className="dlab-zetamac-kpis-value">{stats.prScore}</span>
              </span>
              <span className="dlab-zetamac-kpis-sep" aria-hidden="true">·</span>
              <span>
                30d Avg <span className="dlab-zetamac-kpis-value">{stats.avg30d}</span>
              </span>
              <span className="dlab-zetamac-kpis-sep" aria-hidden="true">·</span>
              <span className={`dlab-zetamac-kpis-cr${dailyCreditsClaimed ? ' is-earned' : ''}`}>
                {dailyCreditsClaimed ? '5/5 cr' : '0/5 cr'}
              </span>
            </div>

            <div className="dlab-zetamac-topbar__center">
              <span
                className={`dlab-zetamac-timer${phase === 'idle' ? ' is-idle' : timerToneClass}`}
                aria-label="Countdown timer"
              >
                {formatCountdown(remainingMs)}
              </span>
            </div>

            <div className="dlab-zetamac-topbar__right">
              <button
                type="button"
                className={`dlab-zetamac-btn${configOpen ? ' is-active' : ' is-ghost'}`}
                aria-expanded={configOpen}
                aria-controls="dlab-zetamac-config-popover"
                onClick={() => setConfigOpen((prev) => !prev)}
                disabled={phase === 'running'}
              >
                Config
              </button>
            </div>
          </div>

          {configOpen && phase !== 'running' && (
            <div
              id="dlab-zetamac-config-popover"
              className="dlab-zetamac-popover dos-popover-enter"
              role="dialog"
              aria-label="Zetamac sprint configuration"
            >
              <div className="dlab-zetamac-row">
                <span className="dlab-zetamac-label">Operations</span>
                <div className="dlab-zetamac-chips">
                  {OP_OPTIONS.map((op) => {
                    const active = config.ops[op.id]
                    return (
                      <button
                        key={op.id}
                        type="button"
                        aria-pressed={active}
                        aria-label={op.name}
                        className={`dlab-zetamac-btn dlab-zetamac-op-btn${active ? ' is-active' : ' is-ghost'}`}
                        onClick={() => toggleOp(op.id)}
                      >
                        {op.symbol}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="dlab-zetamac-row">
                <span className="dlab-zetamac-label">Duration</span>
                <div className="dlab-zetamac-chips">
                  {DURATION_OPTIONS.map((dur) => {
                    const active = config.durationSec === dur.sec
                    return (
                      <button
                        key={dur.sec}
                        type="button"
                        aria-pressed={active}
                        className={`dlab-zetamac-btn${active ? ' is-active' : ' is-ghost'}`}
                        onClick={() =>
                          setConfig((prev) => ({ ...prev, durationSec: dur.sec }))
                        }
                      >
                        {dur.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="dlab-zetamac-ranges">
                <div className="dlab-zetamac-range-group">
                  <span className="dlab-zetamac-label">Add / Sub</span>
                  <div className="dlab-zetamac-range-inputs">
                    <input
                      type="number"
                      min={0}
                      max={9999}
                      aria-label="Addition minimum"
                      className="dlab-zetamac-num-input"
                      value={config.addRange[0]}
                      onChange={(e) => updateRange('addRange', 0, e.target.value)}
                    />
                    <span className="dlab-zetamac-label">–</span>
                    <input
                      type="number"
                      min={0}
                      max={9999}
                      aria-label="Addition maximum"
                      className="dlab-zetamac-num-input"
                      value={config.addRange[1]}
                      onChange={(e) => updateRange('addRange', 1, e.target.value)}
                    />
                  </div>
                </div>

                <div className="dlab-zetamac-range-group">
                  <span className="dlab-zetamac-label">Mul Left</span>
                  <div className="dlab-zetamac-range-inputs">
                    <input
                      type="number"
                      min={0}
                      max={9999}
                      aria-label="Multiplication left minimum"
                      className="dlab-zetamac-num-input"
                      value={config.mulLeftRange[0]}
                      onChange={(e) => updateRange('mulLeftRange', 0, e.target.value)}
                    />
                    <span className="dlab-zetamac-label">–</span>
                    <input
                      type="number"
                      min={0}
                      max={9999}
                      aria-label="Multiplication left maximum"
                      className="dlab-zetamac-num-input"
                      value={config.mulLeftRange[1]}
                      onChange={(e) => updateRange('mulLeftRange', 1, e.target.value)}
                    />
                  </div>
                </div>

                <div className="dlab-zetamac-range-group">
                  <span className="dlab-zetamac-label">Mul Right</span>
                  <div className="dlab-zetamac-range-inputs">
                    <input
                      type="number"
                      min={0}
                      max={9999}
                      aria-label="Multiplication right minimum"
                      className="dlab-zetamac-num-input"
                      value={config.mulRightRange[0]}
                      onChange={(e) => updateRange('mulRightRange', 0, e.target.value)}
                    />
                    <span className="dlab-zetamac-label">–</span>
                    <input
                      type="number"
                      min={0}
                      max={9999}
                      aria-label="Multiplication right maximum"
                      className="dlab-zetamac-num-input"
                      value={config.mulRightRange[1]}
                      onChange={(e) => updateRange('mulRightRange', 1, e.target.value)}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ── Clean Zen Center Stage ───────────────────────────────────────────────────── */}
        <article className="dlab-zetamac-stage">
          {phase === 'idle' && (
            <div className="dlab-zetamac-zen-idle">
              <div className="dlab-zetamac-prompt is-preview" aria-hidden="true">
                18 × 7
              </div>
              <div className="dlab-zetamac-config-summary">
                {config.durationSec}s · {activeOpsSummary}
              </div>
              <button
                type="button"
                className="dlab-zetamac-btn is-primary-violet dlab-zetamac-start-btn"
                onClick={startSprint}
              >
                Start Sprint
              </button>
            </div>
          )}

          {phase === 'running' && (
            <div className="dlab-zetamac-zen-running">
              <div className="dlab-zetamac-zen-hud">
                <span className="dlab-zetamac-pill is-violet">Score {score}</span>
              </div>

              <div className="dlab-zetamac-prompt" aria-live="polite">
                {stripTrailingEquals(question.prompt)}
              </div>

              <input
                ref={inputRef}
                autoFocus
                type="text"
                inputMode="numeric"
                autoComplete="off"
                aria-label="Mental math answer"
                className={`dlab-zetamac-input${shakeActive ? ' dos-shake' : ''}`}
                value={answerInput}
                onChange={(e) => handleAnswerChange(e.target.value)}
                onKeyDown={handleAnswerKeyDown}
              />

              <button
                type="button"
                className="dlab-zetamac-btn is-ghost dlab-zetamac-stop-btn"
                onClick={abortSprint}
                disabled={saving}
              >
                Stop
              </button>
            </div>
          )}

          {phase === 'finished' && lastResult && (
            <div className="dlab-zetamac-zen-finished">
              <div className="dlab-zetamac-badges">
                <span className="dlab-zetamac-pill is-violet">{prDeltaLabel}</span>
                {lastResult.creditsAwarded > 0 && (
                  <span className="dlab-zetamac-pill is-violet">
                    +{lastResult.creditsAwarded} cr
                  </span>
                )}
              </div>

              <div className="dlab-zetamac-hero-score">
                <span className="dlab-zetamac-label">Final score</span>
                <span className="dlab-zetamac-hero-num">{lastResult.score}</span>
              </div>

              <div className="dlab-zetamac-finish-meta">
                <div className="dlab-zetamac-kv">
                  <span className="dlab-zetamac-label">Accuracy</span>
                  <span className="dlab-zetamac-big-num">{lastResult.accuracy}%</span>
                </div>
                <div className="dlab-zetamac-kv">
                  <span className="dlab-zetamac-label">Duration</span>
                  <span className="dlab-zetamac-big-num">{lastResult.durationSec}s</span>
                </div>
              </div>

              <button
                type="button"
                className="dlab-zetamac-btn is-primary-violet dlab-zetamac-start-btn"
                onClick={startSprint}
              >
                Run Again
              </button>
            </div>
          )}
        </article>
      </div>

      {/* ── Collapsible Recent Sprints Accordion ───────────────────────────────────────── */}
      <div className={`dlab-zetamac-history${historyOpen ? ' is-open' : ''}`}>
        <button
          type="button"
          className="dlab-zetamac-history__summary"
          aria-expanded={historyOpen}
          aria-controls="dlab-zetamac-history-panel"
          onClick={() => setHistoryOpen((prev) => !prev)}
        >
          <span>Recent sprints ({recentSessions.length})</span>
        </button>
        <SmoothCollapse open={historyOpen}>
          <div id="dlab-zetamac-history-panel" className="dlab-zetamac-history__body">
            {recentSessions.length === 0 ? (
              <span className="dlab-zetamac-label">No sprints recorded yet.</span>
            ) : (
              <div className="dlab-zetamac-table-wrap">
                <table className="dlab-zetamac-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Duration</th>
                      <th>Score</th>
                      <th>Accuracy</th>
                      <th>Credits</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentSessions.map((session) => (
                      <tr key={session.id}>
                        <td>{session.date}</td>
                        <td>{session.durationSec}s</td>
                        <td>{session.score}</td>
                        <td>{session.accuracy}%</td>
                        <td className={session.creditsAwarded > 0 ? 'is-violet' : ''}>
                          {session.creditsAwarded > 0 ? `+${session.creditsAwarded} cr` : '0 cr'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </SmoothCollapse>
      </div>
    </div>
  )
}
