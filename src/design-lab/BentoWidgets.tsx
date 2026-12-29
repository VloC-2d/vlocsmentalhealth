import { type FormEvent, type InputHTMLAttributes, useEffect, useMemo, useRef, useState } from 'react'
import {
  addDays,
  isoWeekKey,
  monthTitle,
  toISODate,
  weekdayIndex,
} from '../lib/dates'
import type {
  Habit,
  HabitsFile,
  Task,
  TaskDraft,
  TaskPriority,
  TaskType,
} from '../types'
import { ModalPortal, useIsMobile } from '../components/ModalPortal'
import { HoldToConfirmButton, SmoothCollapse, useTransientFlag } from '../components/MotionPrimitives'
import './personal.css'

const HABIT_DAYS_SHORT = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const
const HABIT_DAYS_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const
const ALL_WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const
const WORKWEEK_DAYS = [0, 1, 2, 3, 4] as const
const MWF_DAYS = [0, 2, 4] as const

export function normalizeHabitDays(habit: Habit): number[] {
  if (!habit.days || habit.days.length === 0) {
    return [...ALL_WEEKDAYS]
  }
  const unique = Array.from(new Set(habit.days.filter((d) => d >= 0 && d <= 6))).sort((a, b) => a - b)
  return unique.length > 0 ? unique : [...ALL_WEEKDAYS]
}

function daysEqual(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false
  }
  return true
}

function computeScheduledStreak(log: HabitsFile['log'], habit: Habit, now: Date): number {
  const scheduled = new Set(normalizeHabitDays(habit))
  if (scheduled.size === 0) return 0

  let cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const todayWIdx = weekdayIndex(cursor)
  if (scheduled.has(todayWIdx)) {
    const todayChecked = Boolean(log[isoWeekKey(cursor)]?.[habit.id]?.[todayWIdx])
    if (!todayChecked) {
      cursor = addDays(cursor, -1)
    }
  }

  let streak = 0
  for (let i = 0; i < 365; i++) {
    const wIdx = weekdayIndex(cursor)
    if (!scheduled.has(wIdx)) {
      cursor = addDays(cursor, -1)
      continue
    }
    const checked = Boolean(log[isoWeekKey(cursor)]?.[habit.id]?.[wIdx])
    if (!checked) break
    streak += 1
    cursor = addDays(cursor, -1)
  }
  return streak
}

/* ── Quiet Progressive Disclosure Composers ─────────────────────────────────────────────── */

export const PRIORITY_LABEL: Record<TaskPriority, string> = {
  high: 'HIGH',
  mid: 'MID',
  low: 'LOW',
}

export const TASK_TYPE_LABEL: Record<TaskType, string> = {
  personal: 'PERSONAL',
  referee: 'REFEREE',
  class: 'CLASS',
  dayoff: 'DAY OFF',
}

const TASK_TYPE_OPTIONS: ReadonlyArray<TaskType> = ['personal', 'referee', 'class', 'dayoff']


export function cycleTaskPriority(p: TaskPriority): TaskPriority {
  if (p === 'mid') return 'high'
  if (p === 'high') return 'low'
  return 'mid'
}

