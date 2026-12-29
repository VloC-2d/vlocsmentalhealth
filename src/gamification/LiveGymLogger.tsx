import { useMemo, useState } from 'react'
import {
  normalizeRoutineExercises,
  resolveTodaySplit,
} from '../design-lab/workoutsAdapter'
import type { WorkoutSplit, WorkoutsFile } from '../types'
import { toLocalIsoDate } from './engine'
import type {
  BodyZone,
  DailyCheckin,
  GymExercise,
  GymMetricType,
  GymSessionRecord,
  GymSetLog,
  GymTier,
} from './types'

export interface LiveGymLoggerProps {
  gymExercises?: GymExercise[]
  gymSessions?: GymSessionRecord[]
  checkins?: Record<string, DailyCheckin>
  todayCheckin?: DailyCheckin
  gymSessionsThisWeek?: number
  saveGymSession?: (input: {
    startedAt: string
    entries: Array<{ exerciseId: string; sets: GymSetLog[] }>
    notes?: string
    date?: string
  }) => Promise<unknown>
  addCustomGymExercise?: (input: {
    name: string
    tier: GymTier
    metricType: GymMetricType
    affectedZones: BodyZone[]
    defaultRestSec?: number
  }) => Promise<GymExercise>
  workoutsFile?: WorkoutsFile
  onCompleteWorkoutRoutine?: (split: WorkoutSplit, splitIdx: number) => void | Promise<void>
  onSwitchWorkoutSplit?: (nextIdx: number) => void
  onOpenWorkouts?: () => void
}

export function LiveGymLogger({
  gymSessionsThisWeek = 0,
  saveGymSession,
  workoutsFile,
  onCompleteWorkoutRoutine,
  onSwitchWorkoutSplit,
  onOpenWorkouts,
}: LiveGymLoggerProps) {
  const todayIso = toLocalIsoDate()
  const [busy, setBusy] = useState(false)
  const [statusMsg, setStatusMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  const splits = workoutsFile?.splits ?? []
  const sessions = workoutsFile?.sessions ?? []
  const { split: activeSplit, splitIndex: activeSplitIndex } = useMemo(
    () =>
      workoutsFile
        ? resolveTodaySplit(workoutsFile)
        : { split: null, splitIndex: -1 },
    [workoutsFile],
  )

  const exercises = useMemo(
    () => (activeSplit ? normalizeRoutineExercises(activeSplit) : []),
    [activeSplit],
  )

  const doneToday = useMemo(() => {
    if (!activeSplit) return false
    const activeNameLower = activeSplit.name.trim().toLowerCase()
    return sessions.some((session) => {
      if (session.date !== todayIso) return false
      if (session.splitId && session.splitId === activeSplit.id) return true
      return session.title.trim().toLowerCase() === activeNameLower
    })
  }, [activeSplit, sessions, todayIso])

  const handleComplete = async (): Promise<void> => {
    if (busy) return
    setBusy(true)
    setStatusMsg('')
    setErrorMsg('')
    try {
      if (activeSplit && onCompleteWorkoutRoutine) {
        await onCompleteWorkoutRoutine(activeSplit, activeSplitIndex)
        setStatusMsg(`${activeSplit.name} marked done.`)
        return
      }
      if (saveGymSession) {
        await saveGymSession({
          startedAt: new Date().toISOString(),
          entries: [],
          notes: activeSplit ? activeSplit.name : 'Gym session',
          date: todayIso,
        })
        setStatusMsg(
          activeSplit ? `${activeSplit.name} marked done.` : 'Session marked done.',
        )
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not record session.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stats-subview">
      <article className="stats-panel stats-panel--featured">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">Today&apos;s Workout</h2>
          </div>
          <div className="stats-panel__head-right">
            <span className="stats-pill">
              {gymSessionsThisWeek} this week
            </span>
            {onOpenWorkouts && (
              <button
                type="button"
                className="stats-btn stats-btn--ghost"
                onClick={onOpenWorkouts}
              >
                Open Workouts →
              </button>
            )}
          </div>
        </div>

        <div className="stats-panel__body">
          {!activeSplit ? (
            <div className="stats-session-strip">
              <p className="stats-label">
                No routines set up yet. Open Workouts to build your rotation with Symmetry.
              </p>
              <div className="stats-session-save-row">
                {saveGymSession && (
                  <button
                    type="button"
                    className="stats-btn stats-btn--accent"
                    disabled={busy}
                    onClick={() => void handleComplete()}
                  >
                    {busy ? 'Saving…' : 'Mark session done ✓'}
                  </button>
                )}
                {onOpenWorkouts && (
                  <button
                    type="button"
                    className="stats-btn"
                    onClick={onOpenWorkouts}
                  >
                    Open Workouts →
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="wk-stats-card-body">
              <div className="wk-stats-card-top">
                <div className="wk-stats-card-heading">
                  <span className="wk-eyebrow">Up next in rotation</span>
                  <h3 className="wk-stats-routine-name">{activeSplit.name}</h3>
                </div>

                {splits.length > 1 && onSwitchWorkoutSplit && (
                  <div className="wk-stats-switch-pills" role="group" aria-label="Switch routine">
                    {splits.map((split, idx) => {
                      const active = idx === activeSplitIndex
                      return (
                        <button
                          key={split.id}
                          type="button"
                          className={`stats-btn${active ? ' stats-btn--accent' : ' stats-btn--ghost'}`}
                          aria-pressed={active}
                          onClick={() => onSwitchWorkoutSplit(idx)}
                        >
                          {split.name}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>

              {exercises.length > 0 && (
                <ul className="wk-stats-preview-list" aria-label="Routine exercises">
                  {exercises.map((ex) => (
                    <li key={ex.id} className="wk-stats-preview-item">
                      <span className="wk-stats-preview-name">{ex.name}</span>
                      {ex.note && (
                        <span className="wk-stats-preview-note">{ex.note}</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              <div className="wk-stats-card-actions">
                <button
                  type="button"
                  className={`wk-cta-btn wk-cta-btn--compact${doneToday ? ' is-done' : ''}`}
                  disabled={busy}
                  onClick={() => void handleComplete()}
                >
                  {busy
                    ? 'Saving…'
                    : doneToday
                      ? 'Done today ✓'
                      : 'Mark session done ✓'}
                </button>
              </div>
            </div>
          )}

          {statusMsg && <div className="stats-preview-bar">{statusMsg}</div>}
          {errorMsg && <div className="stats-preview-bar is-neg">{errorMsg}</div>}
        </div>
      </article>
    </div>
  )
}
