import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
}

const OP_OPTIONS: ReadonlyArray<{ id: ZetamacOp; label: string }> = [
  { id: 'add', label: '+ Add' },
  { id: 'sub', label: '− Sub' },
  { id: 'mul', label: '× Mul' },
  { id: 'div', label: '÷ Div' },
]

const DURATION_OPTIONS: ReadonlyArray<{ sec: number; label: string }> = [
  { sec: 60, label: '60s' },
  { sec: 120, label: '120s · +5 cr' },
  { sec: 180, label: '180s · +5 cr' },
]

function formatCountdown(totalSec: number): string {
  const clamped = Math.max(0, Math.ceil(totalSec))
  const mins = Math.floor(clamped / 60)
  const secs = clamped % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

function clampNonNegInt(raw: string, fallback: number): number {
  const parsed = Number.parseInt(raw, 10)
  if (!Number.isFinite(parsed)) return fallback
  return Math.max(0, Math.min(9999, parsed))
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

  const [phase, setPhase] = useState<SprintPhase>('idle')
  const [remainingSec, setRemainingSec] = useState<number>(DEFAULT_ZETAMAC_CONFIG.durationSec)
  const [score, setScore] = useState<number>(0)
  const [mistakes, setMistakes] = useState<number>(0)
  const [question, setQuestion] = useState<ZetamacQuestion>(() =>
    generateZetamacQuestion(DEFAULT_ZETAMAC_CONFIG),
  )
  const [answerInput, setAnswerInput] = useState<string>('')
  const [correctFlash, setCorrectFlash] = useState<boolean>(false)
  const [lastResult, setLastResult] = useState<SprintResult | null>(null)
  const [saving, setSaving] = useState<boolean>(false)

  const inputRef = useRef<HTMLInputElement>(null)
  const endTimeRef = useRef<number>(0)
  const scoreRef = useRef<number>(0)
  const mistakesRef = useRef<number>(0)
  const configRef = useRef<ZetamacConfig>(config)
  const countedWrongRef = useRef<boolean>(false)
  const finishedGuardRef = useRef<boolean>(false)
  const flashTimerRef = useRef<number | null>(null)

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
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current)
      }
    }
  }, [])

  const finishSprint = useCallback(async (): Promise<void> => {
    if (finishedGuardRef.current) return
    finishedGuardRef.current = true

    const finalScore = scoreRef.current
    const finalMistakes = mistakesRef.current
    const finalConfig = configRef.current
    const totalAttempts = finalScore + finalMistakes
    const accuracy =
      totalAttempts > 0 ? Math.round((finalScore / totalAttempts) * 1000) / 10 : 100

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
        isNewPr: false,
      })
      setPhase('finished')
    } finally {
      setSaving(false)
    }
  }, [logMentalMathSession, onSprintSaved])

  useEffect(() => {
    if (phase !== 'running') return

    const tick = (): void => {
      const msLeft = endTimeRef.current - Date.now()
      const secsLeft = Math.max(0, Math.ceil(msLeft / 1000))
      setRemainingSec(secsLeft)
      if (msLeft <= 0) {
        void finishSprint()
      }
    }

    tick()
    const intervalId = window.setInterval(tick, 100)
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

    setScore(0)
    setMistakes(0)
    setAnswerInput('')
    setCorrectFlash(false)
    setLastResult(null)
    setQuestion(generateZetamacQuestion(activeConfig))
    setRemainingSec(activeConfig.durationSec)
    endTimeRef.current = Date.now() + activeConfig.durationSec * 1000
    setPhase('running')
  }

  const abortSprint = (): void => {
    finishedGuardRef.current = true
    setAnswerInput('')
    setCorrectFlash(false)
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

      setCorrectFlash(true)
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current)
      }
      flashTimerRef.current = window.setTimeout(() => {
        setCorrectFlash(false)
        flashTimerRef.current = null
      }, 180)
      return
    }

    const expectedLen = String(question.answer).length
    if (digits.length >= expectedLen) {
      if (!countedWrongRef.current) {
        const nextMistakes = mistakesRef.current + 1
        mistakesRef.current = nextMistakes
        setMistakes(nextMistakes)
        countedWrongRef.current = true
      }
    } else {
      countedWrongRef.current = false
    }
  }

  const liveAttempts = score + mistakes
  const liveAcc = liveAttempts > 0 ? Math.round((score / liveAttempts) * 100) : 100
  const timerToneClass =
    remainingSec <= 10 ? ' is-crimson' : remainingSec <= 20 ? ' is-amber' : ''

  const recentSessions = useMemo(
    () => state.mentalMathSessions.slice(0, 20),
    [state.mentalMathSessions],
  )

  return (
    <div className="dlab-zetamac">
      {/* ── Panel 1: 01 / Zetamac Mental Math Sprint ───────────────────────────────────── */}
      <article className="dlab-surface-card dlab-zetamac-panel dlab-zetamac-panel--featured">
        <div className="dlab-zetamac-panel__head">
          <div className="dlab-zetamac-panel__title-wrap">
            <span className="dlab-zetamac-glyph" aria-hidden="true" />
            <h2 className="dlab-zetamac-panel__title">01 / ZETAMAC MENTAL MATH SPRINT</h2>
          </div>
          <div className="dlab-zetamac-kpis-bar">
            <span className="dlab-zetamac-pill is-sage">PR · {stats.prScore}</span>
            <span className="dlab-zetamac-pill">30D AVG · {stats.avg30d}</span>
            <span className="dlab-zetamac-pill">30D ACC · {stats.avgAccuracy30d}%</span>
            <span className={`dlab-zetamac-pill${dailyCreditsClaimed ? ' is-sage' : ''}`}>
              DAILY CAP · {dailyCreditsClaimed ? '5 / 5 CR' : '0 / 5 CR'}
            </span>
          </div>
        </div>

        <div className="dlab-zetamac-panel__body">
          {phase === 'idle' && (
            <div className="dlab-zetamac-config">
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
                        className={`dlab-zetamac-btn${active ? ' is-active' : ' is-ghost'}`}
                        onClick={() => toggleOp(op.id)}
                      >
                        {op.label}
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

              <details className="dlab-zetamac-details">
                <summary className="dlab-zetamac-details__summary">Ranges</summary>
                <div className="dlab-zetamac-details__body">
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
                      <span className="dlab-zetamac-label">Mul Left / Div</span>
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
              </details>

              <div className="dlab-zetamac-start-row">
                <button
                  type="button"
                  className="dlab-zetamac-btn is-accent dlab-zetamac-start-btn"
                  onClick={startSprint}
                >
                  Start Sprint
                </button>
              </div>
            </div>
          )}

          {phase === 'running' && (
            <div className="dlab-zetamac-running">
              <div className="dlab-zetamac-hud">
                <div className={`dlab-zetamac-timer${timerToneClass}`}>
                  {formatCountdown(remainingSec)}
                </div>
                <div className="dlab-zetamac-live-pills">
                  <span className="dlab-zetamac-pill is-sage">Score · {score}</span>
                  <span className="dlab-zetamac-pill">Accuracy · {liveAcc}%</span>
                  <button
                    type="button"
                    className="dlab-zetamac-btn is-ghost"
                    onClick={abortSprint}
                    disabled={saving}
                  >
                    Abort
                  </button>
                </div>
              </div>

              <div className={`dlab-zetamac-stage${correctFlash ? ' is-flash' : ''}`}>
                <div className="dlab-zetamac-prompt" aria-live="polite">
                  {question.prompt}
                </div>
                <input
                  ref={inputRef}
                  autoFocus
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  aria-label="Mental math answer"
                  className="dlab-zetamac-input"
                  value={answerInput}
                  onChange={(e) => handleAnswerChange(e.target.value)}
                />
              </div>
            </div>
          )}

          {phase === 'finished' && lastResult && (
            <div className="dlab-zetamac-result">
              <div className="dlab-zetamac-result__head">
                <div className="dlab-zetamac-badges">
                  {lastResult.isNewPr && (
                    <span className="dlab-zetamac-pill is-sage">New PR!</span>
                  )}
                  <span
                    className={`dlab-zetamac-pill ${
                      lastResult.creditsAwarded > 0 ? 'is-sage' : 'is-warn'
                    }`}
                  >
                    {lastResult.creditsAwarded > 0
                      ? `+${lastResult.creditsAwarded} cr awarded`
                      : '0 cr (120s min / Daily cap reached)'}
                  </span>
                </div>
                <span className="dlab-zetamac-label">{lastResult.durationSec}s sprint</span>
              </div>

              <div className="dlab-zetamac-kpis">
                <div className="dlab-zetamac-kv">
                  <span className="dlab-zetamac-label">Final Score</span>
                  <span className="dlab-zetamac-big-num is-pos">{lastResult.score}</span>
                </div>
                <div className="dlab-zetamac-kv">
                  <span className="dlab-zetamac-label">Accuracy</span>
                  <span className="dlab-zetamac-big-num">{lastResult.accuracy}%</span>
                </div>
                <div className="dlab-zetamac-kv">
                  <span className="dlab-zetamac-label">Mistakes</span>
                  <span className="dlab-zetamac-big-num">{lastResult.mistakes}</span>
                </div>
              </div>

              <div className="dlab-zetamac-result__actions">
                <button
                  type="button"
                  className="dlab-zetamac-btn is-accent dlab-zetamac-start-btn"
                  onClick={startSprint}
                >
                  Run Again
                </button>
                <button
                  type="button"
                  className="dlab-zetamac-btn is-ghost"
                  onClick={() => setPhase('idle')}
                >
                  Configure
                </button>
              </div>
            </div>
          )}
        </div>
      </article>

      {/* ── Panel 2: 02 / Recent Sprints ────────────────────────────────────────────────── */}
      <article className="dlab-surface-card dlab-zetamac-panel">
        <div className="dlab-zetamac-panel__head">
          <div className="dlab-zetamac-panel__title-wrap">
            <span className="dlab-zetamac-glyph" aria-hidden="true" />
            <h2 className="dlab-zetamac-panel__title">02 / RECENT SPRINTS</h2>
          </div>
          <span className="dlab-zetamac-label">{stats.totalSessions} TOTAL</span>
        </div>

        <div className="dlab-zetamac-panel__body">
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
                      <td className={session.creditsAwarded > 0 ? 'is-sage' : ''}>
                        {session.creditsAwarded > 0 ? `+${session.creditsAwarded} cr` : '0 cr'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </article>
    </div>
  )
}