/** Compact inline composer / editor (title, type, date, time, end, priority, subject, deadline). */
export function TaskComposer({
  subjects,
  defaultDate,
  onAdd,
  initial = null,
  onSave,
  onCancel,
  label = '+ Add task',
  autoOpen = false,
}: {
  subjects: string[]
  defaultDate: string
  onAdd?: (draft: TaskDraft) => void
  initial?: Task | null
  onSave?: (draft: TaskDraft) => void
  onCancel?: () => void
  label?: string
  autoOpen?: boolean
}) {
  const isEdit = Boolean(initial)
  const [open, setOpen] = useState(autoOpen)
  const [title, setTitle] = useState(initial?.title ?? '')
  const [type, setType] = useState<TaskType>(initial?.type ?? 'personal')
  const [date, setDate] = useState(initial?.date ?? defaultDate)
  const [time, setTime] = useState(initial?.time ?? '')
  const [endTime, setEndTime] = useState(initial?.endTime ?? '')
  const [priority, setPriority] = useState<TaskPriority>(initial?.priority ?? 'mid')
  const [subject, setSubject] = useState(initial?.subject ?? '')
  const [deadline, setDeadline] = useState(initial?.deadline ?? '')
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  const close = (): void => {
    if (isEdit) {
      onCancel?.()
      return
    }
    setTitle('')
    setType('personal')
    setTime('')
    setEndTime('')
    setPriority('mid')
    setSubject('')
    setDeadline('')
    setError('')
    setOpen(false)
  }

  if (!open) {
    return (
      <button type="button" className="dlab-inline-trigger" onClick={() => setOpen(true)}>
        {label}
      </button>
    )
  }

  return (
    <form
      className="dlab-inline-composer dlab-task-composer"
      onSubmit={(e) => {
        e.preventDefault()
        const trimmed = title.trim()
        if (!trimmed) {
          setError('Enter a task title.')
          inputRef.current?.focus()
          return
        }
        const draft: TaskDraft = {
          title: trimmed,
          type,
          date: date || defaultDate,
          time: time || undefined,
          endTime: endTime || undefined,
          priority,
          subject: type === 'class' ? subject || undefined : undefined,
          deadline: deadline || undefined,
        }
        if (isEdit) {
          onSave?.(draft)
        } else {
          onAdd?.(draft)
          close()
        }
      }}
    >
      <div className="dlab-inline-form dlab-inline-form--wrap">
        <input
          ref={inputRef}
          type="text"
          className="dlab-inline-input dlab-task-title-input"
          placeholder="Task title…"
          value={title}
          onChange={(e) => {
            setTitle(e.target.value)
            if (error) setError('')
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') close()
          }}
        />

        <span className="dlab-chip">
          <span className="dlab-chip-l">TYPE</span>
          <select
            className="dlab-inline-select"
            value={type}
            onChange={(e) => setType(e.target.value as TaskType)}
            aria-label="Task type"
          >
            {TASK_TYPE_OPTIONS.map((t) => (
              <option key={t} value={t}>
                {TASK_TYPE_LABEL[t]}
              </option>
            ))}
          </select>
        </span>

        <span className="dlab-chip">
          <span className="dlab-chip-l">DATE</span>
          <input
            type="date"
            className="dlab-inline-input dlab-chip-input dlab-chip-date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            aria-label="Task date"
          />
        </span>

        <span className="dlab-chip">
          <span className="dlab-chip-l">TIME</span>
          <input
            type="time"
            className="dlab-inline-input dlab-chip-input dlab-chip-time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            aria-label="Task start time"
          />
        </span>

        <span className="dlab-chip">
          <span className="dlab-chip-l">END</span>
          <input
            type="time"
            className="dlab-inline-input dlab-chip-input dlab-chip-time"
            value={endTime}
            onChange={(e) => setEndTime(e.target.value)}
            aria-label="Task end time"
          />
        </span>

        <button
          type="button"
          className={`dlab-pill-toggle dlab-task-prio is-${priority}`}
          onClick={() => setPriority((p) => cycleTaskPriority(p))}
          title="Priority — click to cycle"
        >
          {PRIORITY_LABEL[priority]}
        </button>

        {type === 'class' && (
          <span className="dlab-chip">
            <span className="dlab-chip-l">SUBJ</span>
            <select
              className="dlab-inline-select dlab-inline-select--wide"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              aria-label="Subject"
            >
              <option value="">—</option>
              {subjects.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </span>
        )}

        <span className="dlab-chip">
          <span className="dlab-chip-l">DUE</span>
          <input
            type="date"
            className="dlab-inline-input dlab-chip-input dlab-chip-date"
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
            aria-label="Deadline"
          />
        </span>

        <button type="submit" className="dlab-white-btn dlab-inline-submit">
          {isEdit ? 'Save' : 'Add'}
        </button>
        <button
          type="button"
          className="dlab-inline-cancel"
          onClick={close}
          aria-label={isEdit ? 'Cancel edit' : 'Cancel task'}
        >
          ×
        </button>
      </div>
      {error && <p className="dlab-inline-error">{error}</p>}
    </form>
  )
}


/* ── B. Habits 2-Column Bento View (Monthly Streak Grid + Weekly Pulse & Streaks) ───────── */

export interface HabitsBentoViewProps {
  habitsFile: HabitsFile
  now: Date
  weekKey: string
  weeklyHabitsPct: number
  onToggleHabit: (habitId: string, dayIdx: number) => void
  onToggleHabitForWeek: (habitId: string, targetWeekKey: string, dayIdx: number) => void
  onAddHabit: (name: string, days: number[]) => void
  onDeleteHabit: (habitId: string) => void
  onUpdateHabitDays: (habitId: string, days: number[]) => void
  onRenameHabit: (habitId: string, name: string) => void
}

export interface InlineDraftInputProps {
  value: string
  onCommit: (nextValue: string) => void
  validate?: (candidate: string) => boolean
  allowEmpty?: boolean
  trimOnCommit?: boolean
  className?: string
  placeholder?: string
  ariaLabel?: string
  inputMode?: InputHTMLAttributes<HTMLInputElement>['inputMode']
  list?: string
}

/** Controlled-draft inline input that commits on blur/Enter and reverts on Escape or invalid input. */
export function InlineDraftInput({
  value,
  onCommit,
  validate,
  allowEmpty = false,
  trimOnCommit = true,
  className = 'dlab-habit-name-input',
  placeholder,
  ariaLabel,
  inputMode,
  list,
}: InlineDraftInputProps) {
  const [draft, setDraft] = useState(value)
  const cancelledRef = useRef(false)

  useEffect(() => {
    setDraft(value)
  }, [value])

  const commit = (): void => {
    if (cancelledRef.current) {
      cancelledRef.current = false
      setDraft(value)
      return
    }
    const candidate = trimOnCommit ? draft.trim() : draft
    if (!allowEmpty && !candidate.trim()) {
      setDraft(value)
      return
    }
    if (validate && !validate(candidate)) {
      setDraft(value)
      return
    }
    if (candidate !== value) {
      onCommit(candidate)
    } else if (draft !== value) {
      setDraft(value)
    }
  }

  return (
    <input
      type="text"
      className={className}
      value={draft}
      aria-label={ariaLabel}
      placeholder={placeholder}
      inputMode={inputMode}
      list={list}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          e.currentTarget.blur()
        } else if (e.key === 'Escape') {
          cancelledRef.current = true
          setDraft(value)
          e.currentTarget.blur()
        }
      }}
    />
  )
}

