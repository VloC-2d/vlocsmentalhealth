import { useEffect, useMemo, useRef, useState } from 'react'
import {
  GRADE_TRAFFIC_HEX,
  getGradeTrafficTone,
  getSubjectAccentColor,
} from '../gamification/academicEngine'
import { hexToRgba } from '../gamification/GradeExamModal'
import {
  findActiveVacationForDate,
  matchSubjectSlugFromText,
  type StatsDayBadge,
} from '../gamification/planningBridge'
import type { AcademicSubject, ExamRecord } from '../gamification/types'
import { addDays, fromISODate, toISODate, weekdayIndex } from '../lib/dates'
import type {
  CalendarEvent,
  EventKind,
  ScheduleFile,
  Task,
  TaskDraft,
  TaskPriority,
  TaskType,
  VacationPeriod,
} from '../types'
import { ModalPortal, useIsMobile } from '../components/ModalPortal'
import {
  HoldToConfirmButton,
  SmoothCollapse,
  useTabGlide,
  useTransientFlag,
} from '../components/MotionPrimitives'
import { WeeklyTimeline } from './WeeklyTimeline'
import './planning.css'

export type PlanningViewMode = 'list' | 'week' | 'month' | 'timeline'
export type PlanningTaskFilter = 'today' | 'pending' | 'exams'
type MobilePlanTab = 'today' | 'week' | 'exams'

export interface PlanningViewProps {
  tasks: Task[]
  events: CalendarEvent[]
  today: string
  selectedDay: string
  onSelectDay: (iso: string) => void
  subjects: string[]
  scheduleSubjectOptions?: string[]
  statsBadgesByDay: Map<string, StatsDayBadge[]>
  examsById: Map<string, ExamRecord>
  subjectsBySlug: Map<string, AcademicSubject>
  schedule: ScheduleFile
  todayWeekday: number
  activeScheduleSlotIdx: number
  activeClassLabel?: string | null
  onAddTask: (draft: TaskDraft) => void
  onToggleTask: (id: string) => void
  onDeleteTask: (id: string) => void
  onUpdateTask: (id: string, patch: Partial<Omit<Task, 'id'>>) => void
  onAddEvent: (
    title: string,
    date: string,
    kind: EventKind,
    time?: string,
    endDate?: string,
  ) => void
  onUpdateEvent: (id: string, patch: Partial<Omit<CalendarEvent, 'id'>>) => void
  onDeleteEvent: (id: string) => void
  onGradeExam: (ev: CalendarEvent) => void
  onUpdateScheduleTitle: (title: string) => void
  onUpdateSlotTime: (slotIdx: number, field: 'start' | 'end', rawTime: string) => void
  onToggleSlotBreak: (slotIdx: number) => void
  onDeleteSlot: (slotIdx: number) => void
  onAddSlot: () => void
  onUpdateScheduleCell: (slotIdx: number, dayIdx: number, rawValue: string) => void
  vacations?: VacationPeriod[]
  onAddVacation?: (draft: Omit<VacationPeriod, 'id'>) => void
  onDeleteVacation?: (id: string) => void
  resetNonce?: number
}

const CAL_WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const
const MONTH_FMT = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' })
const SHORT_DATE_FMT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' })
const WEEKDAY_LONG_FMT = new Intl.DateTimeFormat('en-GB', { weekday: 'long' })
const WEEKDAY_SHORT_FMT = new Intl.DateTimeFormat('en-GB', { weekday: 'short' })

const PRIORITY_RANK: Record<TaskPriority, number> = { high: 0, mid: 1, low: 2 }

interface SubjectPastel {
  bg: string
  border: string
}

function getSubjectPastel(raw: string): SubjectPastel {
  const s = raw.toLowerCase()
  if (/math|matem|calc|algebr|integr|deriv/.test(s)) {
    return { bg: 'var(--subj-math-bg)', border: 'var(--subj-math-border)' }
  }
  if (/phys|f[ií]sic|optic|wave|mec[aá]n/.test(s)) {
    return { bg: 'var(--subj-physics-bg)', border: 'var(--subj-physics-border)' }
  }
  if (/chem|qu[ií]mic/.test(s)) {
    return { bg: 'var(--subj-chemistry-bg)', border: 'var(--subj-chemistry-border)' }
  }
  if (/leng|span|castell|literat|sintax/.test(s)) {
    return { bg: 'var(--subj-language-bg)', border: 'var(--subj-language-border)' }
  }
  if (/engl|ingl/.test(s)) {
    return { bg: 'var(--subj-english-bg)', border: 'var(--subj-english-border)' }
  }
  if (/esp[aã]n|spain|historia de esp|history/.test(s)) {
    return { bg: 'var(--subj-history-bg)', border: 'var(--subj-history-border)' }
  }
  if (/filo|phil|kant|plat|aristot/.test(s)) {
    return { bg: 'var(--subj-philosophy-bg)', border: 'var(--subj-philosophy-border)' }
  }
  if (/dibu|draw|di[eé]dr|axonom|tangenc/.test(s)) {
    return { bg: 'var(--subj-drawing-bg)', border: 'var(--subj-drawing-border)' }
  }
  if (/info|comp|digit|tic|prog/.test(s)) {
    return { bg: 'var(--subj-computing-bg)', border: 'var(--subj-computing-border)' }
  }
  return { bg: 'var(--subj-general-bg)', border: 'var(--subj-general-border)' }
}

function getTaskDotColor(
  task: Task,
  academicSubjects: AcademicSubject[],
): string {
  if (task.subject) {
    const slug = matchSubjectSlugFromText(task.subject, academicSubjects)
    if (slug) return getSubjectAccentColor(slug)
    return getSubjectPastel(task.subject).border
  }
  if (task.type === 'class') return 'var(--accent)'
  if (task.type === 'referee') return 'var(--subj-physics-border)'
  if (task.type === 'dayoff') return 'var(--color-warning)'
  return 'var(--text-secondary)'
}

function formatShortDate(iso: string, today: string): string {
  if (iso === today) return 'Today'
  const tomorrow = toISODate(addDays(fromISODate(today), 1))
  if (iso === tomorrow) return 'Tomorrow'
  return SHORT_DATE_FMT.format(fromISODate(iso))
}

function compareTasks(a: Task, b: Task): number {
  if (a.done !== b.done) return a.done ? 1 : -1
  if (a.date !== b.date) return a.date.localeCompare(b.date)
  if ((a.time ?? '99:99') !== (b.time ?? '99:99')) {
    return (a.time ?? '99:99').localeCompare(b.time ?? '99:99')
  }
  return PRIORITY_RANK[a.priority ?? 'mid'] - PRIORITY_RANK[b.priority ?? 'mid']
}

function compareEvents(a: CalendarEvent, b: CalendarEvent): number {
  if (a.date !== b.date) return a.date.localeCompare(b.date)
  return (a.time ?? '99:99').localeCompare(b.time ?? '99:99')
}

function buildMonthGrid(year: number, month: number): Array<{ iso: string; day: number; inMonth: boolean }> {
  const first = new Date(year, month, 1)
  const leading = weekdayIndex(first) // 0=Mon..6=Sun
  const start = addDays(first, -leading)
  return Array.from({ length: 42 }, (_, idx) => {
    const d = addDays(start, idx)
    return {
      iso: toISODate(d),
      day: d.getDate(),
      inMonth: d.getMonth() === month,
    }
  })
}

