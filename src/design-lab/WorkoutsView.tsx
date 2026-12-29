import { useEffect, useMemo, useState } from 'react'
import { HoldToConfirmButton } from '../components/MotionPrimitives'
import { uid } from '../lib/dates'
import type {
  WorkoutRoutineExercise,
  WorkoutSplit,
  WorkoutsFile,
} from '../types'
import './personal.css'

const SHORT_DATE_FMT = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
})

function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-')
  const [yStr, mStr, dStr] = parts
  if (!yStr || !mStr || !dStr) return isoDate
  const year = Number.parseInt(yStr, 10)
  const month = Number.parseInt(mStr, 10)
  const day = Number.parseInt(dStr, 10)
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return isoDate
  }
  return SHORT_DATE_FMT.format(new Date(year, month - 1, day))
}

function slugPart(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function normalizeRoutineExercises(split: WorkoutSplit): WorkoutRoutineExercise[] {
  if (Array.isArray(split.routineExercises)) {
    return split.routineExercises
      .map((ex, idx) => ({
        id: ex.id || `${split.id}-ex-${idx}-${slugPart(ex.name) || 'item'}`,
        name: ex.name,
        ...(ex.note && ex.note.trim() ? { note: ex.note.trim() } : {}),
      }))
      .filter((ex) => ex.name.trim().length > 0)
  }

  return (split.exercises ?? [])
    .map((rawName, idx) => {
      const name = rawName.trim()
      if (!name) return null
      return {
        id: `${split.id}-ex-${idx}-${slugPart(name) || 'item'}`,
        name,
      }
    })
    .filter((ex): ex is WorkoutRoutineExercise => ex !== null)
}

export function resolveTodaySplit(workoutsFile: WorkoutsFile): {
  split: WorkoutSplit | null
  splitIndex: number
} {
  const splits = workoutsFile.splits ?? []
  if (splits.length === 0) {
    return { split: null, splitIndex: -1 }
  }
  const rawIndex =
    typeof workoutsFile.nextSplitIndex === 'number' && Number.isFinite(workoutsFile.nextSplitIndex)
      ? Math.trunc(workoutsFile.nextSplitIndex)
      : 0
  const splitIndex = ((rawIndex % splits.length) + splits.length) % splits.length
  return {
    split: splits[splitIndex] ?? null,
    splitIndex,
  }
}

export interface WorkoutsViewProps {
  workoutsFile: WorkoutsFile
  onUpdateWorkouts: (updater: WorkoutsFile | ((prev: WorkoutsFile) => WorkoutsFile)) => void
  onCompleteRoutine: (split: WorkoutSplit, splitIdx: number) => void | Promise<void>
  onSwitchSplit?: (nextIdx: number) => void
  todayIso: string
}

interface DraftExercise {
  id: string
  name: string
  note: string
}

interface DraftSplit {
  id: string
  name: string
  days: number[]
  exercises: DraftExercise[]
}

function splitToDraft(split: WorkoutSplit): DraftSplit {
  return {
    id: split.id,
    name: split.name,
    days: Array.isArray(split.days) ? split.days : [],
    exercises: normalizeRoutineExercises(split).map((ex) => ({
      id: ex.id,
      name: ex.name,
      note: ex.note ?? '',
    })),
  }
}

function moveItem<T>(list: T[], fromIdx: number, toIdx: number): T[] {
  if (toIdx < 0 || toIdx >= list.length || fromIdx === toIdx) return list
  const next = list.slice()
  const [moved] = next.splice(fromIdx, 1)
  if (moved === undefined) return list
  next.splice(toIdx, 0, moved)
  return next
}

export function WorkoutsView({
  workoutsFile,
  onUpdateWorkouts,
  onCompleteRoutine,
  onSwitchSplit,
  todayIso,
}: WorkoutsViewProps) {
  const [completing, setCompleting] = useState(false)
  const [historyEditMode, setHistoryEditMode] = useState(false)

  // Routine editor modal state
  const [editorOpen, setEditorOpen] = useState(false)
  const [draftSplits, setDraftSplits] = useState<DraftSplit[]>([])
  const [editorError, setEditorError] = useState('')
  const [newRoutineName, setNewRoutineName] = useState('')
  const [activeDraftSplitId, setActiveDraftSplitId] = useState<string | null>(null)

  const splits = workoutsFile.splits ?? []
  const sessions = workoutsFile.sessions ?? []
  const { split: activeSplit, splitIndex: activeSplitIndex } = useMemo(
    () => resolveTodaySplit(workoutsFile),
    [workoutsFile],
  )

  const activeExercises = useMemo(
    () => (activeSplit ? normalizeRoutineExercises(activeSplit) : []),
    [activeSplit],
  )

  const todayCheckedMap = workoutsFile.checkedExercisesByDate?.[todayIso] ?? {}

  const doneTodayForActive = useMemo(() => {
    if (!activeSplit) return false
    const activeNameLower = activeSplit.name.trim().toLowerCase()
    return sessions.some((session) => {
      if (session.date !== todayIso) return false
      if (session.splitId && session.splitId === activeSplit.id) return true
      return session.title.trim().toLowerCase() === activeNameLower
    })
  }, [activeSplit, sessions, todayIso])

  const monthKey = todayIso.slice(0, 7)

  const monthSessionsCount = useMemo(
    () => sessions.filter((s) => s.date.startsWith(monthKey)).length,
    [sessions, monthKey],
  )

  const recentSessions = useMemo(() => {
    return sessions
      .map((session, idx) => ({ session, idx }))
      .sort((a, b) => b.session.date.localeCompare(a.session.date) || b.idx - a.idx)
      .map((item) => item.session)
  }, [sessions])

  const openEditor = (): void => {
    const initial = splits.map(splitToDraft)
    setDraftSplits(initial)
    setActiveDraftSplitId(activeSplit?.id ?? initial[0]?.id ?? null)
    setNewRoutineName('')
    setEditorError('')
    setEditorOpen(true)
  }

  const closeEditor = (): void => {
    setEditorOpen(false)
    setEditorError('')
  }

  useEffect(() => {
    if (!editorOpen) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeEditor()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [editorOpen])

  const handleSwitchRoutine = (nextIdx: number): void => {
    if (nextIdx < 0 || nextIdx >= splits.length) return
    if (onSwitchSplit) {
      onSwitchSplit(nextIdx)
      return
    }
    onUpdateWorkouts((prev) => ({
      ...prev,
      nextSplitIndex: nextIdx,
    }))
  }

  const handleToggleExerciseCheck = (exerciseId: string): void => {
    onUpdateWorkouts((prev) => {
      const byDate = prev.checkedExercisesByDate ?? {}
      const dayMap = { ...(byDate[todayIso] ?? {}) }
      if (dayMap[exerciseId]) {
        delete dayMap[exerciseId]
      } else {
        dayMap[exerciseId] = true
      }
      return {
        ...prev,
        checkedExercisesByDate: {
          ...byDate,
          [todayIso]: dayMap,
        },
      }
    })
  }

  const handleComplete = async (): Promise<void> => {
    if (!activeSplit || completing) return
    setCompleting(true)
    try {
      await onCompleteRoutine(activeSplit, activeSplitIndex)
    } finally {
      setCompleting(false)
    }
  }

  const handleDeleteSession = (sessionId: string): void => {
    onUpdateWorkouts((prev) => ({
      ...prev,
      sessions: prev.sessions.filter((s) => s.id !== sessionId),
    }))
  }

  // ── Draft routine editor helpers ────────────────────────────────────────
  const handleAddDraftSplit = (): void => {
    const trimmed = newRoutineName.trim()
    if (!trimmed) {
      setEditorError('Enter a routine name first.')
      return
    }
    const created: DraftSplit = {
      id: uid(),
      name: trimmed,
      days: [],
      exercises: [],
    }
    setDraftSplits((prev) => [...prev, created])
    setActiveDraftSplitId(created.id)
    setNewRoutineName('')
    setEditorError('')
  }

  const handleRenameDraftSplit = (splitId: string, name: string): void => {
    setDraftSplits((prev) =>
      prev.map((split) => (split.id === splitId ? { ...split, name } : split)),
    )
    if (editorError) setEditorError('')
  }

  const handleMoveDraftSplit = (splitId: string, delta: number): void => {
    setDraftSplits((prev) => {
      const idx = prev.findIndex((s) => s.id === splitId)
      if (idx === -1) return prev
      return moveItem(prev, idx, idx + delta)
    })
  }

  const handleDeleteDraftSplit = (splitId: string): void => {
    setDraftSplits((prev) => {
      const next = prev.filter((s) => s.id !== splitId)
      if (activeDraftSplitId === splitId) {
        setActiveDraftSplitId(next[0]?.id ?? null)
      }
      return next
    })
  }

  const handleAddDraftExercise = (splitId: string): void => {
    const newEx: DraftExercise = {
      id: `${splitId}-ex-${uid()}`,
      name: '',
      note: '',
    }
    setDraftSplits((prev) =>
      prev.map((split) =>
        split.id === splitId
          ? { ...split, exercises: [...split.exercises, newEx] }
          : split,
      ),
    )
  }

  const handleUpdateDraftExercise = (
    splitId: string,
    exerciseId: string,
    field: 'name' | 'note',
    value: string,
  ): void => {
    setDraftSplits((prev) =>
      prev.map((split) =>
        split.id === splitId
          ? {
              ...split,
              exercises: split.exercises.map((ex) =>
                ex.id === exerciseId ? { ...ex, [field]: value } : ex,
              ),
            }
          : split,
      ),
    )
    if (editorError) setEditorError('')
  }

  const handleMoveDraftExercise = (
    splitId: string,
    exerciseId: string,
    delta: number,
  ): void => {
    setDraftSplits((prev) =>
      prev.map((split) => {
        if (split.id !== splitId) return split
        const idx = split.exercises.findIndex((ex) => ex.id === exerciseId)
        if (idx === -1) return split
        return {
          ...split,
          exercises: moveItem(split.exercises, idx, idx + delta),
        }
      }),
    )
  }

  const handleDeleteDraftExercise = (splitId: string, exerciseId: string): void => {
    setDraftSplits((prev) =>
      prev.map((split) =>
        split.id === splitId
          ? {
              ...split,
              exercises: split.exercises.filter((ex) => ex.id !== exerciseId),
            }
          : split,
      ),
    )
  }

  const handleSaveEditor = (): void => {
    const cleanedSplits: WorkoutSplit[] = []
    for (const draft of draftSplits) {
      const name = draft.name.trim()
      if (!name) {
        setEditorError('Every routine needs a name.')
        return
      }
      const routineExercises: WorkoutRoutineExercise[] = draft.exercises
        .map((ex) => ({
          id: ex.id || `${draft.id}-ex-${uid()}`,
          name: ex.name.trim(),
          ...(ex.note.trim() ? { note: ex.note.trim() } : {}),
        }))
        .filter((ex) => ex.name.length > 0)

      cleanedSplits.push({
        id: draft.id,
        name,
        days: draft.days,
        exercises: routineExercises.map((ex) => ex.name),
        routineExercises,
      })
    }

    onUpdateWorkouts((prev) => {
      let nextSplitIndex = prev.nextSplitIndex ?? 0
      if (cleanedSplits.length === 0) {
        nextSplitIndex = 0
      } else if (activeSplit) {
        const preservedIdx = cleanedSplits.findIndex((s) => s.id === activeSplit.id)
        nextSplitIndex =
          preservedIdx >= 0
            ? preservedIdx
            : ((nextSplitIndex % cleanedSplits.length) + cleanedSplits.length) %
              cleanedSplits.length
      } else {
        nextSplitIndex = 0
      }

      return {
        ...prev,
        splits: cleanedSplits,
        nextSplitIndex,
      }
    })
    closeEditor()
  }

  const selectedDraftSplit =
    draftSplits.find((s) => s.id === activeDraftSplitId) ?? draftSplits[0] ?? null

  const checkedCount = activeExercises.reduce(
    (count, ex) => count + (todayCheckedMap[ex.id] ? 1 : 0),
    0,
  )

  return (
    <div className="wk-shell">
      {splits.length === 0 || !activeSplit ? (
        <section className="wk-empty-card">
          <span className="wk-eyebrow">Up next in rotation</span>
          <h2 className="wk-empty-title">No routines yet</h2>
          <p className="wk-empty-sub">
            Create a simple list of routines to rotate through with Symmetry.
          </p>
          <button type="button" className="wk-cta-btn" onClick={openEditor}>
            + Create first routine
          </button>
        </section>
      ) : (
        <>
          {/* Hero — Today's Workout */}
          <section className="wk-hero" aria-label="Today's Workout">
            <div className="wk-hero__top">
              <div className="wk-hero__identity">
                <span className="wk-eyebrow">Up next in rotation</span>
                <h2 className="wk-hero__title">{activeSplit.name}</h2>
              </div>

              <div className="wk-hero__controls">
                {splits.length > 1 && (
                  <label className="wk-switch-pill">
                    <span className="wk-switch-pill__label">Switch routine</span>
                    <select
                      className="wk-switch-pill__select"
                      value={activeSplitIndex}
                      onChange={(e) => handleSwitchRoutine(Number(e.target.value))}
                      aria-label="Switch routine"
                    >
                      {splits.map((split, idx) => (
                        <option key={split.id} value={idx}>
                          {split.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <button
                  type="button"
                  className="wk-ghost-btn"
                  onClick={openEditor}
                >
                  Edit routines
                </button>
              </div>
            </div>

            <div className="wk-hero__actions">
              <button
                type="button"
                className={`wk-cta-btn${doneTodayForActive ? ' is-done' : ''}`}
                onClick={() => void handleComplete()}
                disabled={completing}
              >
                {completing
                  ? 'Saving…'
                  : doneTodayForActive
                    ? 'Done today ✓'
                    : 'Mark session done ✓'}
              </button>
            </div>
          </section>

          {/* Exercise List for Symmetry */}
          <section className="wk-checklist-card" aria-label="Routine checklist">
            <div className="wk-section-head">
              <h3 className="wk-section-title">Exercises</h3>
              {activeExercises.length > 0 && (
                <span className="wk-section-meta">
                  {checkedCount}/{activeExercises.length}
                </span>
              )}
            </div>

            {activeExercises.length === 0 ? (
              <div className="wk-inline-empty">
                <span>No exercises in {activeSplit.name} yet.</span>
                <button type="button" className="wk-ghost-btn" onClick={openEditor}>
                  Edit routines
                </button>
              </div>
            ) : (
              <ul className="wk-exercise-list">
                {activeExercises.map((ex) => {
                  const isChecked = Boolean(todayCheckedMap[ex.id])
                  return (
                    <li key={ex.id} className="wk-exercise-item">
                      <button
                        type="button"
                        className={`wk-exercise-row${isChecked ? ' is-checked' : ''}`}
                        onClick={() => handleToggleExerciseCheck(ex.id)}
                        aria-pressed={isChecked}
                      >
                        <span className="wk-check-circle" aria-hidden="true">
                          {isChecked ? '✓' : ''}
                        </span>
                        <span className="wk-exercise-copy">
                          <span className="wk-exercise-name">{ex.name}</span>
                          {ex.note && (
                            <span className="wk-exercise-note">{ex.note}</span>
                          )}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </>
      )}

      {/* Compact History */}
      <section className="wk-history-card" aria-label="Workout history">
        <div className="wk-section-head">
          <div className="wk-history-head__left">
            <h3 className="wk-section-title">History</h3>
            <span className="wk-section-meta">
              {monthSessionsCount} {monthSessionsCount === 1 ? 'session' : 'sessions'} this month
            </span>
          </div>

          {recentSessions.length > 0 && (
            <button
              type="button"
              className={`dlab-edit-toggle${historyEditMode ? ' is-active' : ''}`}
              onClick={() => setHistoryEditMode((v) => !v)}
              aria-pressed={historyEditMode}
            >
              {historyEditMode ? 'Done' : 'Edit'}
            </button>
          )}
        </div>

        {recentSessions.length === 0 ? (
          <p className="wk-history-empty">No sessions logged yet.</p>
        ) : (
          <ul className="wk-history-list">
            {recentSessions.map((session) => (
              <li key={session.id} className="wk-history-row">
                <span className="wk-history-row__text">
                  <span className="wk-history-row__date">
                    {formatShortDate(session.date)}
                  </span>
                  <span className="wk-history-row__sep" aria-hidden="true">
                    ·
                  </span>
                  <span className="wk-history-row__title">{session.title}</span>
                </span>

                {historyEditMode && (
                  <HoldToConfirmButton
                    compact
                    holdMs={750}
                    label="Delete"
                    holdingLabel="Hold…"
                    ariaLabel={`Hold to delete ${session.title} on ${session.date}`}
                    onConfirm={() => handleDeleteSession(session.id)}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Edit Routines Modal */}
      {editorOpen && (
        <div
          className="personal-modal-backdrop dos-backdrop-enter"
          role="dialog"
          aria-modal="true"
          aria-label="Edit routines"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeEditor()
          }}
        >
          <div className="wk-modal dos-modal-enter">
            <div className="wk-modal__head">
              <h3 className="wk-modal__title">Edit routines</h3>
              <button
                type="button"
                className="personal-modal__close"
                onClick={closeEditor}
                aria-label="Close modal"
              >
                ×
              </button>
            </div>

            <div className="wk-modal__body">
              {/* Add new routine bar */}
              <div className="wk-add-routine-row">
                <input
                  type="text"
                  className="personal-modal__input wk-input-tall"
                  placeholder="New routine name (e.g. Push)"
                  value={newRoutineName}
                  onChange={(e) => {
                    setNewRoutineName(e.target.value)
                    if (editorError) setEditorError('')
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      handleAddDraftSplit()
                    }
                  }}
                  aria-label="New routine name"
                />
                <button
                  type="button"
                  className="wk-ghost-btn wk-ghost-btn--tall"
                  onClick={handleAddDraftSplit}
                >
                  + Add
                </button>
              </div>

              {draftSplits.length === 0 ? (
                <p className="wk-modal-empty">
                  Add your first routine above to build your rotation.
                </p>
              ) : (
                <>
                  {/* Routine list / selector with reorder + hold-delete */}
                  <div className="wk-draft-splits" role="tablist" aria-label="Routines">
                    {draftSplits.map((split, idx) => {
                      const isSelected = selectedDraftSplit?.id === split.id
                      return (
                        <div
                          key={split.id}
                          className={`wk-draft-split-row${isSelected ? ' is-selected' : ''}`}
                        >
                          <button
                            type="button"
                            role="tab"
                            aria-selected={isSelected}
                            className="wk-draft-split-select"
                            onClick={() => setActiveDraftSplitId(split.id)}
                          >
                            <span className="wk-draft-split-name">
                              {split.name || 'Untitled'}
                            </span>
                            <span className="wk-draft-split-count">
                              {split.exercises.length}
                            </span>
                          </button>

                          <div className="wk-reorder-actions">
                            <button
                              type="button"
                              className="wk-icon-btn"
                              onClick={() => handleMoveDraftSplit(split.id, -1)}
                              disabled={idx === 0}
                              aria-label={`Move ${split.name || 'routine'} up`}
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              className="wk-icon-btn"
                              onClick={() => handleMoveDraftSplit(split.id, 1)}
                              disabled={idx === draftSplits.length - 1}
                              aria-label={`Move ${split.name || 'routine'} down`}
                            >
                              ↓
                            </button>
                            <HoldToConfirmButton
                              compact
                              holdMs={750}
                              label="Delete"
                              holdingLabel="Hold…"
                              ariaLabel={`Hold to delete routine ${split.name || 'untitled'}`}
                              onConfirm={() => handleDeleteDraftSplit(split.id)}
                            />
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  {/* Active routine editor */}
                  {selectedDraftSplit && (
                    <div className="wk-draft-editor">
                      <label className="personal-modal__field">
                        <span className="personal-modal__label">Routine name</span>
                        <input
                          type="text"
                          className="personal-modal__input wk-input-tall"
                          value={selectedDraftSplit.name}
                          onChange={(e) =>
                            handleRenameDraftSplit(selectedDraftSplit.id, e.target.value)
                          }
                          placeholder="e.g. Pull"
                        />
                      </label>

                      <div className="wk-draft-exercises">
                        <div className="wk-draft-exercises__head">
                          <span className="personal-modal__label">Exercises</span>
                          <button
                            type="button"
                            className="wk-ghost-btn"
                            onClick={() => handleAddDraftExercise(selectedDraftSplit.id)}
                          >
                            + Add exercise
                          </button>
                        </div>

                        {selectedDraftSplit.exercises.length === 0 ? (
                          <p className="wk-modal-empty">
                            No exercises yet. Tap + Add exercise.
                          </p>
                        ) : (
                          <div className="wk-draft-exercise-list">
                            {selectedDraftSplit.exercises.map((ex, idx) => (
                              <div key={ex.id} className="wk-draft-exercise-row">
                                <div className="wk-draft-exercise-inputs">
                                  <input
                                    type="text"
                                    className="personal-modal__input wk-input-tall"
                                    placeholder="Exercise name"
                                    value={ex.name}
                                    onChange={(e) =>
                                      handleUpdateDraftExercise(
                                        selectedDraftSplit.id,
                                        ex.id,
                                        'name',
                                        e.target.value,
                                      )
                                    }
                                    aria-label="Exercise name"
                                  />
                                  <input
                                    type="text"
                                    className="personal-modal__input wk-input-tall"
                                    placeholder="Short note (optional)"
                                    value={ex.note}
                                    onChange={(e) =>
                                      handleUpdateDraftExercise(
                                        selectedDraftSplit.id,
                                        ex.id,
                                        'note',
                                        e.target.value,
                                      )
                                    }
                                    aria-label="Short note"
                                  />
                                </div>

                                <div className="wk-reorder-actions">
                                  <button
                                    type="button"
                                    className="wk-icon-btn"
                                    onClick={() =>
                                      handleMoveDraftExercise(
                                        selectedDraftSplit.id,
                                        ex.id,
                                        -1,
                                      )
                                    }
                                    disabled={idx === 0}
                                    aria-label={`Move ${ex.name || 'exercise'} up`}
                                  >
                                    ↑
                                  </button>
                                  <button
                                    type="button"
                                    className="wk-icon-btn"
                                    onClick={() =>
                                      handleMoveDraftExercise(
                                        selectedDraftSplit.id,
                                        ex.id,
                                        1,
                                      )
                                    }
                                    disabled={
                                      idx === selectedDraftSplit.exercises.length - 1
                                    }
                                    aria-label={`Move ${ex.name || 'exercise'} down`}
                                  >
                                    ↓
                                  </button>
                                  <button
                                    type="button"
                                    className="wk-icon-btn wk-icon-btn--del"
                                    onClick={() =>
                                      handleDeleteDraftExercise(
                                        selectedDraftSplit.id,
                                        ex.id,
                                      )
                                    }
                                    aria-label={`Remove ${ex.name || 'exercise'}`}
                                  >
                                    ×
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}

              {editorError && <p className="dlab-inline-error">{editorError}</p>}
            </div>

            <div className="wk-modal__footer">
              <button
                type="button"
                className="wk-ghost-btn wk-ghost-btn--tall"
                onClick={closeEditor}
              >
                Cancel
              </button>
              <button
                type="button"
                className="wk-cta-btn wk-cta-btn--compact"
                onClick={handleSaveEditor}
              >
                Save routines
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
