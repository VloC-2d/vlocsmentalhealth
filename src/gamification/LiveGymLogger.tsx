import { useMemo, useState } from 'react'
import {
  formatExerciseDosage,
  resolveEffectiveExercise,
  type SesionRutina,
} from '../design-lab/gymV3Engine'
import {
  normalizeRoutineExercises,
  resolveTodaySplit,
} from '../design-lab/workoutsAdapter'
import type { UseGymV3Result } from '../lib/useGymV3'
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
  gymV3?: UseGymV3Result
  onCompleteGymV3Session?: (sesion: SesionRutina, dateIso: string) => void | Promise<void>
  workoutsFile?: WorkoutsFile
  onCompleteWorkoutRoutine?: (split: WorkoutSplit, splitIdx: number) => void | Promise<void>
  onSwitchWorkoutSplit?: (nextIdx: number) => void
  onOpenWorkouts?: () => void
}

export function LiveGymLogger({
  gymSessionsThisWeek = 0,
  saveGymSession,
  gymV3,
  onCompleteGymV3Session,
  workoutsFile,
  onCompleteWorkoutRoutine,
  onSwitchWorkoutSplit,
  onOpenWorkouts,
}: LiveGymLoggerProps) {
  const todayIso = toLocalIsoDate()
  const [busy, setBusy] = useState(false)
  const [statusMsg, setStatusMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  // ── Legacy fallback data (used only when gymV3 is not provided) ──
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

  const legacyDoneToday = useMemo(() => {
    if (!activeSplit) return false
    const activeNameLower = activeSplit.name.trim().toLowerCase()
    return sessions.some((session) => {
      if (session.date !== todayIso) return false
      if (session.splitId && session.splitId === activeSplit.id) return true
      return session.title.trim().toLowerCase() === activeNameLower
    })
  }, [activeSplit, sessions, todayIso])

  const handleLegacyComplete = async (): Promise<void> => {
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

  // ── Synced Gym v3.0 Card ──
  if (gymV3 && !gymV3.loading && gymV3.resolved) {
    const { resolved, catalog, state, sessions: v3Sessions } = gymV3
    const { rutina, allowedSessions, activeSession, statusKind, periodizationInfo, nextSession } =
      resolved
    const isDeload = Boolean(periodizationInfo?.isDeload)
    const v3DoneToday = Boolean(
      activeSession &&
        v3Sessions.some(
          (s) =>
            s.fecha === todayIso &&
            s.rutina_id === rutina.id &&
            s.sesion_id === activeSession.id,
        ),
    )

    const handleCompleteV3 = async (): Promise<void> => {
      if (!activeSession || busy) return
      setBusy(true)
      setStatusMsg('')
      setErrorMsg('')
      try {
        if (onCompleteGymV3Session) {
          await onCompleteGymV3Session(activeSession, todayIso)
        } else {
          await gymV3.completeSession(activeSession, todayIso)
        }
        setStatusMsg(`${activeSession.etiqueta_dia} · ${activeSession.titulo} marked done.`)
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not record session.')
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
              <span className="stats-pill">{`${gymSessionsThisWeek} this week`}</span>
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
            <div className="gv3-stats-body">
              <div className="gv3-stats-head">
                <div>
                  <span className="gv3-stats-routine">{rutina.titulo}</span>
                  <h3 className="gv3-stats-session-title">
                    {activeSession
                      ? `${activeSession.etiqueta_dia} · ${activeSession.titulo}`
                      : statusKind === 'rest'
                        ? 'Rest Day'
                        : 'Club Gymnastics Day'}
                  </h3>
                </div>

                <div className="gv3-stats-badges">
                  {periodizationInfo && (
                    <span className="gv3-pill">
                      {`Week ${periodizationInfo.week}/${periodizationInfo.totalWeeks}`}
                    </span>
                  )}
                  {isDeload && (
                    <span className="gv3-pill gv3-pill--amber">Deload · 50%</span>
                  )}
                  {statusKind === 'rest' && (
                    <span className="gv3-pill gv3-pill--status">Rest Day</span>
                  )}
                  {statusKind === 'gymnastics' && (
                    <span className="gv3-pill gv3-pill--status">Club Gymnastics</span>
                  )}
                </div>
              </div>

              {allowedSessions.length > 0 && (
                <div className="gv3-session-pills" role="tablist" aria-label="Switch session">
                  {allowedSessions.map((sesion) => {
                    const isSelected = activeSession?.id === sesion.id
                    return (
                      <button
                        key={sesion.id}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        className={`gv3-session-pill${isSelected ? ' is-active' : ''}`}
                        onClick={() => gymV3.selectSessionOverride(sesion.id)}
                      >
                        {sesion.etiqueta_dia}
                      </button>
                    )
                  })}
                </div>
              )}

              {activeSession ? (
                <>
                  <ul className="gv3-stats-list" aria-label="Session exercises">
                    {activeSession.ejercicios.map((item) => {
                      const itemKey = `${activeSession.id}:${item.orden}:${item.ejercicio_id}`
                      const useAlt = Boolean(state.alt_overrides[itemKey])
                      const res = resolveEffectiveExercise(catalog, item, useAlt)
                      const dosage = formatExerciseDosage(
                        res.series,
                        res.cantidad,
                        res.unidad,
                        isDeload,
                      )
                      return (
                        <li key={itemKey} className="gv3-stats-item">
                          <div className="gv3-stats-item__left">
                            <span className="gv3-order-badge">{item.orden}</span>
                            <span className="gv3-stats-item__name">
                              {res.exercise?.nombre ?? res.exerciseId}
                            </span>
                          </div>
                          <div className="gv3-stats-item__right">
                            {dosage.text && <span className="gv3-dosage">{dosage.text}</span>}
                            {res.unilateral && (
                              <span className="gv3-pill gv3-pill--unilateral">Unilateral</span>
                            )}
                          </div>
                        </li>
                      )
                    })}
                  </ul>

                  <div className="wk-stats-card-actions">
                    <button
                      type="button"
                      className={`gv3-cta-btn gv3-cta-btn--compact${v3DoneToday ? ' is-done' : ''}`}
                      disabled={busy}
                      onClick={() => void handleCompleteV3()}
                    >
                      {busy
                        ? 'Saving…'
                        : v3DoneToday
                          ? 'Done today ✓'
                          : `Mark ${activeSession.etiqueta_dia} done ✓`}
                    </button>
                    {onOpenWorkouts && (
                      <button
                        type="button"
                        className="gv3-ghost-btn"
                        onClick={onOpenWorkouts}
                      >
                        Open Workouts →
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <div className="wk-stats-card-actions">
                  <span className="gv3-status-next">
                    {nextSession
                      ? `Next: ${nextSession.etiqueta_dia} · ${nextSession.titulo}`
                      : 'Select a session pill above to preview.'}
                  </span>
                  {onOpenWorkouts && (
                    <button
                      type="button"
                      className="gv3-ghost-btn"
                      onClick={onOpenWorkouts}
                    >
                      Open Workouts →
                    </button>
                  )}
                </div>
              )}
            </div>

            {statusMsg && <div className="stats-preview-bar">{statusMsg}</div>}
            {errorMsg && <div className="stats-preview-bar is-neg">{errorMsg}</div>}
          </div>
        </article>
      </div>
    )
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
                    onClick={() => void handleLegacyComplete()}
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
                  className={`wk-cta-btn wk-cta-btn--compact${legacyDoneToday ? ' is-done' : ''}`}
                  disabled={busy}
                  onClick={() => void handleLegacyComplete()}
                >
                  {busy
                    ? 'Saving…'
                    : legacyDoneToday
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
