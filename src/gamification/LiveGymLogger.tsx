import { useEffect, useMemo, useRef, useState } from 'react'
import { parseLocalIsoDate, toLocalIsoDate } from './engine'
import {
  calculateGymSessionCredits,
  countGymSessionsThisIsoWeek,
  evaluateSetAgainstPr,
  formatMetricValue,
  getExerciseGhost,
  getInjuryOverlap,
  resolveExerciseSessionOutcome,
} from './physicalEngine'
import { BODY_ZONE_OPTIONS } from './QuickCheckinModal'
import type {
  BodyZone,
  DailyCheckin,
  GymExercise,
  GymMetricType,
  GymSessionEntry,
  GymSessionRecord,
  GymSetLog,
  GymTier,
} from './types'

export interface LiveGymLoggerProps {
  gymExercises: GymExercise[]
  gymSessions: GymSessionRecord[]
  checkins: Record<string, DailyCheckin>
  todayCheckin: DailyCheckin
  gymSessionsThisWeek: number
  saveGymSession: (input: {
    startedAt: string
    entries: Array<{ exerciseId: string; sets: GymSetLog[] }>
    notes?: string
    date?: string
  }) => Promise<unknown>
  addCustomGymExercise: (input: {
    name: string
    tier: GymTier
    metricType: GymMetricType
    affectedZones: BodyZone[]
    defaultRestSec?: number
  }) => Promise<GymExercise>
}

interface DraftSetRow {
  uid: string
  weightStr: string
  repsStr: string
  secondsStr: string
  cmStr: string
  completed: boolean
  error?: string
}

interface DraftExerciseBlock {
  exerciseId: string
  sets: DraftSetRow[]
}

interface RestTimerState {
  exerciseName: string
  remainingSec: number
  totalSec: number
  running: boolean
}

type TierFilter = 'ALL' | GymTier

const ZONE_LABEL_MAP = new Map(BODY_ZONE_OPTIONS.map((z) => [z.id, z.label]))

const METRIC_TAG_MAP: Record<GymMetricType, string> = {
  WEIGHT_REPS: 'KG×REPS',
  CLEAN_REPS: 'REPS',
  SECONDS: 'SEC',
  CM: 'CM ↓',
}