function InlineDraftCell({
  value,
  placeholder,
  ariaLabel,
  className,
  list,
  allowEmpty = false,
  onCommit,
}: {
  value: string
  placeholder?: string
  ariaLabel: string
  className?: string
  list?: string
  allowEmpty?: boolean
  onCommit: (next: string) => void
}) {
  const [draft, setDraft] = useState(value)

  useEffect(() => {
    setDraft(value)
  }, [value])

  const commit = (): void => {
    const trimmed = draft.trim()
    if (!allowEmpty && !trimmed) {
      setDraft(value)
      return
    }
    if (trimmed !== value) {
      onCommit(trimmed)
    }
  }

  return (
    <input
      type="text"
      className={className}
      value={draft}
      list={list}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur()
        } else if (e.key === 'Escape') {
          setDraft(value)
          e.currentTarget.blur()
        }
      }}
    />
  )
}

type ModalTab = 'task' | 'event'
type ModalTaskType = 'personal' | 'class' | 'exam'

interface ModalState {
  tab: ModalTab
  defaultDate: string
  defaultTime?: string
  editingTask?: Task
  editingEvent?: CalendarEvent
}

export function PlanningView({
  tasks,
  events,
  today,
  selectedDay,
  onSelectDay,
  subjects,
  scheduleSubjectOptions,
  statsBadgesByDay,
  examsById,
  subjectsBySlug,
  schedule,
  todayWeekday,
  activeScheduleSlotIdx,
  activeClassLabel,
  onAddTask,
  onToggleTask,
  onDeleteTask,
  onUpdateTask,
  onAddEvent,
  onUpdateEvent,
  onDeleteEvent,
  onGradeExam,
  onUpdateScheduleTitle,
  onUpdateSlotTime,
  onToggleSlotBreak,
  onDeleteSlot,
  onAddSlot,
  onUpdateScheduleCell,
  vacations = [],
  onAddVacation,
  onDeleteVacation,
  resetNonce,
}: PlanningViewProps) {
  const isMobile = useIsMobile()
  const [viewMode, setViewMode] = useState<PlanningViewMode>('week')
  const [mobileTab, setMobileTab] = useState<MobilePlanTab>('today')
  const [taskFilter, setTaskFilter] = useState<PlanningTaskFilter>('today')
  const [timetableOpen, setTimetableOpen] = useState(false)
  const [timetableEditMode, setTimetableEditMode] = useState(false)
  const viewTabsRef = useRef<HTMLDivElement>(null)
  const viewGlide = useTabGlide(viewTabsRef, viewMode)
  const [pulsedTaskId, setPulsedTaskId] = useState<string | null>(null)
  const [taskPulse, triggerTaskPulse] = useTransientFlag(260)

  const handleToggleTaskWithPulse = (taskId: string, currentlyDone: boolean): void => {
    onToggleTask(taskId)
    if (!currentlyDone) {
      setPulsedTaskId(taskId)
      triggerTaskPulse()
    }
  }
  const [calCursor, setCalCursor] = useState(() => {
    const d = fromISODate(today)
    return { year: d.getFullYear(), month: d.getMonth() }
  })
  const [modal, setModal] = useState<ModalState | null>(null)
  const [vacationsModalOpen, setVacationsModalOpen] = useState(false)
  const prevResetNonceRef = useRef(resetNonce)

  useEffect(() => {
    if (resetNonce === prevResetNonceRef.current) return
    prevResetNonceRef.current = resetNonce
    if (resetNonce && resetNonce > 0) {
      setModal(null)
      setVacationsModalOpen(false)
      const d = fromISODate(today)
      setCalCursor({ year: d.getFullYear(), month: d.getMonth() })
    }
  }, [resetNonce, today])

  const sortedVacations = useMemo(
    () =>
      vacations
        .slice()
        .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.endDate.localeCompare(b.endDate)),
    [vacations],
  )

  const selectedDayVacation = useMemo(
    () => findActiveVacationForDate(selectedDay, vacations),
    [selectedDay, vacations],
  )

  const currentWeekDays = useMemo(() => {
    const base = fromISODate(selectedDay || today)
    const mon = addDays(base, -weekdayIndex(base))
    return Array.from({ length: 7 }, (_, i) => {
      const iso = toISODate(addDays(mon, i))
      return {
        iso,
        vacation: findActiveVacationForDate(iso, vacations),
      }
    })
  }, [selectedDay, today, vacations])

  const hasWeekVacation = currentWeekDays.some((d) => d.vacation !== null)

  const academicSubjects = useMemo(
    () => Array.from(subjectsBySlug.values()),
    [subjectsBySlug],
  )

  const todayTasks = useMemo(
    () => tasks.filter((t) => t.date === today).sort(compareTasks),
    [tasks, today],
  )
  const todayDoneCount = useMemo(
    () => todayTasks.filter((t) => t.done).length,
    [todayTasks],
  )

  const pendingTasks = useMemo(
    () => tasks.filter((t) => !t.done).sort(compareTasks),
    [tasks],
  )

  const examEvents = useMemo(
    () => events.filter((ev) => ev.kind === 'exam').sort(compareEvents),
    [events],
  )

  const todayExams = useMemo(
    () => examEvents.filter((ev) => ev.date === today || (ev.endDate ? ev.date <= today && ev.endDate >= today : false)),
    [examEvents, today],
  )

  const upcomingExams = useMemo(
    () => examEvents.filter((ev) => (ev.endDate ?? ev.date) >= today),
    [examEvents, today],
  )

  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>()
    for (const ev of events) {
      const list = map.get(ev.date) ?? []
      list.push(ev)
      map.set(ev.date, list)
      if (ev.endDate && ev.endDate > ev.date) {
        let cursor = addDays(fromISODate(ev.date), 1)
        const end = fromISODate(ev.endDate)
        let guard = 0
        while (cursor <= end && guard < 60) {
          const iso = toISODate(cursor)
          const spanList = map.get(iso) ?? []
          spanList.push(ev)
          map.set(iso, spanList)
          cursor = addDays(cursor, 1)
          guard += 1
        }
      }
    }
    return map
  }, [events])

  const tasksByDay = useMemo(() => {
    const map = new Map<string, Task[]>()
    for (const t of tasks) {
      const list = map.get(t.date) ?? []
      list.push(t)
      map.set(t.date, list)
    }
    for (const list of map.values()) {
      list.sort(compareTasks)
    }
    return map
  }, [tasks])

  const selectedDayTasks = tasksByDay.get(selectedDay) ?? []
  const selectedDayEvents = useMemo(
    () => (eventsByDay.get(selectedDay) ?? []).slice().sort(compareEvents),
    [eventsByDay, selectedDay],
  )
  const selectedDayStatsBadges = statsBadgesByDay.get(selectedDay) ?? []

  const monthGrid = useMemo(
    () => buildMonthGrid(calCursor.year, calCursor.month),
    [calCursor.year, calCursor.month],
  )
  const monthLabel = MONTH_FMT.format(new Date(calCursor.year, calCursor.month, 1))

  const stepMonth = (delta: number): void => {
    setCalCursor((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1)
      return { year: next.getFullYear(), month: next.getMonth() }
    })
  }

  const openNewModal = (tab: ModalTab = 'task', defaultDate: string = today): void => {
    setModal({ tab, defaultDate })
  }

  const openNewTaskModal = (isoDate: string, defaultTime?: string): void => {
    onSelectDay(isoDate)
    setModal({ tab: 'task', defaultDate: isoDate, defaultTime })
  }

  const openEditTaskModal = (task: Task): void => {
    setModal({ tab: 'task', defaultDate: task.date, editingTask: task })
  }

  const openEditEventModal = (ev: CalendarEvent): void => {
    setModal({ tab: 'event', defaultDate: ev.date, editingEvent: ev })
  }

  const renderExamGradeButton = (ev: CalendarEvent) => {
    const linkedExam = ev.linkedExamId ? examsById.get(ev.linkedExamId) : undefined
    const subjSlug = linkedExam?.subjectSlug ?? ev.subjectSlug ?? ''
    const isSettled = Boolean(
      linkedExam?.settledAt &&
        linkedExam.grade !== null &&
        linkedExam.grade !== undefined,
    )
    const subjIsBoss = subjSlug
      ? (subjectsBySlug.get(subjSlug)?.isBoss ?? false)
      : false
    const toneHex =
      isSettled && linkedExam?.grade !== null && linkedExam?.grade !== undefined
        ? GRADE_TRAFFIC_HEX[getGradeTrafficTone(linkedExam.grade, subjIsBoss)]
        : undefined

    return (
      <button
        type="button"
        className="pl-grade-btn"
        style={
          isSettled && toneHex
            ? {
                borderColor: hexToRgba(toneHex, 0.55),
                backgroundColor: hexToRgba(toneHex, 0.14),
                color: toneHex,
              }
            : undefined
        }
        onClick={() => onGradeExam(ev)}
      >
        {isSettled && linkedExam?.grade !== null && linkedExam?.grade !== undefined
          ? `Graded · ${linkedExam.grade.toFixed(1)}`
          : 'Grade'}
      </button>
    )
  }

  const renderTaskRow = (task: Task) => {
    const dotColor = getTaskDotColor(task, academicSubjects)
    const isOverdue = !task.done && task.date < today
    const dateText = task.time
      ? `${formatShortDate(task.date, today)} · ${task.time}${task.endTime ? `–${task.endTime}` : ''}`
      : formatShortDate(task.date, today)

    return (
      <div key={task.id} className={`pl-row${task.done ? ' is-done' : ''}`}>
        <button
          type="button"
          className={`pl-check${task.done ? ' is-done' : ''}${taskPulse && pulsedTaskId === task.id ? ' dos-pulse' : ''}`}
          aria-label={task.done ? `Mark ${task.title} incomplete` : `Complete ${task.title}`}
          onClick={() => handleToggleTaskWithPulse(task.id, task.done)}
        >
          {task.done && (
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path
                d="M2.5 6.2L5 8.7L9.5 3.5"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}
        </button>

        <span
          className="pl-subject-dot"
          style={{ backgroundColor: dotColor }}
          title={task.subject || task.type || 'Personal'}
          aria-hidden="true"
        />

        <div className="pl-row__main">
          <span className="pl-row__title">{task.title}</span>
        </div>

        <div className="pl-row__meta">
          <span className={`pl-row__date${isOverdue ? ' is-overdue' : ''}`}>{dateText}</span>
          <span
            className={`pl-priority-dot is-${task.priority ?? 'mid'}`}
            title={`Priority: ${task.priority ?? 'mid'}`}
            aria-hidden="true"
          />
          <div className="pl-row__actions">
            <button
              type="button"
              className="pl-icon-btn"
              aria-label={`Edit ${task.title}`}
              title="Edit"
              onClick={() => openEditTaskModal(task)}
            >
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M11.5 2.5L13.5 4.5L5.5 12.5H3.5V10.5L11.5 2.5Z"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <HoldToConfirmButton
              holdMs={750}
              compact
              label="Delete"
              holdingLabel="Hold…"
              ariaLabel={`Delete ${task.title}`}
              title="Hold to delete task"
              onConfirm={() => onDeleteTask(task.id)}
            />
          </div>
        </div>
      </div>
    )
  }

  const renderEventRow = (ev: CalendarEvent) => {
    const linkedExam = ev.kind === 'exam' && ev.linkedExamId ? examsById.get(ev.linkedExamId) : undefined
    const subjSlug = linkedExam?.subjectSlug ?? ev.subjectSlug ?? ''
    const dotColor = subjSlug
      ? getSubjectAccentColor(subjSlug)
      : ev.kind === 'exam'
        ? 'var(--color-warning)'
        : 'var(--accent)'
    const timeText = ev.time ? ` · ${ev.time}${ev.endTime ? `–${ev.endTime}` : ''}` : ''
    const dateRangeText = ev.endDate && ev.endDate > ev.date
      ? `${formatShortDate(ev.date, today)}–${formatShortDate(ev.endDate, today)}${timeText}`
      : `${formatShortDate(ev.date, today)}${timeText}`

    return (
      <div key={ev.id} className="pl-row">
        <span
          className="pl-subject-dot"
          style={{ backgroundColor: dotColor, marginLeft: 5, marginRight: 5 }}
          aria-hidden="true"
        />

        <div className="pl-row__main">
          {ev.kind === 'exam' && <span className="pl-exam-tag">Exam</span>}
          <span className="pl-row__title">{ev.title}</span>
          {linkedExam && linkedExam.frozenCredits > 0 && (
            <span className="pl-credits-pill">{linkedExam.frozenCredits} cr frozen</span>
          )}
        </div>

        <div className="pl-row__meta">
          <span className="pl-row__date">{dateRangeText}</span>
          {ev.kind === 'exam' && renderExamGradeButton(ev)}
          <div className="pl-row__actions">
            <button
              type="button"
              className="pl-icon-btn"
              aria-label={`Edit ${ev.title}`}
              title="Edit"
              onClick={() => openEditEventModal(ev)}
            >
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M11.5 2.5L13.5 4.5L5.5 12.5H3.5V10.5L11.5 2.5Z"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <HoldToConfirmButton
              holdMs={750}
              compact
              label="Delete"
              holdingLabel="Hold…"
              ariaLabel={`Delete ${ev.title}`}
              title="Hold to delete event"
              onConfirm={() => onDeleteEvent(ev.id)}
            />
          </div>
        </div>
      </div>
    )
  }

  const renderSelectedDayStrip = () => (
    <div className="pl-day-strip">
      <div className="pl-day-strip__head">
        <span className="pl-day-strip__title">
          {formatShortDate(selectedDay, today)} · {selectedDay}
          {selectedDayVacation && (
            <span className="pl-vacation-band">Vacation · {selectedDayVacation.name}</span>
          )}
          <span className="pl-day-strip__meta">
            {selectedDayEvents.length} {selectedDayEvents.length === 1 ? 'event' : 'events'} ·{' '}
            {selectedDayTasks.length} {selectedDayTasks.length === 1 ? 'task' : 'tasks'}
          </span>
        </span>
        <button
          type="button"
          className="pl-ghost-btn"
          onClick={() => openNewModal('task', selectedDay)}
        >
          + Add on {formatShortDate(selectedDay, today)}
        </button>
      </div>

      {selectedDayEvents.length > 0 && (
        <div className="pl-list">
          {selectedDayEvents.map((ev) => renderEventRow(ev))}
        </div>
      )}

      {selectedDayTasks.length > 0 && (
        <div className="pl-list">
          {selectedDayTasks.map((t) => renderTaskRow(t))}
        </div>
      )}

      {selectedDayStatsBadges.length > 0 && (
        <div className="pl-stats-row">
          {selectedDayStatsBadges.map((b) => (
            <span key={b.id} className="pl-stats-pill">
              <span>{b.label}</span>
              <span>{b.creditsLabel}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  )

  const renderHorizon = (dayCount: number) => {
    const start = fromISODate(today)
    const days = Array.from({ length: dayCount }, (_, i) => addDays(start, i))

    return (
      <div className="pl-horizon">
        {days.map((d) => {
          const iso = toISODate(d)
          const isToday = iso === today
          const dayEvents = (eventsByDay.get(iso) ?? []).slice().sort(compareEvents)
          const dayTasks = tasksByDay.get(iso) ?? []
          const dayVacation = findActiveVacationForDate(iso, vacations)
          const hasContent = dayEvents.length > 0 || dayTasks.length > 0 || Boolean(dayVacation)

          return (
            <div
              key={iso}
              className={`pl-day-group${isToday ? ' is-today' : ''}${dayVacation ? ' is-vacation' : ''}`}
              onDoubleClick={(e) => {
                if ((e.target as HTMLElement).closest('button, input, select, textarea, a')) return
                openNewTaskModal(iso)
              }}
            >
              <div className="pl-day-group__label">
                <span className="pl-day-group__wd">
                  {isToday ? 'Today' : WEEKDAY_LONG_FMT.format(d)}
                </span>
                <span className="pl-day-group__date">
                  {WEEKDAY_SHORT_FMT.format(d)} · {SHORT_DATE_FMT.format(d)}
                </span>
              </div>

              <div className="pl-day-group__content">
                {dayVacation && (
                  <span className="pl-vacation-band">
                    Vacation · {dayVacation.name}
                  </span>
                )}

                {dayEvents.map((ev) => {
                  const linkedExam =
                    ev.kind === 'exam' && ev.linkedExamId ? examsById.get(ev.linkedExamId) : undefined
                  const subjSlug = linkedExam?.subjectSlug ?? ev.subjectSlug ?? ''
                  const dotColor = subjSlug
                    ? getSubjectAccentColor(subjSlug)
                    : ev.kind === 'exam'
                      ? 'var(--color-warning)'
                      : 'var(--accent)'
                  return (
                    <div key={ev.id} className="pl-horizon-item">
                      <span
                        className="pl-subject-dot"
                        style={{ backgroundColor: dotColor }}
                        aria-hidden="true"
                      />
                      {ev.kind === 'exam' && <span className="pl-exam-tag">Exam</span>}
                      <span className="pl-horizon-item__title">{ev.title}</span>
                      {ev.time && (
                        <span className="pl-horizon-item__time">
                          {ev.time}
                          {ev.endTime ? `–${ev.endTime}` : ''}
                        </span>
                      )}
                      {ev.kind === 'exam' && renderExamGradeButton(ev)}
                    </div>
                  )
                })}

                {dayTasks.map((t) => {
                  const dotColor = getTaskDotColor(t, academicSubjects)
                  return (
                    <div key={t.id} className={`pl-horizon-item${t.done ? ' is-done' : ''}`}>
                      <button
                        type="button"
                        className={`pl-check${t.done ? ' is-done' : ''}${taskPulse && pulsedTaskId === t.id ? ' dos-pulse' : ''}`}
                        aria-label={t.done ? `Mark ${t.title} incomplete` : `Complete ${t.title}`}
                        onClick={() => handleToggleTaskWithPulse(t.id, t.done)}
                      >
                        {t.done && (
                          <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                            <path
                              d="M2.5 6.2L5 8.7L9.5 3.5"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        )}
                      </button>
                      <span
                        className="pl-subject-dot"
                        style={{ backgroundColor: dotColor }}
                        aria-hidden="true"
                      />
                      <span className="pl-horizon-item__title">{t.title}</span>
                      {t.time && (
                        <span className="pl-horizon-item__time">
                          {t.time}
                          {t.endTime ? `–${t.endTime}` : ''}
                        </span>
                      )}
                    </div>
                  )
                })}

                {!hasContent && <span className="pl-day-quiet">Open day</span>}
              </div>
            </div>
          )
        })}
      </div>
    )
  }

  const visibleExamsCount = examEvents.length
  const filterItems: ReadonlyArray<{ id: PlanningTaskFilter; label: string; count: number }> = [
    { id: 'today', label: 'Today', count: todayTasks.length + todayExams.length },
    { id: 'pending', label: 'Pending', count: pendingTasks.length + upcomingExams.length },
    { id: 'exams', label: 'Exams', count: visibleExamsCount },
  ]

  const viewOptions: ReadonlyArray<{ id: PlanningViewMode; label: string }> = [
    { id: 'list', label: 'List' },
    { id: 'week', label: 'Week' },
    { id: 'month', label: 'Month' },
    { id: 'timeline', label: 'Timeline' },
  ]

  const topCardEmpty =
    (taskFilter === 'today' && todayTasks.length === 0 && todayExams.length === 0) ||
    (taskFilter === 'pending' && pendingTasks.length === 0 && upcomingExams.length === 0) ||
    (taskFilter === 'exams' && examEvents.length === 0)

  const datalistSubjects = scheduleSubjectOptions ?? subjects

  if (isMobile) {
    const mobileTabOptions: ReadonlyArray<{ id: MobilePlanTab; label: string }> = [
      { id: 'today', label: 'Today' },
      { id: 'week', label: 'Week' },
      { id: 'exams', label: 'Exams' },
    ]
    const mobileListEmpty =
      (mobileTab === 'today' && todayTasks.length === 0 && todayExams.length === 0) ||
      (mobileTab === 'week' && selectedDayTasks.length === 0 && selectedDayEvents.length === 0) ||
      (mobileTab === 'exams' && examEvents.length === 0)

    return (
      <section className="pl-root pl-mobile">
        <header className="pl-mobile-head">
          <div className="pl-mobile-head__top">
            <h1 className="pl-title pl-mobile-title">Plan</h1>
            <div className="pl-mobile-head__actions">
              <button
                type="button"
                className="pl-ghost-btn pl-mobile-vac-btn"
                onClick={() => setVacationsModalOpen(true)}
              >
                Vacations{vacations.length > 0 ? ` (${vacations.length})` : ''}
              </button>
              <button
                type="button"
                className="pl-primary-btn pl-mobile-add-btn"
                aria-label="New task or event"
                onClick={() =>
                  openNewModal(
                    mobileTab === 'exams' ? 'event' : 'task',
                    mobileTab === 'today' ? today : selectedDay || today,
                  )
                }
              >
                +
              </button>
            </div>
          </div>

          <div className="pl-segmented pl-mobile-seg" role="tablist" aria-label="Plan view">
            {mobileTabOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={mobileTab === opt.id}
                className={`pl-segmented__btn${mobileTab === opt.id ? ' is-active' : ''}`}
                onClick={() => setMobileTab(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </header>

        {/* Horizontal 7-day strip with continuous sage/teal 2px top bar for vacations */}
        <div className="pl-mobile-week-wrap" aria-label="Week days">
          {hasWeekVacation && (
            <div className="pl-mobile-vac-row" aria-label="Vacation days this week">
              {currentWeekDays.map((day, idx) => {
                const prevVac = idx > 0 ? currentWeekDays[idx - 1]?.vacation : null
                const nextVac =
                  idx < currentWeekDays.length - 1 ? currentWeekDays[idx + 1]?.vacation : null
                const isStart = day.vacation !== null && prevVac?.id !== day.vacation.id
                const isEnd = day.vacation !== null && nextVac?.id !== day.vacation.id
                const showLabel =
                  day.vacation !== null &&
                  (idx === 0 || day.iso === day.vacation.startDate)
                return (
                  <div
                    key={day.iso}
                    className={`pl-mobile-vac-cell${day.vacation ? ' is-active' : ''}${
                      isStart ? ' is-start' : ''
                    }${isEnd ? ' is-end' : ''}`}
                    title={day.vacation ? `Vacation · ${day.vacation.name}` : undefined}
                  >
                    {showLabel && day.vacation && (
                      <span className="pl-mobile-vac-label">{day.vacation.name}</span>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          <div className="pl-mobile-week">
            {currentWeekDays.map((day, idx) => {
              const d = fromISODate(day.iso)
              const isToday = day.iso === today
              const isSelected = day.iso === selectedDay
              const dayEvents = eventsByDay.get(day.iso) ?? []
              const dayTasks = tasksByDay.get(day.iso) ?? []
              const hasExam = dayEvents.some((ev) => ev.kind === 'exam')
              const hasOpenTask = dayTasks.some((t) => !t.done)
              return (
                <button
                  key={day.iso}
                  type="button"
                  className={`pl-mobile-day${day.vacation ? ' is-vacation' : ''}${
                    isToday ? ' is-today' : ''
                  }${isSelected ? ' is-selected' : ''}`}
                  onClick={() => {
                    onSelectDay(day.iso)
                    if (mobileTab !== 'week') setMobileTab('week')
                  }}
                >
                  <span className="pl-mobile-day__wd">{CAL_WEEKDAYS[idx]}</span>
                  <span className="pl-mobile-day__num">{d.getDate()}</span>
                  <span className="pl-mobile-day__dots" aria-hidden="true">
                    {hasExam && <span className="pl-mobile-dot is-exam" />}
                    {hasOpenTask && <span className="pl-mobile-dot is-task" />}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        <article className="pl-card pl-mobile-card">
          <div className="pl-card__head pl-mobile-card__head">
            <div className="pl-card__title-group">
              <h2 className="pl-card__title">
                {mobileTab === 'today'
                  ? 'Today'
                  : mobileTab === 'week'
                    ? `${formatShortDate(selectedDay, today)} · ${WEEKDAY_SHORT_FMT.format(fromISODate(selectedDay))}`
                    : 'Exams'}
              </h2>
              {mobileTab === 'today' && (
                <span className="pl-card__meta">
                  {todayDoneCount}/{todayTasks.length}
                </span>
              )}
              {mobileTab === 'week' && selectedDayVacation && (
                <span className="pl-vacation-band">{selectedDayVacation.name}</span>
              )}
            </div>
            {mobileTab === 'exams' && (
              <span className="pl-card__meta">{examEvents.length}</span>
            )}
          </div>

          <div className="pl-card__body">
            {mobileListEmpty ? (
              <div className="pl-empty">
                <span>
                  {mobileTab === 'today'
                    ? 'Nothing scheduled for today.'
                    : mobileTab === 'week'
                      ? 'Open day — no tasks or events.'
                      : 'No exams recorded yet.'}
                </span>
                <button
                  type="button"
                  className="pl-ghost-btn"
                  onClick={() =>
                    openNewModal(
                      mobileTab === 'exams' ? 'event' : 'task',
                      mobileTab === 'week' ? selectedDay : today,
                    )
                  }
                >
                  {mobileTab === 'exams' ? '+ Add exam' : '+ New task'}
                </button>
              </div>
            ) : (
              <div className="pl-list">
                {mobileTab === 'today' && (
                  <>
                    {todayExams.map((ev) => renderEventRow(ev))}
                    {todayTasks.map((t) => renderTaskRow(t))}
                  </>
                )}
                {mobileTab === 'week' && (
                  <>
                    {selectedDayEvents.map((ev) => renderEventRow(ev))}
                    {selectedDayTasks.map((t) => renderTaskRow(t))}
                  </>
                )}
                {mobileTab === 'exams' && examEvents.map((ev) => renderEventRow(ev))}
              </div>
            )}
          </div>
        </article>

        {modal && (
          <PlanningModal
            state={modal}
            subjects={subjects}
            onClose={() => setModal(null)}
            onAddTask={onAddTask}
            onUpdateTask={onUpdateTask}
            onAddEvent={onAddEvent}
            onUpdateEvent={onUpdateEvent}
          />
        )}

        {vacationsModalOpen && (
          <VacationsModal
            defaultDate={selectedDay || today}
            vacations={sortedVacations}
            onClose={() => setVacationsModalOpen(false)}
            onAddVacation={onAddVacation}
            onDeleteVacation={onDeleteVacation}
          />
        )}
      </section>
    )
  }

  return (
    <section className="pl-root">
      {/* 1. Editorial Header */}
      <header className="pl-head">
        <div className="pl-head__left">
          <h1 className="pl-title">Planning</h1>
          <span className="pl-progress-pill">
            <span className="pl-progress-pill__dot" aria-hidden="true" />
            <span>
              {todayDoneCount} / {todayTasks.length} today
            </span>
          </span>
          {activeClassLabel && (
            <span className="pl-card__meta">Now: {activeClassLabel}</span>
          )}
        </div>

        <div className="pl-head__actions">
          <button
            type="button"
            className="pl-ghost-btn"
            onClick={() => setVacationsModalOpen(true)}
          >
            Vacations{vacations.length > 0 ? ` (${vacations.length})` : ''}
          </button>
          <button
            type="button"
            className="pl-primary-btn"
            onClick={() => openNewModal('task', selectedDay || today)}
          >
            + New task
          </button>
        </div>
      </header>

      {/* 2. Minimalist View Selector */}
      <div className="pl-toolbar">
        <div
          ref={viewTabsRef}
          className="pl-segmented dos-tab-track"
          role="tablist"
          aria-label="Schedule view"
        >
          <span
            className="dos-tab-indicator dos-tab-indicator--pill"
            aria-hidden="true"
            style={{
              transform: `translate3d(${viewGlide.x}px, 0, 0)`,
              width: `${viewGlide.width}px`,
              opacity: viewGlide.ready ? 1 : 0,
            }}
          />
          {viewOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={viewMode === opt.id}
              data-tab-active={viewMode === opt.id ? 'true' : undefined}
              className={`pl-segmented__btn${viewMode === opt.id ? ' is-active' : ''}`}
              onClick={() => setViewMode(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* 3A. Top Primary Card — Tasks & Exams */}
      <article className="pl-card">
        <div className="pl-card__head">
          <div className="pl-card__title-group">
            <h2 className="pl-card__title">Tasks &amp; Exams</h2>
          </div>

          <div className="pl-filter-pills" role="tablist" aria-label="Task filter">
            {filterItems.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={taskFilter === f.id}
                className={`pl-filter-pill${taskFilter === f.id ? ' is-active' : ''}`}
                onClick={() => setTaskFilter(f.id)}
              >
                <span>{f.label}</span>
                <span className="pl-filter-pill__count">{f.count}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="pl-card__body">
          {topCardEmpty ? (
            <div className="pl-empty">
              <span>
                {taskFilter === 'today'
                  ? 'No tasks or exams scheduled for today.'
                  : taskFilter === 'pending'
                    ? 'Everything is caught up.'
                    : 'No exams recorded yet.'}
              </span>
              <button
                type="button"
                className="pl-ghost-btn"
                onClick={() =>
                  openNewModal(taskFilter === 'exams' ? 'event' : 'task', today)
                }
              >
                {taskFilter === 'exams' ? '+ Add exam' : '+ New task'}
              </button>
            </div>
          ) : (
            <div className="pl-list">
              {taskFilter === 'today' && (
                <>
                  {todayExams.map((ev) => renderEventRow(ev))}
                  {todayTasks.map((t) => renderTaskRow(t))}
                </>
              )}
              {taskFilter === 'pending' && (
                <>
                  {upcomingExams.map((ev) => renderEventRow(ev))}
                  {pendingTasks.map((t) => renderTaskRow(t))}
                </>
              )}
              {taskFilter === 'exams' && examEvents.map((ev) => renderEventRow(ev))}
            </div>
          )}
        </div>
      </article>

      {/* 3B. Bottom Primary Card — Schedule / Calendar */}
      <article className="pl-card">
        <div className="pl-card__body pl-card__body--flush">
          {viewMode === 'week' && (
            <>
              {hasWeekVacation && (
                <div className="pl-vacation-week-strip" aria-label="Vacation days this week">
                  <div className="pl-vacation-week-strip__gutter">Off</div>
                  {currentWeekDays.map((day, idx) => {
                    const prevVac = idx > 0 ? currentWeekDays[idx - 1]?.vacation : null
                    const nextVac = idx < currentWeekDays.length - 1 ? currentWeekDays[idx + 1]?.vacation : null
                    const isStart = day.vacation !== null && prevVac?.id !== day.vacation.id
                    const isEnd = day.vacation !== null && nextVac?.id !== day.vacation.id
                    const showLabel =
                      day.vacation !== null &&
                      (idx === 0 || prevVac?.id !== day.vacation.id || day.iso === day.vacation.startDate)
                    return (
                      <div
                        key={day.iso}
                        className={`pl-vacation-week-strip__cell${day.vacation ? ' is-active' : ''}${
                          isStart ? ' is-start' : ''
                        }${isEnd ? ' is-end' : ''}`}
                        title={day.vacation ? `Vacation · ${day.vacation.name}` : undefined}
                      >
                        {showLabel && day.vacation && (
                          <span className="pl-vacation-week-strip__label">{day.vacation.name}</span>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
              <WeeklyTimeline
                tasks={tasks}
                events={events}
                today={today}
                subjects={subjects}
                statsBadgesByDay={statsBadgesByDay}
                examsById={examsById}
                subjectsBySlug={subjectsBySlug}
                selectedDay={selectedDay}
                onSelectDay={onSelectDay}
                onQuickCreateTask={openNewTaskModal}
                onGradeExam={onGradeExam}
                onAddTask={onAddTask}
                onUpdateTask={onUpdateTask}
              />
              {renderSelectedDayStrip()}
            </>
          )}

          {viewMode === 'month' && (
            <>
              <div className="pl-month-head">
                <h2 className="pl-month-title">{monthLabel}</h2>
                <div className="pl-nav-group">
                  <button
                    type="button"
                    className="pl-nav-btn"
                    onClick={() => stepMonth(-1)}
                    aria-label="Previous month"
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    className="pl-nav-btn"
                    onClick={() => {
                      const d = fromISODate(today)
                      setCalCursor({ year: d.getFullYear(), month: d.getMonth() })
                      onSelectDay(today)
                    }}
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    className="pl-nav-btn"
                    onClick={() => stepMonth(1)}
                    aria-label="Next month"
                  >
                    ›
                  </button>
                </div>
              </div>

              <div className="pl-month-grid">
                {CAL_WEEKDAYS.map((wd) => (
                  <div key={wd} className="pl-month-wd">
                    {wd}
                  </div>
                ))}
                {monthGrid.map((cell, idx) => {
                  const isToday = cell.iso === today
                  const isSelected = cell.iso === selectedDay
                  const cellEvents = (eventsByDay.get(cell.iso) ?? []).slice().sort(compareEvents)
                  const cellTasks = tasksByDay.get(cell.iso) ?? []
                  const hasOpenTask = cellTasks.some((t) => !t.done)
                  const hasStats = (statsBadgesByDay.get(cell.iso)?.length ?? 0) > 0
                  const cellVacation = findActiveVacationForDate(cell.iso, vacations)
                  const showVacationLabel =
                    cellVacation !== null && (cell.iso === cellVacation.startDate || idx % 7 === 0)

                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => onSelectDay(cell.iso)}
                      onDoubleClick={() => openNewTaskModal(cell.iso)}
                      title={cellVacation ? `Vacation · ${cellVacation.name}` : undefined}
                      className={`pl-month-cell${cell.inMonth ? '' : ' is-out'}${
                        cellVacation ? ' is-vacation' : ''
                      }${isToday ? ' is-today' : ''}${isSelected ? ' is-selected' : ''}`}
                    >
                      <div className="pl-month-cell__top">
                        <span className="pl-month-cell__num">{cell.day}</span>
                        {(hasOpenTask || hasStats) && (
                          <span className="pl-month-dots" aria-hidden="true">
                            {hasOpenTask && <span className="pl-dot-task" />}
                            {hasStats && <span className="pl-dot-stats" />}
                          </span>
                        )}
                      </div>
                      <div className="pl-month-pills">
                        {showVacationLabel && cellVacation && (
                          <span className="pl-vacation-band">
                            {cellVacation.name}
                          </span>
                        )}
                        {cellEvents.slice(0, 2).map((ev) => {
                          const subjSlug =
                            (ev.linkedExamId ? examsById.get(ev.linkedExamId)?.subjectSlug : undefined) ??
                            ev.subjectSlug ??
                            ''
                          const pastel = subjSlug ? getSubjectPastel(subjSlug) : undefined
                          return (
                            <span
                              key={ev.id}
                              className={`pl-month-pill${ev.kind === 'exam' ? ' is-exam' : ''}`}
                              style={
                                pastel && ev.kind !== 'exam'
                                  ? {
                                      background: pastel.bg,
                                      borderLeftColor: pastel.border,
                                    }
                                  : undefined
                              }
                            >
                              {ev.title}
                            </span>
                          )
                        })}
                        {cellEvents.length > 2 && (
                          <span className="pl-month-more">+{cellEvents.length - 2} more</span>
                        )}
                      </div>
                    </button>
                  )
                })}
              </div>

              {renderSelectedDayStrip()}
            </>
          )}

          {viewMode === 'timeline' && renderHorizon(14)}

          {viewMode === 'list' && renderHorizon(7)}
        </div>
      </article>

      {/* 4. Collapsible Weekly Timetable Card */}
      <article className="pl-card pl-card--secondary">
        <div className={`pl-card__head${timetableOpen ? '' : ' is-collapsed'}`}>
          <div className="pl-card__title-group">
            <h2 className="pl-card__title">Weekly Timetable</h2>
            {timetableOpen && timetableEditMode ? (
              <InlineDraftCell
                value={schedule.title}
                className="pl-tt-input"
                ariaLabel="Schedule title"
                placeholder="Schedule title…"
                onCommit={onUpdateScheduleTitle}
              />
            ) : (
              <span className="pl-card__meta">{schedule.title}</span>
            )}
          </div>

          <div className="pl-head__actions">
            {timetableOpen && (
              <button
                type="button"
                className={`pl-ghost-btn${timetableEditMode ? ' is-active' : ''}`}
                aria-pressed={timetableEditMode}
                onClick={() => setTimetableEditMode((v) => !v)}
              >
                {timetableEditMode ? 'Done' : 'Edit'}
              </button>
            )}
            <button
              type="button"
              className="pl-ghost-btn"
              aria-expanded={timetableOpen}
              onClick={() => {
                setTimetableOpen((prev) => {
                  if (prev) setTimetableEditMode(false)
                  return !prev
                })
              }}
            >
              {timetableOpen ? 'Hide timetable' : 'Show timetable'}
            </button>
          </div>
        </div>

        <SmoothCollapse open={timetableOpen}>
          <div className="pl-card__body pl-card__body--flush">
            {timetableEditMode && (
              <datalist id="pl-schedule-subjects">
                {datalistSubjects.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            )}

            <div className="pl-tt-scroll">
              <div className="pl-tt">
                <div className={`pl-tt-row pl-tt-row--head${timetableEditMode ? ' is-editing' : ''}`}>
                  <div className="pl-tt-time">Time</div>
                  {schedule.days.map((dayLabel, dIdx) => (
                    <div
                      key={dayLabel}
                      className={`pl-tt-cell${dIdx === todayWeekday ? ' is-today' : ''}`}
                    >
                      <span>{dayLabel}</span>
                      {dIdx === todayWeekday && <span className="pl-tt-today-tag">Today</span>}
                    </div>
                  ))}
                </div>

                {schedule.slots.map((slot, sIdx) => (
                  <div
                    key={`${slot.start}-${sIdx}`}
                    className={`pl-tt-row${timetableEditMode ? ' is-editing' : ''}`}
                  >
                    {timetableEditMode ? (
                      <div className="pl-tt-time">
                        <div className="pl-tt-time-range">
                          <InlineDraftCell
                            value={slot.start}
                            className="pl-tt-time-input"
                            ariaLabel={`Slot ${sIdx + 1} start time`}
                            placeholder="08:30"
                            onCommit={(val) => onUpdateSlotTime(sIdx, 'start', val)}
                          />
                          <span>–</span>
                          <InlineDraftCell
                            value={slot.end}
                            className="pl-tt-time-input"
                            ariaLabel={`Slot ${sIdx + 1} end time`}
                            placeholder="09:25"
                            onCommit={(val) => onUpdateSlotTime(sIdx, 'end', val)}
                          />
                        </div>
                        <div className="pl-tt-time-actions">
                          <button
                            type="button"
                            className={`pl-filter-pill${slot.label ? ' is-active' : ''}`}
                            aria-pressed={Boolean(slot.label)}
                            onClick={() => onToggleSlotBreak(sIdx)}
                          >
                            Break
                          </button>
                          <button
                            type="button"
                            className="pl-icon-btn is-danger"
                            aria-label={`Delete slot ${slot.start} to ${slot.end}`}
                            title="Delete slot"
                            onClick={() => onDeleteSlot(sIdx)}
                          >
                            ×
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="pl-tt-time">
                        {slot.start}–{slot.end}
                      </div>
                    )}

                    {schedule.days.map((dayLabel, dIdx) => {
                      const rawSubj = schedule.grid[sIdx]?.[dIdx] ?? ''
                      const isTodayCol = dIdx === todayWeekday
                      const isNowCell =
                        !timetableEditMode && isTodayCol && sIdx === activeScheduleSlotIdx
                      const pastel = !slot.label && rawSubj ? getSubjectPastel(rawSubj) : undefined

                      return (
                        <div
                          key={`${dayLabel}-${sIdx}`}
                          className={`pl-tt-cell${slot.label ? ' is-break' : ''}${
                            isNowCell ? ' is-now' : ''
                          }`}
                          style={
                            pastel
                              ? {
                                  background: pastel.bg,
                                  borderLeftColor: pastel.border,
                                }
                              : undefined
                          }
                        >
                          {timetableEditMode ? (
                            slot.label ? (
                              <span>{slot.label}</span>
                            ) : (
                              <InlineDraftCell
                                value={rawSubj}
                                allowEmpty
                                list="pl-schedule-subjects"
                                className="pl-tt-input"
                                placeholder="—"
                                ariaLabel={`${dayLabel} ${slot.start} to ${slot.end}`}
                                onCommit={(val) => onUpdateScheduleCell(sIdx, dIdx, val)}
                              />
                            )
                          ) : slot.label ? (
                            <span>{slot.label}</span>
                          ) : (
                            <>
                              <span>{rawSubj || '—'}</span>
                              {isNowCell && <span className="pl-tt-now-tag">NOW</span>}
                            </>
                          )}
                        </div>
                      )
                    })}
                  </div>
                ))}
              </div>
            </div>

            {timetableEditMode && (
              <div className="pl-tt-foot">
                <button type="button" className="pl-ghost-btn" onClick={onAddSlot}>
                  + Add time slot
                </button>
              </div>
            )}
          </div>
        </SmoothCollapse>
      </article>

      {/* Lightweight Creation / Edit Modal */}
      {modal && (
        <PlanningModal
          state={modal}
          subjects={subjects}
          onClose={() => setModal(null)}
          onAddTask={onAddTask}
          onUpdateTask={onUpdateTask}
          onAddEvent={onAddEvent}
          onUpdateEvent={onUpdateEvent}
        />
      )}

      {/* Vacations Modal */}
      {vacationsModalOpen && (
        <VacationsModal
          defaultDate={selectedDay || today}
          vacations={sortedVacations}
          onClose={() => setVacationsModalOpen(false)}
          onAddVacation={onAddVacation}
          onDeleteVacation={onDeleteVacation}
        />
      )}
    </section>
  )
}

function VacationsModal({
  defaultDate,
  vacations,
  onClose,
  onAddVacation,
  onDeleteVacation,
}: {
  defaultDate: string
  vacations: VacationPeriod[]
  onClose: () => void
  onAddVacation?: (draft: Omit<VacationPeriod, 'id'>) => void
  onDeleteVacation?: (id: string) => void
}) {
  const [name, setName] = useState('')
  const [startDate, setStartDate] = useState(defaultDate)
  const [endDate, setEndDate] = useState(defaultDate)
  const [error, setError] = useState('')
  const [modalShake, triggerModalShake] = useTransientFlag(240)
  const nameRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    nameRef.current?.focus()
  }, [])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const handleSubmit = (e: React.FormEvent): void => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setError('Enter a vacation name.')
      triggerModalShake()
      nameRef.current?.focus()
      return
    }
    if (!startDate || !endDate) {
      setError('Select both start and end dates.')
      triggerModalShake()
      return
    }
    if (endDate < startDate) {
      setError('End date must be on or after start date.')
      triggerModalShake()
      return
    }
    onAddVacation?.({ name: trimmed, startDate, endDate })
    setName('')
    setStartDate(defaultDate)
    setEndDate(defaultDate)
    setError('')
    nameRef.current?.focus()
  }

  return (
    <ModalPortal>
      <div
        className="pl-modal-backdrop dos-backdrop-enter"
        role="dialog"
        aria-modal="true"
        aria-label="Manage vacations"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose()
        }}
      >
        <div className={`pl-modal dos-modal-enter${modalShake ? ' dos-shake' : ''}`}>
          <div className="pl-modal__head">
            <h2 className="pl-modal__title">Vacations</h2>
            <button
              type="button"
              className="pl-icon-btn"
              aria-label="Close modal"
              onClick={onClose}
            >
              ×
            </button>
          </div>

          <form className="pl-modal__form" onSubmit={handleSubmit}>
            <div className="pl-modal__body">
              <label className="pl-field">
                <span className="pl-label">Name</span>
                <input
                  ref={nameRef}
                  type="text"
                  className="pl-input"
                  placeholder="Easter break…"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value)
                    if (error) setError('')
                  }}
                />
              </label>

              <div className="pl-field-row">
                <label className="pl-field">
                  <span className="pl-label">Start date</span>
                  <input
                    type="date"
                    className="pl-input"
                    value={startDate}
                    onChange={(e) => {
                      const next = e.target.value
                      setStartDate(next)
                      if (endDate && endDate < next) setEndDate(next)
                      if (error) setError('')
                    }}
                  />
                </label>
                <label className="pl-field">
                  <span className="pl-label">End date</span>
                  <input
                    type="date"
                    className="pl-input"
                    value={endDate}
                    min={startDate}
                    onChange={(e) => {
                      setEndDate(e.target.value)
                      if (error) setError('')
                    }}
                  />
                </label>
              </div>

              {error && <p className="pl-error">{error}</p>}

              <div className="pl-vacation-list">
                {vacations.length === 0 ? (
                  <p className="pl-card__meta" style={{ margin: '6px 0' }}>
                    No vacation periods scheduled yet.
                  </p>
                ) : (
                  vacations.map((vac) => (
                    <div key={vac.id} className="pl-vacation-row">
                      <div className="pl-vacation-row__info">
                        <span className="pl-vacation-row__name">{vac.name}</span>
                        <span className="pl-vacation-row__dates">
                          {vac.startDate} → {vac.endDate}
                        </span>
                      </div>
                      <HoldToConfirmButton
                        holdMs={750}
                        compact
                        label="Delete"
                        holdingLabel="Hold…"
                        ariaLabel={`Delete ${vac.name}`}
                        title="Hold to delete vacation"
                        onConfirm={() => onDeleteVacation?.(vac.id)}
                      />
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="pl-modal__foot">
              <button type="button" className="pl-ghost-btn" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="pl-primary-btn">
                Add vacation
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  )
}

function PlanningModal({
  state,
  subjects,
  onClose,
  onAddTask,
  onUpdateTask,
  onAddEvent,
  onUpdateEvent,
}: {
  state: ModalState
  subjects: string[]
  onClose: () => void
  onAddTask: (draft: TaskDraft) => void
  onUpdateTask: (id: string, patch: Partial<Omit<Task, 'id'>>) => void
  onAddEvent: (
    title: string,
    date: string,
    kind: EventKind,
    time?: string,
    endDate?: string,
  ) => void
  onUpdateEvent: (id: string, patch: Partial<Omit<CalendarEvent, 'id'>>) => void
}) {
  const isEditingTask = Boolean(state.editingTask)
  const isEditingEvent = Boolean(state.editingEvent)
  const isEditing = isEditingTask || isEditingEvent

  const [tab, setTab] = useState<ModalTab>(state.tab)
  const [title, setTitle] = useState(
    state.editingTask?.title ?? state.editingEvent?.title ?? '',
  )
  const [date, setDate] = useState(
    state.editingTask?.date ?? state.editingEvent?.date ?? state.defaultDate,
  )
  const [endDate, setEndDate] = useState(state.editingEvent?.endDate ?? '')
  const [time, setTime] = useState(
    state.editingTask?.time ?? state.editingEvent?.time ?? state.defaultTime ?? '',
  )
  const [endTime, setEndTime] = useState(state.editingTask?.endTime ?? '')
  const [taskType, setTaskType] = useState<ModalTaskType>(
    state.editingTask?.type === 'class' ? 'class' : 'personal',
  )
  const [subject, setSubject] = useState(
    state.editingTask?.subject ?? subjects[0] ?? '',
  )
  const [priority, setPriority] = useState<TaskPriority>(
    state.editingTask?.priority ?? 'mid',
  )
  const [eventKind, setEventKind] = useState<EventKind>(
    state.editingEvent?.kind ?? 'event',
  )
  const [error, setError] = useState('')
  const [modalShake, triggerModalShake] = useTransientFlag(240)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [tab])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const handleSubmit = (e: React.FormEvent): void => {
    e.preventDefault()
    const trimmed = title.trim()
    if (!trimmed) {
      setError('Enter a title.')
      triggerModalShake()
      inputRef.current?.focus()
      return
    }
    const resolvedDate = date || state.defaultDate

    if (tab === 'task') {
      if (taskType === 'exam' && !isEditingTask) {
        onAddEvent(trimmed, resolvedDate, 'exam', time || undefined)
        onClose()
        return
      }
      const mappedType: TaskType = taskType === 'class' ? 'class' : 'personal'
      if (state.editingTask) {
        onUpdateTask(state.editingTask.id, {
          title: trimmed,
          date: resolvedDate,
          time: time || undefined,
          endTime: endTime || undefined,
          type: mappedType,
          subject: mappedType === 'class' ? subject || undefined : undefined,
          priority,
        })
      } else {
        onAddTask({
          title: trimmed,
          date: resolvedDate,
          time: time || undefined,
          endTime: endTime || undefined,
          type: mappedType,
          subject: mappedType === 'class' ? subject || undefined : undefined,
          priority,
        })
      }
      onClose()
      return
    }

    if (state.editingEvent) {
      onUpdateEvent(state.editingEvent.id, {
        title: trimmed,
        date: resolvedDate,
        endDate: endDate && endDate >= resolvedDate ? endDate : undefined,
        time: time || undefined,
        kind: eventKind,
      })
    } else {
      onAddEvent(
        trimmed,
        resolvedDate,
        eventKind,
        time || undefined,
        endDate && endDate >= resolvedDate ? endDate : undefined,
      )
    }
    onClose()
  }

  return (
    <ModalPortal>
      <div
        className="pl-modal-backdrop dos-backdrop-enter"
        role="dialog"
        aria-modal="true"
        aria-label={isEditing ? 'Edit item' : 'Create task or event'}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose()
        }}
      >
        <div className={`pl-modal dos-modal-enter${modalShake ? ' dos-shake' : ''}`}>
          <div className="pl-modal__head">
            <h2 className="pl-modal__title">
              {isEditingTask ? 'Edit task' : isEditingEvent ? 'Edit event' : 'New item'}
            </h2>
            <button
              type="button"
              className="pl-icon-btn"
              aria-label="Close modal"
              onClick={onClose}
            >
              ×
            </button>
          </div>

          <form className="pl-modal__form" onSubmit={handleSubmit}>
            <div className="pl-modal__body">
              {!isEditing && (
              <div className="pl-segmented" role="tablist" aria-label="Item type">
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'task'}
                  className={`pl-segmented__btn${tab === 'task' ? ' is-active' : ''}`}
                  onClick={() => setTab('task')}
                >
                  Task
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'event'}
                  className={`pl-segmented__btn${tab === 'event' ? ' is-active' : ''}`}
                  onClick={() => setTab('event')}
                >
                  Event / Exam
                </button>
              </div>
            )}

            <label className="pl-field">
              <span className="pl-label">Title</span>
              <input
                ref={inputRef}
                type="text"
                className="pl-input"
                placeholder={tab === 'task' ? 'Finish physics worksheet…' : 'Calculus midterm…'}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value)
                  if (error) setError('')
                }}
              />
            </label>

            <div className="pl-field-row">
              <label className="pl-field">
                <span className="pl-label">Date</span>
                <input
                  type="date"
                  className="pl-input"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </label>

              {tab === 'event' ? (
                <label className="pl-field">
                  <span className="pl-label">End date (optional)</span>
                  <input
                    type="date"
                    className="pl-input"
                    value={endDate}
                    min={date}
                    onChange={(e) => setEndDate(e.target.value)}
                  />
                </label>
              ) : (
                <label className="pl-field">
                  <span className="pl-label">Priority</span>
                  <select
                    className="pl-select"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as TaskPriority)}
                  >
                    <option value="low">Low</option>
                    <option value="mid">Mid</option>
                    <option value="high">High</option>
                  </select>
                </label>
              )}
            </div>

            <div className="pl-field-row">
              <label className="pl-field">
                <span className="pl-label">Start time (optional)</span>
                <input
                  type="time"
                  className="pl-input"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                />
              </label>

              {tab === 'task' ? (
                <label className="pl-field">
                  <span className="pl-label">End time (optional)</span>
                  <input
                    type="time"
                    className="pl-input"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                  />
                </label>
              ) : (
                <label className="pl-field">
                  <span className="pl-label">Kind</span>
                  <select
                    className="pl-select"
                    value={eventKind}
                    onChange={(e) => setEventKind(e.target.value as EventKind)}
                  >
                    <option value="event">Event</option>
                    <option value="exam">Exam</option>
                  </select>
                </label>
              )}
            </div>

            {tab === 'task' && (
              <div className="pl-field-row">
                <label className="pl-field">
                  <span className="pl-label">Type</span>
                  <select
                    className="pl-select"
                    value={taskType}
                    onChange={(e) => setTaskType(e.target.value as ModalTaskType)}
                  >
                    <option value="personal">Personal</option>
                    <option value="class">Class</option>
                    {!isEditingTask && <option value="exam">Exam</option>}
                  </select>
                </label>

                {(taskType === 'class' || taskType === 'exam') && subjects.length > 0 && (
                  <label className="pl-field">
                    <span className="pl-label">Subject</span>
                    <select
                      className="pl-select"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                    >
                      {subjects.map((subj) => (
                        <option key={subj} value={subj}>
                          {subj}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            )}

              {error && <p className="pl-error">{error}</p>}
            </div>

            <div className="pl-modal__foot">
              <button type="button" className="pl-ghost-btn" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="pl-primary-btn">
                {isEditing ? 'Save changes' : tab === 'event' ? 'Add event' : 'Add task'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  )
}