function HabitNameInlineInput({
  name,
  onRename,
}: {
  name: string
  onRename: (nextName: string) => void
}) {
  return (
    <InlineDraftInput
      value={name}
      onCommit={onRename}
      className="dlab-habit-name-input"
      ariaLabel={`Rename habit ${name}`}
      placeholder="Habit name…"
    />
  )
}

export function HabitsBentoView({
  habitsFile,
  now,
  weekKey,
  weeklyHabitsPct,
  onToggleHabit,
  onToggleHabitForWeek,
  onAddHabit,
  onDeleteHabit,
  onUpdateHabitDays,
  onRenameHabit,
}: HabitsBentoViewProps) {
  const isMobile = useIsMobile()
  const [selectedHabitId, setSelectedHabitId] = useState<string>('all')
  const [editMode, setEditMode] = useState(false)
  const [showFullMonth, setShowFullMonth] = useState(false)
  const [pulsedHabitKey, setPulsedHabitKey] = useState<string | null>(null)
  const [habitPulse, triggerHabitPulse] = useTransientFlag(260)

  // New habit modal state
  const [newHabitOpen, setNewHabitOpen] = useState(false)
  const [newHabitName, setNewHabitName] = useState('')
  const [newHabitDays, setNewHabitDays] = useState<number[]>([...ALL_WEEKDAYS])
  const [newHabitError, setNewHabitError] = useState('')
  const newHabitNameRef = useRef<HTMLInputElement>(null)

  const closeNewHabitModal = (): void => {
    setNewHabitOpen(false)
    setNewHabitName('')
    setNewHabitDays([...ALL_WEEKDAYS])
    setNewHabitError('')
  }

  useEffect(() => {
    if (!newHabitOpen) return
    newHabitNameRef.current?.focus()
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        closeNewHabitModal()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [newHabitOpen])

  const toggleNewHabitDay = (dayIdx: number): void => {
    setNewHabitDays((prev) =>
      prev.includes(dayIdx)
        ? prev.length > 1
          ? prev.filter((d) => d !== dayIdx)
          : prev
        : [...prev, dayIdx].sort((a, b) => a - b),
    )
    if (newHabitError) setNewHabitError('')
  }

  const handleSubmitNewHabit = (e: FormEvent): void => {
    e.preventDefault()
    const trimmed = newHabitName.trim()
    if (!trimmed) {
      setNewHabitError('Enter a habit name.')
      newHabitNameRef.current?.focus()
      return
    }
    if (newHabitDays.length === 0) {
      setNewHabitError('Select at least one weekday.')
      return
    }
    onAddHabit(trimmed, newHabitDays)
    closeNewHabitModal()
  }

  const habits = habitsFile.habits
  const activeHabit =
    selectedHabitId === 'all' ? null : habits.find((h) => h.id === selectedHabitId) ?? null
  const effectiveFilterId = activeHabit ? activeHabit.id : 'all'
  const clickTargetHabit = activeHabit ?? habits[0] ?? null

  const year = now.getFullYear()
  const month = now.getMonth()
  const todayStr = toISODate(now)
  const todayWIdx = weekdayIndex(now)
  const monthHeading = monthTitle.format(new Date(year, month, 1))
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const leadingEmpty = weekdayIndex(new Date(year, month, 1))

  const habitDaysMap = useMemo(() => {
    const map = new Map<string, Set<number>>()
    for (const h of habits) {
      map.set(h.id, new Set(normalizeHabitDays(h)))
    }
    return map
  }, [habits])

  const monthCells = useMemo(() => {
    const cells: Array<{
      day: number
      iso: string
      wIdx: number
      targetWeekKey: string
      isToday: boolean
      isScheduled: boolean
      doneCount: number
      isDone: boolean
      isPartial: boolean
      toggleHabitId: string | null
      toggleHabitName: string | null
    }> = []

    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(year, month, day)
      const iso = toISODate(d)
      const wIdx = weekdayIndex(d)
      const targetWeekKey = isoWeekKey(d)
      const weekMap = habitsFile.log[targetWeekKey] ?? {}

      let scheduledForCell: Habit[] = []
      if (activeHabit) {
        if (habitDaysMap.get(activeHabit.id)?.has(wIdx)) {
          scheduledForCell = [activeHabit]
        }
      } else {
        scheduledForCell = habits.filter((h) => habitDaysMap.get(h.id)?.has(wIdx))
      }

      const isScheduled = scheduledForCell.length > 0
      let doneCount = 0
      if (isScheduled) {
        for (const h of scheduledForCell) {
          if (weekMap[h.id]?.[wIdx]) doneCount += 1
        }
      }

      const required = scheduledForCell.length
      const isDone = isScheduled && required > 0 && doneCount === required
      const isPartial =
        isScheduled && effectiveFilterId === 'all' && doneCount > 0 && doneCount < required

      const targetHabit = activeHabit
        ? isScheduled
          ? activeHabit
          : null
        : scheduledForCell.find((h) => h.id === clickTargetHabit?.id) ?? scheduledForCell[0] ?? null

      cells.push({
        day,
        iso,
        wIdx,
        targetWeekKey,
        isToday: iso === todayStr,
        isScheduled,
        doneCount,
        isDone,
        isPartial,
        toggleHabitId: targetHabit?.id ?? null,
        toggleHabitName: targetHabit?.name ?? null,
      })
    }

    return cells
  }, [
    daysInMonth,
    year,
    month,
    habits,
    habitsFile.log,
    activeHabit,
    habitDaysMap,
    effectiveFilterId,
    clickTargetHabit,
    todayStr,
  ])

  const weeklyBars = useMemo(() => {
    const weekMap = habitsFile.log[weekKey] ?? {}
    return HABIT_DAYS_SHORT.map((label, idx) => {
      const scheduled = habits.filter((h) => habitDaysMap.get(h.id)?.has(idx))
      if (scheduled.length === 0) {
        return { label, idx, pct: 0, done: 0, total: 0 }
      }
      let done = 0
      for (const h of scheduled) {
        if (weekMap[h.id]?.[idx]) done += 1
      }
      return {
        label,
        idx,
        done,
        total: scheduled.length,
        pct: Math.round((done / scheduled.length) * 100),
      }
    })
  }, [habits, habitDaysMap, habitsFile.log, weekKey])

  const toggleHabitScheduleDay = (habit: Habit, dayIdx: number): void => {
    const current = normalizeHabitDays(habit)
    if (current.includes(dayIdx)) {
      if (current.length <= 1) return
      onUpdateHabitDays(
        habit.id,
        current.filter((d) => d !== dayIdx),
      )
    } else {
      onUpdateHabitDays(habit.id, [...current, dayIdx].sort((a, b) => a - b))
    }
  }

  return (
    <div className="dlab-habits-bento">
      {/* Left Card — Monthly Streak Grid (1..31) */}
      <article className="dlab-surface-card dlab-habits-cal-card">
        <div className="dlab-surface-card__head">
          <div>
            <h2 className="dlab-surface-card__title">{monthHeading}</h2>
            <p className="dlab-muted-line">
              {activeHabit
                ? `Click scheduled days to toggle ${activeHabit.name}`
                : clickTargetHabit
                  ? `Click scheduled days to toggle (${clickTargetHabit.name} first on All)`
                  : 'Add a habit to begin 7-day scheduled tracking'}
            </p>
          </div>
          {isMobile && (
            <button
              type="button"
              className="habits-month-toggle"
              onClick={() => setShowFullMonth((prev) => !prev)}
              aria-expanded={showFullMonth}
            >
              {showFullMonth ? 'Hide full month ▴' : 'Show full month ▾'}
            </button>
          )}
          {!isMobile && habits.length > 0 && (
            <div className="dlab-habit-filters" role="group" aria-label="Habit filter">
              <button
                type="button"
                className={`dlab-filter-btn${effectiveFilterId === 'all' ? ' is-active' : ''}`}
                onClick={() => setSelectedHabitId('all')}
              >
                All
              </button>
              {habits.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  className={`dlab-filter-btn${effectiveFilterId === h.id ? ' is-active' : ''}`}
                  onClick={() => setSelectedHabitId(h.id)}
                >
                  {h.name}
                </button>
              ))}
            </div>
          )}
        </div>

        <SmoothCollapse open={!isMobile || showFullMonth}>
          {isMobile && habits.length > 0 && (
            <div className="dlab-habit-filters habits-month-filters-mobile" role="group" aria-label="Habit filter">
              <button
                type="button"
                className={`dlab-filter-btn${effectiveFilterId === 'all' ? ' is-active' : ''}`}
                onClick={() => setSelectedHabitId('all')}
              >
                All
              </button>
              {habits.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  className={`dlab-filter-btn${effectiveFilterId === h.id ? ' is-active' : ''}`}
                  onClick={() => setSelectedHabitId(h.id)}
                >
                  {h.name}
                </button>
              ))}
            </div>
          )}

          <div className="dlab-streak-grid">
          {HABIT_DAYS_SHORT.map((wd, idx) => (
            <div key={`${wd}-${idx}`} className="dlab-streak-wd">
              {wd}
            </div>
          ))}

          {Array.from({ length: leadingEmpty }).map((_, idx) => (
            <div key={`empty-${idx}`} className="dlab-streak-cell is-empty" aria-hidden="true" />
          ))}

          {monthCells.map((cell) => {
            const interactive = cell.isScheduled && cell.toggleHabitId !== null
            const classes = [
              'dlab-streak-cell',
              cell.isScheduled ? 'is-scheduled' : 'is-off',
              cell.isDone ? 'is-done' : '',
              cell.isPartial ? 'is-partial' : '',
              cell.isToday ? 'is-today' : '',
            ]
              .filter(Boolean)
              .join(' ')

            if (!interactive || !cell.toggleHabitId) {
              return (
                <div
                  key={cell.iso}
                  className={classes}
                  title={cell.isScheduled ? cell.iso : `${cell.iso} · Rest day`}
                >
                  <span>{cell.day}</span>
                </div>
              )
            }

            return (
              <button
                key={cell.iso}
                type="button"
                className={classes}
                onClick={() =>
                  onToggleHabitForWeek(cell.toggleHabitId!, cell.targetWeekKey, cell.wIdx)
                }
                title={`${cell.toggleHabitName} · ${cell.iso}`}
                aria-label={`Toggle ${cell.toggleHabitName} on ${cell.iso}`}
              >
                <span>{cell.day}</span>
                {cell.isToday && (cell.isDone || cell.isPartial) && (
                  <span className="dlab-streak-today-dot" aria-hidden="true" />
                )}
              </button>
            )
          })}
          </div>
        </SmoothCollapse>
      </article>

      {/* Right Card — Weekly Pulse & Habit Streaks */}
      <article className="dlab-surface-card dlab-habits-pulse-card">
        <div className="dlab-surface-card__head">
          <div>
            <span className="personal-habit-section-label">Weekly pulse</span>
            <div className="dlab-pulse-headline">{weeklyHabitsPct}%</div>
          </div>
          <span className="personal-habit-week-meta">Week {weekKey}</span>
        </div>

        <div className="dlab-capsule-chart dlab-capsule-chart--7" aria-label="Weekly habit completion">
          {weeklyBars.map((bar) => (
            <div key={bar.idx} className="dlab-capsule-col">
              <div className={`dlab-capsule-track${bar.total === 0 ? ' is-off' : ''}`}>
                {bar.pct > 0 && (
                  <div
                    className={`dlab-capsule-fill${bar.pct === 100 ? ' is-full' : ''}`}
                    style={{ height: `${bar.pct}%` }}
                    title={`${HABIT_DAYS_NAMES[bar.idx]}: ${bar.done}/${bar.total} (${bar.pct}%)`}
                  />
                )}
              </div>
              <span
                className={`dlab-capsule-label${bar.idx === todayWIdx ? ' is-today' : ''}${
                  bar.total === 0 ? ' is-off' : ''
                }`}
                title={
                  bar.total === 0
                    ? `${HABIT_DAYS_NAMES[bar.idx]}: Rest day`
                    : `${HABIT_DAYS_NAMES[bar.idx]}: ${bar.done}/${bar.total}`
                }
              >
                {bar.label}
              </span>
            </div>
          ))}
        </div>

        <div className="dlab-streaks-section">
          <div className="dlab-streaks-section__head">
            <div className="dlab-streaks-section__title">
              <span className="personal-habit-section-label">Habits</span>
              <span className="personal-habit-week-meta">{habits.length} tracked</span>
            </div>
            <div className="personal-habits-head-actions">
              {(habits.length > 0 || editMode) && (
                <button
                  type="button"
                  className={`dlab-edit-toggle${editMode ? ' is-active' : ''}`}
                  onClick={() => setEditMode((v) => !v)}
                  aria-pressed={editMode}
                >
                  {editMode ? 'Done' : 'Edit'}
                </button>
              )}
              <button
                type="button"
                className="personal-action-btn"
                onClick={() => setNewHabitOpen(true)}
              >
                + New Habit
              </button>
            </div>
          </div>

          {editMode && habits.length > 0 && (
            <p className="personal-habit-edit-hint">
              Rename habits, update scheduled weekdays, or hold to delete.
            </p>
          )}

          {habits.length === 0 ? (
            <p className="dlab-muted-line">No habits configured yet.</p>
          ) : (
            <div className="personal-habit-list">
              {habits.map((h) => {
                const row = habitsFile.log[weekKey]?.[h.id] ?? []
                const scheduledDays = normalizeHabitDays(h)
                const scheduledSet = new Set(scheduledDays)
                const streakDays = computeScheduledStreak(habitsFile.log, h, now)

                return (
                  <div
                    key={h.id}
                    className={`personal-habit-row${editMode ? ' is-editing' : ''}`}
                  >
                    {editMode ? (
                      <>
                        <div className="personal-habit-row__edit-top">
                          <HabitNameInlineInput
                            name={h.name}
                            onRename={(nextName) => onRenameHabit(h.id, nextName)}
                          />
                          <HoldToConfirmButton
                            holdMs={750}
                            compact
                            label="Delete"
                            holdingLabel="Hold…"
                            ariaLabel={`Delete ${h.name}`}
                            title={`Hold to delete ${h.name}`}
                            onConfirm={() => onDeleteHabit(h.id)}
                          />
                        </div>

                        <div className="personal-habit-row__edit-days">
                          <div
                            className="dlab-day-pills"
                            role="group"
                            aria-label={`Scheduled days for ${h.name}`}
                          >
                            {HABIT_DAYS_SHORT.map((lbl, idx) => {
                              const active = scheduledSet.has(idx)
                              return (
                                <button
                                  key={`${h.id}-edit-${idx}`}
                                  type="button"
                                  className={`dlab-day-pill${active ? ' is-selected' : ''}`}
                                  onClick={() => toggleHabitScheduleDay(h, idx)}
                                  aria-pressed={active}
                                  title={HABIT_DAYS_NAMES[idx]}
                                >
                                  {lbl}
                                </button>
                              )
                            })}
                          </div>

                          <div className="dlab-day-presets">
                            <button
                              type="button"
                              className={`dlab-preset-btn${
                                daysEqual(scheduledDays, ALL_WEEKDAYS) ? ' is-active' : ''
                              }`}
                              onClick={() => onUpdateHabitDays(h.id, [...ALL_WEEKDAYS])}
                            >
                              Every day
                            </button>
                            <button
                              type="button"
                              className={`dlab-preset-btn${
                                daysEqual(scheduledDays, WORKWEEK_DAYS) ? ' is-active' : ''
                              }`}
                              onClick={() => onUpdateHabitDays(h.id, [...WORKWEEK_DAYS])}
                            >
                              Weekdays
                            </button>
                            <button
                              type="button"
                              className={`dlab-preset-btn${
                                daysEqual(scheduledDays, MWF_DAYS) ? ' is-active' : ''
                              }`}
                              onClick={() => onUpdateHabitDays(h.id, [...MWF_DAYS])}
                            >
                              M/W/F
                            </button>
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="personal-habit-row__main">
                        <div className="personal-habit-row__meta">
                          <span className="personal-habit-row__name">{h.name}</span>
                          <div className="personal-habit-row__sub">
                            <span
                              className={`personal-habit-row__streak${streakDays > 0 ? ' is-active' : ''}`}
                            >
                              {streakDays}d streak
                            </span>
                            <span className="personal-habit-row__schedule">
                              {scheduledDays.length === 7
                                ? 'Every day'
                                : scheduledDays.map((d) => HABIT_DAYS_NAMES[d]).join(' · ')}
                            </span>
                          </div>
                        </div>

                        <div className="personal-habit-row__dots">
                          {HABIT_DAYS_NAMES.map((dayName, idx) => {
                            const isScheduled = scheduledSet.has(idx)
                            const isChecked = isScheduled && Boolean(row[idx])
                            const dotKey = `${h.id}-${idx}`
                            return (
                              <button
                                key={dayName}
                                type="button"
                                disabled={!isScheduled}
                                className={`personal-habit-dot${isChecked ? ' is-checked' : ''}${
                                  isScheduled ? '' : ' is-off'
                                }${idx === todayWIdx ? ' is-today' : ''}${
                                  habitPulse && pulsedHabitKey === dotKey ? ' dos-pulse' : ''
                                }`}
                                onClick={() => {
                                  onToggleHabit(h.id, idx)
                                  if (!isChecked) {
                                    setPulsedHabitKey(dotKey)
                                    triggerHabitPulse()
                                  }
                                }}
                                title={
                                  isScheduled
                                    ? `${h.name} · ${dayName}`
                                    : `${h.name} · ${dayName} (rest day)`
                                }
                                aria-label={`${h.name} ${dayName}`}
                              >
                                {HABIT_DAYS_SHORT[idx]}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </article>

      <ModalPortal open={newHabitOpen}>
        <div
          className="personal-modal-backdrop dos-backdrop-enter"
          role="dialog"
          aria-modal="true"
          aria-label="New Habit"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeNewHabitModal()
          }}
        >
          <form
            className="personal-modal dos-modal-enter"
            onSubmit={handleSubmitNewHabit}
          >
            <div className="personal-modal__head">
              <h3 className="personal-modal__title">New Habit</h3>
              <button
                type="button"
                className="personal-modal__close"
                aria-label="Close modal"
                onClick={closeNewHabitModal}
              >
                ×
              </button>
            </div>

            <label className="personal-modal__field">
              <span className="personal-modal__label">Name</span>
              <input
                ref={newHabitNameRef}
                type="text"
                className="personal-modal__input"
                placeholder="e.g. Deep reading, Mobility, Spanish…"
                value={newHabitName}
                onChange={(e) => {
                  setNewHabitName(e.target.value)
                  if (newHabitError) setNewHabitError('')
                }}
                required
              />
            </label>

            <div className="personal-modal__field">
              <span className="personal-modal__label">Schedule</span>
              <div className="dlab-day-pills" role="group" aria-label="Habit weekdays">
                {HABIT_DAYS_SHORT.map((lbl, idx) => {
                  const active = newHabitDays.includes(idx)
                  return (
                    <button
                      key={`new-habit-day-${idx}`}
                      type="button"
                      className={`dlab-day-pill${active ? ' is-selected' : ''}`}
                      aria-pressed={active}
                      title={HABIT_DAYS_NAMES[idx]}
                      onClick={() => toggleNewHabitDay(idx)}
                    >
                      {lbl}
                    </button>
                  )
                })}
              </div>
              <div className="dlab-day-presets">
                <button
                  type="button"
                  className={`dlab-preset-btn${
                    daysEqual(newHabitDays, ALL_WEEKDAYS) ? ' is-active' : ''
                  }`}
                  onClick={() => setNewHabitDays([...ALL_WEEKDAYS])}
                >
                  Every day
                </button>
                <button
                  type="button"
                  className={`dlab-preset-btn${
                    daysEqual(newHabitDays, WORKWEEK_DAYS) ? ' is-active' : ''
                  }`}
                  onClick={() => setNewHabitDays([...WORKWEEK_DAYS])}
                >
                  Weekdays
                </button>
                <button
                  type="button"
                  className={`dlab-preset-btn${
                    daysEqual(newHabitDays, MWF_DAYS) ? ' is-active' : ''
                  }`}
                  onClick={() => setNewHabitDays([...MWF_DAYS])}
                >
                  M/W/F
                </button>
              </div>
            </div>

            {newHabitError && <p className="dlab-inline-error">{newHabitError}</p>}

            <div className="personal-modal__actions">
              <button
                type="button"
                className="personal-action-btn personal-action-btn--ghost"
                onClick={closeNewHabitModal}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="personal-action-btn"
                disabled={!newHabitName.trim()}
              >
                Add Habit
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>
    </div>
  )
}