function makeDraftUid(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

function formatDurationMmSs(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

function parseSetRowToLog(
  metricType: GymMetricType,
  row: DraftSetRow,
  index: number,
  completedOverride?: boolean,
): GymSetLog {
  const parseDec = (raw: string): number | null => {
    const cleaned = raw.trim().replace(',', '.')
    if (!cleaned) return null
    const n = Number.parseFloat(cleaned)
    return Number.isFinite(n) ? n : null
  }
  const parseIntVal = (raw: string): number | null => {
    const cleaned = raw.trim()
    if (!cleaned) return null
    const n = Number.parseInt(cleaned, 10)
    return Number.isFinite(n) ? n : null
  }

  const completed = completedOverride ?? row.completed
  switch (metricType) {
    case 'WEIGHT_REPS':
      return {
        setIndex: index + 1,
        weightKg: parseDec(row.weightStr),
        reps: parseIntVal(row.repsStr),
        completed,
      }
    case 'CLEAN_REPS':
      return {
        setIndex: index + 1,
        reps: parseIntVal(row.repsStr),
        completed,
      }
    case 'SECONDS':
      return {
        setIndex: index + 1,
        seconds: parseDec(row.secondsStr),
        completed,
      }
    case 'CM':
      return {
        setIndex: index + 1,
        cm: parseDec(row.cmStr),
        completed,
      }
  }
}

function createEmptySetRow(): DraftSetRow {
  return {
    uid: makeDraftUid(),
    weightStr: '',
    repsStr: '',
    secondsStr: '',
    cmStr: '',
    completed: false,
  }
}

function playRestCompleteBeep(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(880, ctx.currentTime)
    gain.gain.setValueAtTime(0.05, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.18)
    window.setTimeout(() => {
      try {
        void ctx.close()
      } catch {
        // Ignore AudioContext close error
      }
    }, 300)
  } catch {
    // Ignore Web Audio API errors in restricted environments
  }
}

export function LiveGymLogger({
  gymExercises,
  gymSessions,
  checkins,
  todayCheckin,
  gymSessionsThisWeek,
  saveGymSession,
  addCustomGymExercise,
}: LiveGymLoggerProps) {
  const todayIso = toLocalIsoDate()

  // Session draft state
  const [startedAt, setStartedAt] = useState<string>(() => new Date().toISOString())
  const [elapsedSec, setElapsedSec] = useState<number>(0)
  const [draftBlocks, setDraftBlocks] = useState<DraftExerciseBlock[]>([])
  const [sessionNote, setSessionNote] = useState<string>('')
  const [savingSession, setSavingSession] = useState<boolean>(false)
  const [savedBanner, setSavedBanner] = useState<string>('')
  const [sessionError, setSessionError] = useState<string>('')

  // Rest timer state
  const [restTimer, setRestTimer] = useState<RestTimerState | null>(null)
  const customDetailsRef = useRef<HTMLDetailsElement | null>(null)

  // Exercise picker state
  const [tierFilter, setTierFilter] = useState<TierFilter>('ALL')
  const [searchQuery, setSearchQuery] = useState<string>('')

  // Custom exercise form state
  const [customName, setCustomName] = useState<string>('')
  const [customTier, setCustomTier] = useState<GymTier>('A')
  const [customMetric, setCustomMetric] = useState<GymMetricType>('WEIGHT_REPS')
  const [customZones, setCustomZones] = useState<BodyZone[]>([])
  const [customRestStr, setCustomRestStr] = useState<string>('90')
  const [customBusy, setCustomBusy] = useState<boolean>(false)
  const [customError, setCustomError] = useState<string>('')

  const exerciseMap = useMemo(
    () => new Map(gymExercises.map((ex) => [ex.id, ex])),
    [gymExercises],
  )

  // Session elapsed timer: ticks every second while active exercises exist
  useEffect(() => {
    if (draftBlocks.length === 0) return
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1)
    }, 1000)
    return () => window.clearInterval(id)
  }, [draftBlocks.length])

  // Rest timer countdown
  useEffect(() => {
    if (!restTimer || !restTimer.running || restTimer.remainingSec <= 0) return
    const id = window.setInterval(() => {
      setRestTimer((prev) => {
        if (!prev || !prev.running) return prev
        if (prev.remainingSec <= 1) {
          playRestCompleteBeep()
          return null
        }
        return { ...prev, remainingSec: prev.remainingSec - 1 }
      })
    }, 1000)
    return () => window.clearInterval(id)
  }, [restTimer?.running, restTimer !== null])

  const startRestTimer = (exercise: GymExercise): void => {
    const sec = Math.max(15, Math.round(exercise.defaultRestSec || 90))
    setRestTimer({
      exerciseName: exercise.name,
      remainingSec: sec,
      totalSec: sec,
      running: true,
    })
  }

  const adjustRestTimer = (deltaSec: number): void => {
    setRestTimer((prev) => {
      if (!prev) return null
      const nextRemaining = Math.max(0, prev.remainingSec + deltaSec)
      if (nextRemaining <= 0) return null
      return {
        ...prev,
        remainingSec: nextRemaining,
        totalSec: Math.max(prev.totalSec, nextRemaining),
      }
    })
  }

  const gymSessionsThisWeekBefore = useMemo(() => {
    const priorSessions = gymSessions.filter((s) => s.date !== todayIso)
    const priorCheckins: Record<string, DailyCheckin> = {}
    for (const [k, v] of Object.entries(checkins)) {
      if (k !== todayIso) priorCheckins[k] = v
    }
    return countGymSessionsThisIsoWeek(priorSessions, priorCheckins, parseLocalIsoDate(todayIso))
  }, [gymSessions, checkins, todayIso])

  const evaluatedDraftEntries = useMemo<GymSessionEntry[]>(() => {
    const entries: GymSessionEntry[] = []
    for (const block of draftBlocks) {
      const ex = exerciseMap.get(block.exerciseId)
      if (!ex) continue
      const setLogs = block.sets.map((row, idx) => parseSetRowToLog(ex.metricType, row, idx))
      const outcome = resolveExerciseSessionOutcome(ex, setLogs)
      entries.push({
        exerciseId: ex.id,
        exerciseName: ex.name,
        tier: ex.tier,
        metricType: ex.metricType,
        sets: setLogs,
        hitPr: outcome.hitPr,
        bestDisplay: outcome.bestDisplay,
      })
    }
    return entries
  }, [draftBlocks, exerciseMap])

  const completedSetsCount = useMemo(
    () =>
      draftBlocks.reduce(
        (sum, block) => sum + block.sets.filter((s) => s.completed).length,
        0,
      ),
    [draftBlocks],
  )

  const liveBreakdown = useMemo(
    () =>
      calculateGymSessionCredits(
        evaluatedDraftEntries,
        exerciseMap,
        gymSessionsThisWeekBefore,
      ),
    [evaluatedDraftEntries, exerciseMap, gymSessionsThisWeekBefore],
  )

  const showOptionalFourthDayBadge =
    liveBreakdown.isFourthOptionalDay || gymSessionsThisWeek >= 3

  const activeExerciseIds = useMemo(
    () => new Set(draftBlocks.map((b) => b.exerciseId)),
    [draftBlocks],
  )

  const filteredExercises = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return gymExercises.filter((ex) => {
      if (tierFilter !== 'ALL' && ex.tier !== tierFilter) return false
      if (q && !ex.name.toLowerCase().includes(q)) return false
      return true
    })
  }, [gymExercises, tierFilter, searchQuery])

  const handleAddExerciseToWorkout = (exerciseId: string): void => {
    setSavedBanner('')
    setSessionError('')
    setDraftBlocks((prev) => {
      if (prev.some((b) => b.exerciseId === exerciseId)) return prev
      if (prev.length === 0) {
        setStartedAt(new Date().toISOString())
        setElapsedSec(0)
      }
      return [...prev, { exerciseId, sets: [createEmptySetRow()] }]
    })
  }

  const handleRemoveExerciseFromWorkout = (exerciseId: string): void => {
    setDraftBlocks((prev) => prev.filter((b) => b.exerciseId !== exerciseId))
  }

  const handleAddSetRow = (exerciseId: string): void => {
    setDraftBlocks((prev) =>
      prev.map((block) => {
        if (block.exerciseId !== exerciseId) return block
        const last = block.sets[block.sets.length - 1]
        const nextRow: DraftSetRow = last
          ? {
              uid: makeDraftUid(),
              weightStr: last.weightStr,
              repsStr: last.repsStr,
              secondsStr: last.secondsStr,
              cmStr: last.cmStr,
              completed: false,
            }
          : createEmptySetRow()
        return { ...block, sets: [...block.sets, nextRow] }
      }),
    )
  }

  const handleDeleteSetRow = (exerciseId: string, setUid: string): void => {
    setDraftBlocks((prev) =>
      prev.map((block) =>
        block.exerciseId === exerciseId
          ? { ...block, sets: block.sets.filter((s) => s.uid !== setUid) }
          : block,
      ),
    )
  }

  const handleUpdateSetField = (
    exerciseId: string,
    setUid: string,
    field: 'weightStr' | 'repsStr' | 'secondsStr' | 'cmStr',
    value: string,
  ): void => {
    setDraftBlocks((prev) =>
      prev.map((block) => {
        if (block.exerciseId !== exerciseId) return block
        return {
          ...block,
          sets: block.sets.map((row) =>
            row.uid === setUid
              ? { ...row, [field]: value, completed: false, error: undefined }
              : row,
          ),
        }
      }),
    )
  }

  const handleToggleSetCompleted = (exercise: GymExercise, row: DraftSetRow, idx: number): void => {
    if (row.completed) {
      setDraftBlocks((prev) =>
        prev.map((block) =>
          block.exerciseId === exercise.id
            ? {
                ...block,
                sets: block.sets.map((s) =>
                  s.uid === row.uid ? { ...s, completed: false, error: undefined } : s,
                ),
              }
            : block,
        ),
      )
      return
    }

    const candidateLog = parseSetRowToLog(exercise.metricType, row, idx, true)
    const evaluation = evaluateSetAgainstPr(exercise, candidateLog)

    if (!evaluation.isValid) {
      setDraftBlocks((prev) =>
        prev.map((block) =>
          block.exerciseId === exercise.id
            ? {
                ...block,
                sets: block.sets.map((s) =>
                  s.uid === row.uid
                    ? { ...s, completed: false, error: 'Enter valid set values' }
                    : s,
                ),
              }
            : block,
        ),
      )
      return
    }

    setDraftBlocks((prev) =>
      prev.map((block) =>
        block.exerciseId === exercise.id
          ? {
              ...block,
              sets: block.sets.map((s) =>
                s.uid === row.uid ? { ...s, completed: true, error: undefined } : s,
              ),
            }
          : block,
      ),
    )
    startRestTimer(exercise)
  }

  const handleResetSession = (): void => {
    setDraftBlocks([])
    setSessionNote('')
    setElapsedSec(0)
    setStartedAt(new Date().toISOString())
    setRestTimer(null)
    setSessionError('')
    setSavedBanner('')
  }

  const handleSaveSession = async (): Promise<void> => {
    if (completedSetsCount === 0 || savingSession) return
    setSavingSession(true)
    setSessionError('')
    setSavedBanner('')

    try {
      const payloadEntries = draftBlocks
        .map((block) => {
          const ex = exerciseMap.get(block.exerciseId)
          if (!ex) return null
          const sets = block.sets.map((row, idx) => parseSetRowToLog(ex.metricType, row, idx))
          return { exerciseId: ex.id, sets }
        })
        .filter((e): e is { exerciseId: string; sets: GymSetLog[] } => Boolean(e))

      await saveGymSession({
        startedAt,
        entries: payloadEntries,
        notes: sessionNote,
      })

      const summaryPr =
        liveBreakdown.prCount > 0 ? ` · ${liveBreakdown.prCount} PR` : ''
      setSavedBanner(
        `Session saved · +${liveBreakdown.totalCredits} cr (${liveBreakdown.activeExercises} exercises${summaryPr})`,
      )
      setDraftBlocks([])
      setSessionNote('')
      setElapsedSec(0)
      setStartedAt(new Date().toISOString())
      setRestTimer(null)
    } catch (err) {
      setSessionError(err instanceof Error ? err.message : 'Failed to save gym session.')
    } finally {
      setSavingSession(false)
    }
  }

  const handleCreateCustomExercise = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (!customName.trim() || customBusy) {
      setCustomError('Exercise name is required.')
      return
    }
    setCustomBusy(true)
    setCustomError('')
    try {
      const parsedRest = Number.parseInt(customRestStr, 10)
      const created = await addCustomGymExercise({
        name: customName,
        tier: customTier,
        metricType: customMetric,
        affectedZones: customZones,
        defaultRestSec: Number.isFinite(parsedRest) ? parsedRest : 90,
      })
      setCustomName('')
      setCustomZones([])
      setCustomRestStr('90')
      if (customDetailsRef.current) customDetailsRef.current.open = false
      handleAddExerciseToWorkout(created.id)
    } catch (err) {
      setCustomError(err instanceof Error ? err.message : 'Failed to create exercise.')
    } finally {
      setCustomBusy(false)
    }
  }

  const toggleCustomZone = (zone: BodyZone): void => {
    setCustomZones((prev) =>
      prev.includes(zone) ? prev.filter((z) => z !== zone) : [...prev, zone],
    )
  }

  return (
    <div className="stats-subview">
      {/* ── Sticky Automatic Rest Timer Bar ──────────────────────────────────────────────── */}
      {restTimer && restTimer.remainingSec > 0 && (
        <div className="stats-rest-bar" role="status" aria-live="polite">
          <div className="stats-rest-bar__left">
            <span className="stats-pill stats-pill--healthy">REST</span>
            <span className="stats-rest-bar__time">
              {formatDurationMmSs(restTimer.remainingSec)}
            </span>
            <span className="stats-rest-bar__ex">{restTimer.exerciseName}</span>
          </div>
          <div className="stats-rest-bar__actions">
            <button
              type="button"
              className="stats-btn stats-btn--ghost"
              onClick={() =>
                setRestTimer((prev) =>
                  prev ? { ...prev, running: !prev.running } : null,
                )
              }
            >
              {restTimer.running ? 'Pause' : 'Resume'}
            </button>
            <button
              type="button"
              className="stats-btn"
              onClick={() => adjustRestTimer(-15)}
            >
              -15s
            </button>
            <button
              type="button"
              className="stats-btn"
              onClick={() => adjustRestTimer(15)}
            >
              +15s
            </button>
            <button
              type="button"
              className="stats-btn stats-btn--warn"
              onClick={() => setRestTimer(null)}
            >
              Skip
            </button>
          </div>
        </div>
      )}

      {/* ── Live Session Header Strip ────────────────────────────────────────────────────── */}
      <article className="stats-panel stats-panel--featured">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">01 / Live Gym Session</h2>
          </div>
          <div className="stats-panel__head-right">
            <span className="stats-pill">
              Time · {formatDurationMmSs(elapsedSec)}
            </span>
            <button
              type="button"
              className="stats-btn stats-btn--ghost"
              onClick={handleResetSession}
              disabled={draftBlocks.length === 0 && !sessionNote}
            >
              Reset Session
            </button>
          </div>
        </div>

        <div className="stats-panel__body">
          <div className="stats-session-strip">
            <div className="stats-badges-cluster">
              <span className="stats-pill stats-pill--healthy">
                Base +{liveBreakdown.baseCredits} · Tier +{liveBreakdown.tierCredits} · PRs +{liveBreakdown.prCredits}
              </span>
              <span className="stats-pill">
                Total · +{liveBreakdown.totalCredits} cr
              </span>
              {showOptionalFourthDayBadge && (
                <span className="stats-pill stats-pill--warn">
                  +10 4th Optional Day
                </span>
              )}
            </div>
          </div>

          <div className="stats-session-save-row">
            <input
              type="text"
              className="stats-input"
              placeholder="Session note (optional)…"
              aria-label="Gym session note"
              value={sessionNote}
              onChange={(e) => setSessionNote(e.target.value)}
            />
            <button
              type="button"
              className="stats-btn stats-btn--accent"
              disabled={completedSetsCount === 0 || savingSession}
              onClick={() => void handleSaveSession()}
            >
              {savingSession ? 'Saving…' : 'Finish & Save Session'}
            </button>
          </div>

          {savedBanner && <div className="stats-preview-bar">{savedBanner}</div>}
          {sessionError && <div className="stats-preview-bar is-neg">{sessionError}</div>}
        </div>
      </article>

      {/* ── Active Workout Cards ─────────────────────────────────────────────────────────── */}
      {draftBlocks.length > 0 && (
        <div className="stats-gym-active-list">
          {draftBlocks.map((block) => {
            const ex = exerciseMap.get(block.exerciseId)
            if (!ex) return null
            const ghost = getExerciseGhost(ex, gymSessions)
            const injuryOverlap = getInjuryOverlap(ex, todayCheckin)
            const tierCls =
              ex.tier === 'S'
                ? ' stats-tier--s'
                : ex.tier === 'A'
                  ? ' stats-tier--a'
                  : ' stats-tier--b'

            return (
              <article key={ex.id} className="stats-panel stats-gym-card">
                <div className="stats-panel__head">
                  <div className="stats-panel__title-wrap">
                    <span className={`stats-tier-pill${tierCls}`}>{ex.tier}</span>
                    <h3 className="stats-panel__title">{ex.name}</h3>
                    <span className="stats-pill">{METRIC_TAG_MAP[ex.metricType]}</span>
                  </div>
                  <button
                    type="button"
                    className="stats-btn stats-btn--ghost"
                    aria-label={`Remove ${ex.name}`}
                    onClick={() => handleRemoveExerciseFromWorkout(ex.id)}
                  >
                    ×
                  </button>
                </div>

                <div className="stats-panel__body">
                  <div className="stats-ghost-strip">
                    <span className="stats-mono">
                      Ghost · {ghost.summary}
                      {ghost.date ? ` (${ghost.date})` : ''}
                    </span>
                    {ex.metricType === 'CM' && (
                      <span className="stats-pill">↓ lower = PR</span>
                    )}
                  </div>

                  {injuryOverlap.length > 0 && (
                    <div className="stats-badges-cluster">
                      {injuryOverlap.map((zone) => (
                        <span key={zone} className="stats-pill stats-pill--debtor">
                          Injury alert: {ZONE_LABEL_MAP.get(zone) ?? zone}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="stats-set-list">
                    {block.sets.map((row, idx) => {
                      const log = parseSetRowToLog(ex.metricType, row, idx)
                      const evalRes = row.completed
                        ? evaluateSetAgainstPr(ex, log)
                        : null

                      return (
                        <div key={row.uid} className="stats-set-wrap">
                          <div
                            className={`stats-set-row${row.completed ? ' is-done' : ''}`}
                          >
                            <span className="stats-set-idx">#{idx + 1}</span>

                            <div className="stats-set-inputs">
                              {ex.metricType === 'WEIGHT_REPS' && (
                                <>
                                  <label className="stats-set-field">
                                    <span className="stats-label">kg</span>
                                    <input
                                      type="text"
                                      inputMode="decimal"
                                      className="stats-input stats-input--set"
                                      placeholder="0"
                                      value={row.weightStr}
                                      onChange={(e) =>
                                        handleUpdateSetField(
                                          ex.id,
                                          row.uid,
                                          'weightStr',
                                          e.target.value,
                                        )
                                      }
                                    />
                                  </label>
                                  <label className="stats-set-field">
                                    <span className="stats-label">reps</span>
                                    <input
                                      type="text"
                                      inputMode="decimal"
                                      className="stats-input stats-input--set"
                                      placeholder="0"
                                      value={row.repsStr}
                                      onChange={(e) =>
                                        handleUpdateSetField(
                                          ex.id,
                                          row.uid,
                                          'repsStr',
                                          e.target.value,
                                        )
                                      }
                                    />
                                  </label>
                                </>
                              )}

                              {ex.metricType === 'CLEAN_REPS' && (
                                <label className="stats-set-field">
                                  <span className="stats-label">reps</span>
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    className="stats-input stats-input--set"
                                    placeholder="0"
                                    value={row.repsStr}
                                    onChange={(e) =>
                                      handleUpdateSetField(
                                        ex.id,
                                        row.uid,
                                        'repsStr',
                                        e.target.value,
                                      )
                                    }
                                  />
                                </label>
                              )}

                              {ex.metricType === 'SECONDS' && (
                                <label className="stats-set-field">
                                  <span className="stats-label">sec</span>
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    className="stats-input stats-input--set"
                                    placeholder="0"
                                    value={row.secondsStr}
                                    onChange={(e) =>
                                      handleUpdateSetField(
                                        ex.id,
                                        row.uid,
                                        'secondsStr',
                                        e.target.value,
                                      )
                                    }
                                  />
                                </label>
                              )}

                              {ex.metricType === 'CM' && (
                                <label className="stats-set-field">
                                  <span className="stats-label">cm</span>
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    className="stats-input stats-input--set"
                                    placeholder="0"
                                    value={row.cmStr}
                                    onChange={(e) =>
                                      handleUpdateSetField(
                                        ex.id,
                                        row.uid,
                                        'cmStr',
                                        e.target.value,
                                      )
                                    }
                                  />
                                </label>
                              )}
                            </div>

                            <div className="stats-set-actions">
                              <button
                                type="button"
                                className={`stats-btn stats-set-check${
                                  row.completed ? ' is-active' : ''
                                }`}
                                aria-pressed={row.completed}
                                aria-label={`Complete set ${idx + 1}`}
                                onClick={() => handleToggleSetCompleted(ex, row, idx)}
                              >
                                ✓
                              </button>
                              <button
                                type="button"
                                className="stats-btn stats-btn--ghost stats-set-del"
                                aria-label={`Delete set ${idx + 1}`}
                                onClick={() => handleDeleteSetRow(ex.id, row.uid)}
                              >
                                ×
                              </button>
                            </div>
                          </div>

                          {row.error && (
                            <div className="stats-preview-bar is-neg">{row.error}</div>
                          )}

                          {evalRes && evalRes.isValid && (
                            <div className="stats-set-eval">
                              <span className="stats-mono stats-label">
                                {formatMetricValue(ex.metricType, log)}
                              </span>
                              {ex.tier !== 'B' && evalRes.isNewPr && (
                                <span className="stats-pill stats-pill--healthy">
                                  PR! +5 cr
                                </span>
                              )}
                              {evalRes.setsBaselineOnly && (
                                <span className="stats-pill stats-pill--warn">
                                  Baseline set
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>

                  <div>
                    <button
                      type="button"
                      className="stats-btn"
                      onClick={() => handleAddSetRow(ex.id)}
                    >
                      + Add Set
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {/* ── Exercise Picker Card ─────────────────────────────────────────────────────────── */}
      <article className="stats-panel">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">02 / Exercise Picker</h2>
          </div>
          <span className="stats-pill">{filteredExercises.length} Exercises</span>
        </div>

        <div className="stats-panel__body">
          <div className="stats-picker-controls">
            <div className="stats-chip-row" role="tablist" aria-label="Exercise tier filter">
              {(
                [
                  { id: 'S', label: 'Tier S (+4)' },
                  { id: 'A', label: 'Tier A (+2)' },
                  { id: 'B', label: 'Tier B (+0.5 cap 4)' },
                  { id: 'ALL', label: 'All' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={tierFilter === tab.id}
                  className={`stats-chip${tierFilter === tab.id ? ' is-active' : ''}`}
                  onClick={() => setTierFilter(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <input
              type="search"
              className="stats-input"
              placeholder="Search exercise…"
              aria-label="Search exercises"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="stats-picker-list">
            {filteredExercises.map((ex) => {
              const added = activeExerciseIds.has(ex.id)
              const tierCls =
                ex.tier === 'S'
                  ? ' stats-tier--s'
                  : ex.tier === 'A'
                    ? ' stats-tier--a'
                    : ' stats-tier--b'
              return (
                <div key={ex.id} className="stats-picker-row">
                  <div className="stats-picker-row__info">
                    <span className={`stats-tier-pill${tierCls}`}>{ex.tier}</span>
                    <span className="stats-picker-row__name">{ex.name}</span>
                    <span className="stats-pill">{METRIC_TAG_MAP[ex.metricType]}</span>
                    <span className="stats-mono stats-label">PR · {ex.prDisplay}</span>
                  </div>
                  <button
                    type="button"
                    className={`stats-btn${added ? ' is-active' : ' stats-btn--accent'}`}
                    disabled={added}
                    onClick={() => handleAddExerciseToWorkout(ex.id)}
                  >
                    {added ? 'Added' : '+ Add'}
                  </button>
                </div>
              )
            })}
          </div>

          <details ref={customDetailsRef} className="stats-details">
            <summary className="stats-details__summary">+ Custom Exercise</summary>
            <form
              className="stats-details__body"
              onSubmit={(e) => void handleCreateCustomExercise(e)}
            >
              <div className="stats-custom-grid">
                <div className="stats-field">
                  <label className="stats-label" htmlFor="gym-custom-name">
                    Name
                  </label>
                  <input
                    id="gym-custom-name"
                    type="text"
                    className="stats-input"
                    placeholder="Exercise name…"
                    value={customName}
                    onChange={(e) => {
                      setCustomName(e.target.value)
                      if (customError) setCustomError('')
                    }}
                  />
                </div>

                <div className="stats-field">
                  <label className="stats-label" htmlFor="gym-custom-tier">
                    Tier
                  </label>
                  <select
                    id="gym-custom-tier"
                    className="stats-select"
                    value={customTier}
                    onChange={(e) => setCustomTier(e.target.value as GymTier)}
                  >
                    <option value="S">Tier S (+4 cr)</option>
                    <option value="A">Tier A (+2 cr)</option>
                    <option value="B">Tier B (+0.5 cr)</option>
                  </select>
                </div>

                <div className="stats-field">
                  <label className="stats-label" htmlFor="gym-custom-metric">
                    Metric
                  </label>
                  <select
                    id="gym-custom-metric"
                    className="stats-select"
                    value={customMetric}
                    onChange={(e) => setCustomMetric(e.target.value as GymMetricType)}
                  >
                    <option value="WEIGHT_REPS">WEIGHT_REPS</option>
                    <option value="CLEAN_REPS">CLEAN_REPS</option>
                    <option value="SECONDS">SECONDS</option>
                    <option value="CM">CM</option>
                  </select>
                </div>

                <div className="stats-field">
                  <label className="stats-label" htmlFor="gym-custom-rest">
                    Rest Seconds
                  </label>
                  <input
                    id="gym-custom-rest"
                    type="number"
                    min="15"
                    step="15"
                    inputMode="numeric"
                    className="stats-input"
                    value={customRestStr}
                    onChange={(e) => setCustomRestStr(e.target.value)}
                  />
                </div>
              </div>

              <div className="stats-field">
                <span className="stats-label">Affected Zones</span>
                <div className="stats-chip-row">
                  {BODY_ZONE_OPTIONS.map((z) => {
                    const selected = customZones.includes(z.id)
                    return (
                      <button
                        key={z.id}
                        type="button"
                        className={`stats-chip${selected ? ' is-active' : ''}`}
                        onClick={() => toggleCustomZone(z.id)}
                      >
                        {z.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              {customError && <div className="stats-preview-bar is-neg">{customError}</div>}

              <div>
                <button
                  type="submit"
                  className="stats-btn stats-btn--accent"
                  disabled={customBusy}
                >
                  {customBusy ? 'Creating…' : 'Create Exercise'}
                </button>
              </div>
            </form>
          </details>
        </div>
      </article>

      {/* ── Recent Gym Sessions History ──────────────────────────────────────────────────── */}
      <article className="stats-panel">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">03 / Recent Gym Sessions</h2>
          </div>
          <span className="stats-pill">{gymSessions.length} Logged</span>
        </div>

        <div className="stats-panel__body">
          {gymSessions.length === 0 ? (
            <span className="stats-label">NO GYM SESSIONS LOGGED</span>
          ) : (
            <div className="stats-history-list">
              {gymSessions.slice(0, 12).map((session) => {
                const prCount = session.entries.filter((e) => e.hitPr).length
                return (
                  <details key={session.id} className="stats-details">
                    <summary className="stats-details__summary stats-history-summary">
                      <span className="stats-mono">{session.date}</span>
                      <span className="stats-badges-cluster">
                        <span className="stats-pill">
                          {session.entries.length} ex
                        </span>
                        {prCount > 0 && (
                          <span className="stats-pill stats-pill--healthy">
                            {prCount} PR
                          </span>
                        )}
                        {session.isFourthOptionalDay && (
                          <span className="stats-pill stats-pill--warn">
                            4th Day
                          </span>
                        )}
                        <span className="stats-pill stats-pill--healthy">
                          +{session.totalCredits} cr
                        </span>
                      </span>
                    </summary>
                    <div className="stats-details__body">
                      {session.entries.map((entry) => (
                        <div key={entry.exerciseId} className="stats-history-entry">
                          <span className="stats-mono">
                            [{entry.tier}] {entry.exerciseName}
                          </span>
                          <span className="stats-badges-cluster">
                            <span className="stats-mono stats-label">
                              Best: {entry.bestDisplay}
                            </span>
                            {entry.hitPr && (
                              <span className="stats-pill stats-pill--healthy">PR</span>
                            )}
                          </span>
                        </div>
                      ))}
                      {session.notes && (
                        <div className="stats-label">Note: {session.notes}</div>
                      )}
                    </div>
                  </details>
                )
              })}
            </div>
          )}
        </div>
      </article>
    </div>
  )
}
