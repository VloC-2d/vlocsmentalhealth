import { useRef, useState } from 'react'
import {
  GRADE_TRAFFIC_HEX,
  getGradeTrafficTone,
  getSubjectAccentColor,
} from '../gamification/academicEngine'
import { hexToRgba } from '../gamification/GradeExamModal'
import type { StatsDayBadge } from '../gamification/planningBridge'
import type { AcademicSubject, ExamRecord } from '../gamification/types'
import { addDays, fromISODate, minutesOf, startOfWeek, toISODate } from '../lib/dates'
import type { CalendarEvent, Task, TaskDraft, TaskType } from '../types'
import { TaskComposer } from './BentoWidgets'
import './planning.css'

const HOUR_START = 8
const HOUR_END = 22 // exclusive
const ROW_H = 44

const HOURS: number[] = Array.from({ length: HOUR_END - HOUR_START }, (_, i) => HOUR_START + i)

const WEEKDAY_FMT = new Intl.DateTimeFormat('en-GB', { weekday: 'short' })
const RANGE_FMT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' })

const POPUP_W = 340
const POPUP_H = 360

function taskType(task: Task): TaskType {
  return task.type ?? 'personal'
}

function blockDurationMinutes(task: Task): number {
  if (!task.time || !task.endTime) return 60
  const start = minutesOf(task.time)
  const end = minutesOf(task.endTime)
  return Math.max(20, end - start)
}

function minutesToHHMM(m: number): string {
  const clamped = Math.max(0, Math.min(24 * 60 - 1, Math.round(m)))
  return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`
}

function isTimedSingleDayExam(ev: CalendarEvent): boolean {
  return ev.kind === 'exam' && Boolean(ev.time) && (!ev.endDate || ev.endDate <= ev.date)
}

interface WeekEventBar {
  event: CalendarEvent
  startCol: number
  endCol: number
}

interface DragTarget {
  dayIdx: number
  minutes: number
  mode: 'move' | 'resize'
  durationMin: number
}

export function WeeklyTimeline({
  tasks,
  events,
  today,
  subjects,
  statsBadgesByDay,
  examsById,
  subjectsBySlug,
  selectedDay,
  onSelectDay,
  onQuickCreateTask,
  onGradeExam,
  onAddTask,
  onUpdateTask,
}: {
  tasks: Task[]
  events: CalendarEvent[]
  today: string
  subjects: string[]
  statsBadgesByDay?: Map<string, StatsDayBadge[]>
  examsById?: Map<string, ExamRecord>
  subjectsBySlug?: Map<string, AcademicSubject>
  selectedDay?: string
  onSelectDay?: (iso: string) => void
  onQuickCreateTask?: (date: string, time?: string) => void
  onGradeExam?: (ev: CalendarEvent) => void
  onAddTask: (draft: TaskDraft) => void
  onUpdateTask: (id: string, patch: Partial<Omit<Task, 'id'>>) => void
}) {
  const [weekCursor, setWeekCursor] = useState<Date>(() => startOfWeek(fromISODate(today)))
  const [quick, setQuick] = useState<{ date: string; time: string } | null>(null)
  const [quickTitle, setQuickTitle] = useState('')
  const [dragTarget, setDragTarget] = useState<DragTarget | null>(null)
  const [editTask, setEditTask] = useState<Task | null>(null)
  const [editAnchor, setEditAnchor] = useState<{ left: number; top: number } | null>(null)
  const daysRef = useRef<HTMLDivElement>(null)
  const lastDragEndRef = useRef(0)

  const weekStartIso = toISODate(weekCursor)
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekCursor, i))
  const dayIsos = days.map((d) => toISODate(d))
  const weekEndIso = dayIsos[6] ?? weekStartIso
  const dayIndexByIso = new Map(dayIsos.map((iso, idx) => [iso, idx]))

  const stepWeek = (delta: number): void => {
    setWeekCursor((prev) => addDays(prev, delta * 7))
    setQuick(null)
  }

  const pointerToSlot = (clientX: number, clientY: number): { dayIdx: number; minutes: number } | null => {
    const rect = daysRef.current?.getBoundingClientRect()
    if (!rect) return null
    const colW = rect.width / 7
    const rawDay = Math.floor((clientX - rect.left) / colW)
    const dayIdx = Math.max(0, Math.min(6, rawDay))
    const rawMin = HOUR_START * 60 + ((clientY - rect.top) / ROW_H) * 60
    const snapped = Math.round(rawMin / 15) * 15
    const minutes = Math.max(HOUR_START * 60, Math.min(HOUR_END * 60 - 15, snapped))
    return { dayIdx, minutes }
  }

  const openEdit = (task: Task, rect: DOMRect): void => {
    let left = rect.right + 8
    if (left + POPUP_W > window.innerWidth - 8) left = rect.left - POPUP_W - 8
    if (left < 8) left = 8
    let top = rect.top
    if (top + POPUP_H > window.innerHeight - 8) top = window.innerHeight - POPUP_H - 8
    if (top < 8) top = 8
    setEditTask(task)
    setEditAnchor({ left, top })
  }

  const handleBlockPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    task: Task,
  ): void => {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const rect = e.currentTarget.getBoundingClientRect()
    const mode: 'move' | 'resize' = rect.bottom - e.clientY <= 9 ? 'resize' : 'move'
    const startX = e.clientX
    const startY = e.clientY
    let moved = false

    const onMove = (ev: PointerEvent): void => {
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 4) moved = true
      if (!moved) return
      const t = pointerToSlot(ev.clientX, ev.clientY)
      if (t) setDragTarget({ dayIdx: t.dayIdx, minutes: t.minutes, mode, durationMin: blockDurationMinutes(task) })
    }

    const onUp = (ev: PointerEvent): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      setDragTarget(null)
      lastDragEndRef.current = performance.now()
      if (!moved) {
        openEdit(task, rect)
        return
      }
      const t = pointerToSlot(ev.clientX, ev.clientY)
      if (!t) return
      if (mode === 'move') {
        const patch: Partial<Omit<Task, 'id'>> = {
          date: dayIsos[t.dayIdx],
          time: minutesToHHMM(t.minutes),
        }
        if (task.time && task.endTime) {
          const dur = minutesOf(task.endTime) - minutesOf(task.time)
          patch.endTime = minutesToHHMM(t.minutes + dur)
        }
        onUpdateTask(task.id, patch)
      } else if (task.time) {
        const startMin = minutesOf(task.time)
        const endMin = Math.max(startMin + 15, t.minutes)
        onUpdateTask(task.id, { endTime: minutesToHHMM(endMin) })
      }
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  // Spanning / all-day events clipped to this week (excluding timed single-day exams).
  const eventBars: WeekEventBar[] = []
  const timedExamsByDay = new Map<string, CalendarEvent[]>()
  for (const ev of events) {
    if (isTimedSingleDayExam(ev)) {
      if (dayIndexByIso.has(ev.date)) {
        const list = timedExamsByDay.get(ev.date) ?? []
        list.push(ev)
        timedExamsByDay.set(ev.date, list)
      }
      continue
    }
    const start = ev.date
    const end = ev.endDate ?? ev.date
    if (end < weekStartIso || start > weekEndIso) continue
    const clippedStart = start < weekStartIso ? weekStartIso : start
    const clippedEnd = end > weekEndIso ? weekEndIso : end
    const startCol = dayIndexByIso.get(clippedStart)
    const endCol = dayIndexByIso.get(clippedEnd)
    if (startCol === undefined || endCol === undefined) continue
    eventBars.push({ event: ev, startCol, endCol })
  }

  const tasksByDay = new Map<string, Task[]>()
  for (const t of tasks) {
    if (!dayIndexByIso.has(t.date)) continue
    const list = tasksByDay.get(t.date) ?? []
    list.push(t)
    tasksByDay.set(t.date, list)
  }

  const untimedByDay = (iso: string): Task[] =>
    (tasksByDay.get(iso) ?? []).filter((t) => !t.time)

  const timedByDay = (iso: string): Task[] =>
    (tasksByDay.get(iso) ?? []).filter((t) => Boolean(t.time))

  const beginQuick = (date: string, hour: number): void => {
    setQuick({ date, time: `${String(hour).padStart(2, '0')}:00` })
    setQuickTitle('')
  }

  const commitQuick = (): void => {
    if (!quick) return
    const title = quickTitle.trim()
    if (title) {
      onAddTask({ title, type: 'personal', date: quick.date, time: quick.time, priority: 'mid' })
    }
    setQuick(null)
    setQuickTitle('')
  }

  const rangeLabel = `${RANGE_FMT.format(weekCursor)} – ${RANGE_FMT.format(days[6] ?? weekCursor)}`

  return (
    <div className="dlab-week dlab-week--dual">
      <div className="dlab-week__head">
        <div className="dlab-week__title">
          <h2 className="dlab-surface-card__title">Week</h2>
          <span className="dlab-mono-label">{rangeLabel}</span>
        </div>
        <div className="dlab-week__nav">
          <button type="button" className="dlab-dark-btn" onClick={() => stepWeek(-1)} aria-label="Previous week">
            ‹
          </button>
          <button
            type="button"
            className="dlab-dark-btn"
            onClick={() => setWeekCursor(startOfWeek(fromISODate(today)))}
          >
            This week
          </button>
          <button type="button" className="dlab-dark-btn" onClick={() => stepWeek(1)} aria-label="Next week">
            ›
          </button>
        </div>
      </div>

      {/* Day header */}
      <div className="dlab-week__dayhead">
        <div className="dlab-week__gutter" />
        {days.map((d) => {
          const iso = toISODate(d)
          const count = (tasksByDay.get(iso) ?? []).filter((t) => !t.done).length
          const dayStats = statsBadgesByDay?.get(iso) ?? []
          const isSelected = selectedDay === iso
          return (
            <button
              key={iso}
              type="button"
              onClick={() => onSelectDay?.(iso)}
              onDoubleClick={() => onQuickCreateTask?.(iso)}
              className={`dlab-week__daycell${iso === today ? ' is-today' : ''}${
                isSelected ? ' is-selected' : ''
              }`}
            >
              <span className="dlab-week__dayname">{WEEKDAY_FMT.format(d).toUpperCase()}</span>
              <span className="dlab-week__daynum">{d.getDate()}</span>
              {count > 0 && <span className="dlab-week__daycount">{count}</span>}
              {dayStats.length > 0 && (
                <div
                  className="dlab-week__stats-strip"
                  title={dayStats.map((b) => `${b.label} (${b.creditsLabel})`).join(' · ')}
                >
                  {dayStats.slice(0, 2).map((b) => (
                    <span key={b.id} className="dlab-stats-badge is-compact">
                      {b.creditsLabel}
                    </span>
                  ))}
                  {dayStats.length > 2 && (
                    <span className="dlab-stats-badge is-compact">+{dayStats.length - 2}</span>
                  )}
                </div>
              )}
            </button>
          )
        })}
      </div>

      {/* All-day: spanning events + untimed tasks */}
      {(eventBars.length > 0 || dayIsos.some((iso) => untimedByDay(iso).length > 0)) && (
        <div className="dlab-week__allday">
          {eventBars.length > 0 && (
            <div
              className="dlab-week__span-grid"
              style={{ gridTemplateRows: `repeat(${eventBars.length}, auto)` }}
            >
              {eventBars.map((bar, idx) => {
                const isExam = bar.event.kind === 'exam'
                const linkedExam =
                  isExam && bar.event.linkedExamId
                    ? examsById?.get(bar.event.linkedExamId)
                    : undefined
                const subjSlug = linkedExam?.subjectSlug ?? bar.event.subjectSlug ?? ''
                const accent = subjSlug ? getSubjectAccentColor(subjSlug) : undefined
                const isSettled = Boolean(
                  linkedExam?.settledAt &&
                    linkedExam.grade !== null &&
                    linkedExam.grade !== undefined,
                )
                const subjIsBoss = subjSlug
                  ? (subjectsBySlug?.get(subjSlug)?.isBoss ?? false)
                  : false
                const toneHex =
                  isSettled && linkedExam?.grade !== null && linkedExam?.grade !== undefined
                    ? GRADE_TRAFFIC_HEX[getGradeTrafficTone(linkedExam.grade, subjIsBoss)]
                    : undefined

                return (
                  <div
                    key={bar.event.id}
                    className={`dlab-week__span${isExam ? ' is-exam' : ''}`}
                    style={{
                      gridColumn: `${bar.startCol + 2} / ${bar.endCol + 3}`,
                      gridRow: idx + 1,
                      ...(isExam && accent
                        ? { borderLeftColor: accent, borderLeftWidth: '2px' }
                        : {}),
                    }}
                    title={`${bar.event.title} (${bar.event.date}${bar.event.endDate ? ` – ${bar.event.endDate}` : ''})`}
                  >
                    <span className="dlab-week__span-label">{bar.event.title}</span>
                    {isExam && onGradeExam && (
                      <button
                        type="button"
                        className={`dlab-week__exam-grade-btn${isSettled ? ' is-graded' : ''}`}
                        style={
                          isSettled && toneHex
                            ? {
                                borderColor: hexToRgba(toneHex, 0.55),
                                backgroundColor: hexToRgba(toneHex, 0.16),
                                color: toneHex,
                              }
                            : undefined
                        }
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation()
                          onGradeExam(bar.event)
                        }}
                        title={
                          isSettled && linkedExam?.grade !== null && linkedExam?.grade !== undefined
                            ? `Edit grade (${linkedExam.grade})`
                            : 'Grade exam'
                        }
                      >
                        {isSettled && linkedExam?.grade !== null && linkedExam?.grade !== undefined
                          ? linkedExam.grade.toFixed(1)
                          : 'Grade'}
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          <div className="dlab-week__allday-grid">
            <div className="dlab-week__allday-gutter">ALL-DAY</div>
            {dayIsos.map((iso) => (
              <div
                key={iso}
                className="dlab-week__allday-cell"
                onDoubleClick={(e) => {
                  if (e.target === e.currentTarget) onQuickCreateTask?.(iso)
                }}
              >
                {untimedByDay(iso).map((t) => (
                  <span
                    key={t.id}
                    className={`dlab-week__chip is-${taskType(t)}${t.done ? ' is-done' : ''}`}
                    title={t.title}
                    onClick={(e) =>
                      openEdit(t, (e.currentTarget as HTMLElement).getBoundingClientRect())
                    }
                  >
                    {t.title}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Time grid */}
      <div className="dlab-week__body">
        <div className="dlab-week__gutter dlab-week__gutter--hours">
          {HOURS.map((h) => (
            <div key={h} className="dlab-week__hourlabel" style={{ height: ROW_H }}>
              {String(h).padStart(2, '0')}:00
            </div>
          ))}
        </div>

        <div className={`dlab-week__days${dragTarget ? ' is-dragging' : ''}`} ref={daysRef}>
          {dayIsos.map((iso, dayIdx) => (
            <div key={iso} className={`dlab-week__day${iso === today ? ' is-today' : ''}`}>
              {HOURS.map((h) => {
                const time = `${String(h).padStart(2, '0')}:00`
                const isQuick = quick?.date === iso && quick?.time === time
                if (isQuick) {
                  return (
                    <div key={h} className="dlab-week__slot is-quick" style={{ height: ROW_H }}>
                      <input
                        autoFocus
                        type="text"
                        className="dlab-inline-input dlab-week__quick-input"
                        placeholder="New task…"
                        value={quickTitle}
                        onChange={(e) => setQuickTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            commitQuick()
                          } else if (e.key === 'Escape') {
                            setQuick(null)
                            setQuickTitle('')
                          }
                        }}
                        onBlur={commitQuick}
                      />
                    </div>
                  )
                }
                return (
                  <button
                    key={h}
                    type="button"
                    className="dlab-week__slot"
                    style={{ height: ROW_H }}
                    onClick={() => {
                      if (performance.now() - lastDragEndRef.current < 300) return
                      if (onQuickCreateTask) {
                        onSelectDay?.(iso)
                      } else {
                        beginQuick(iso, h)
                      }
                    }}
                    onDoubleClick={() => {
                      if (performance.now() - lastDragEndRef.current < 300) return
                      onQuickCreateTask?.(iso, time)
                    }}
                    aria-label={`Add task on ${iso} at ${time}`}
                  />
                )
              })}

              {dragTarget?.dayIdx === dayIdx &&
                (dragTarget.mode === 'move' ? (
                  <div
                    className="dlab-week__draghint"
                    style={{
                      top: ((dragTarget.minutes - HOUR_START * 60) / 60) * ROW_H,
                      height: Math.max(22, (dragTarget.durationMin / 60) * ROW_H),
                    }}
                    aria-hidden="true"
                  />
                ) : (
                  <div
                    className="dlab-week__draghint-line"
                    style={{ top: ((dragTarget.minutes - HOUR_START * 60) / 60) * ROW_H }}
                    aria-hidden="true"
                  />
                ))}

              {(timedExamsByDay.get(iso) ?? []).map((ev) => {
                const startMin = minutesOf(ev.time ?? `${HOUR_START}:00`)
                const duration = ev.endTime
                  ? Math.max(20, minutesOf(ev.endTime) - startMin)
                  : 55
                const top = Math.max(0, ((startMin - HOUR_START * 60) / 60) * ROW_H)
                const height = Math.max(22, (duration / 60) * ROW_H)
                const timeRange = `${ev.time}${ev.endTime ? `–${ev.endTime}` : ''}`
                const linkedExam = ev.linkedExamId ? examsById?.get(ev.linkedExamId) : undefined
                const subjSlug = linkedExam?.subjectSlug ?? ev.subjectSlug ?? ''
                const accent = subjSlug ? getSubjectAccentColor(subjSlug) : undefined
                const isSettled = Boolean(
                  linkedExam?.settledAt &&
                    linkedExam.grade !== null &&
                    linkedExam.grade !== undefined,
                )
                const subjIsBoss = subjSlug
                  ? (subjectsBySlug?.get(subjSlug)?.isBoss ?? false)
                  : false
                const toneHex =
                  isSettled && linkedExam?.grade !== null && linkedExam?.grade !== undefined
                    ? GRADE_TRAFFIC_HEX[getGradeTrafficTone(linkedExam.grade, subjIsBoss)]
                    : undefined

                return (
                  <div
                    key={ev.id}
                    className="dlab-week__exam-block"
                    style={{
                      top,
                      height,
                      ...(accent ? { borderLeftColor: accent } : {}),
                    }}
                    title={`EXAM · ${ev.title} (${timeRange})`}
                  >
                    <div className="dlab-week__exam-head">
                      <span
                        className="dlab-week__exam-badge"
                        style={accent ? { color: accent } : undefined}
                      >
                        EXAM
                      </span>
                      <span className="dlab-week__exam-time">{timeRange}</span>
                      {onGradeExam && (
                        <button
                          type="button"
                          className={`dlab-week__exam-grade-btn${isSettled ? ' is-graded' : ''}`}
                          style={
                            isSettled && toneHex
                              ? {
                                  borderColor: hexToRgba(toneHex, 0.55),
                                  backgroundColor: hexToRgba(toneHex, 0.16),
                                  color: toneHex,
                                }
                              : undefined
                          }
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation()
                            onGradeExam(ev)
                          }}
                          title={
                            isSettled &&
                            linkedExam?.grade !== null &&
                            linkedExam?.grade !== undefined
                              ? `Edit grade (${linkedExam.grade})`
                              : 'Grade exam'
                          }
                        >
                          {isSettled &&
                          linkedExam?.grade !== null &&
                          linkedExam?.grade !== undefined
                            ? linkedExam.grade.toFixed(1)
                            : 'Grade'}
                        </button>
                      )}
                    </div>
                    <span className="dlab-week__exam-title">{ev.title}</span>
                  </div>
                )
              })}

              {timedByDay(iso).map((t) => {
                const startMin = minutesOf(t.time ?? `${HOUR_START}:00`)
                const top = Math.max(0, ((startMin - HOUR_START * 60) / 60) * ROW_H)
                const height = Math.max(22, (blockDurationMinutes(t) / 60) * ROW_H)
                return (
                  <div
                    key={t.id}
                    className={`dlab-week__block is-${taskType(t)}${t.done ? ' is-done' : ''}`}
                    style={{ top, height }}
                    onPointerDown={(e) => handleBlockPointerDown(e, t)}
                    title={`${t.time}${t.endTime ? `–${t.endTime}` : ''} · ${t.title}`}
                  >
                    <span className="dlab-week__block-time">
                      {t.time}
                      {t.endTime ? `–${t.endTime}` : ''}
                    </span>
                    <span className="dlab-week__block-title">{t.title}</span>
                    <span className="dlab-week__resize-handle" aria-hidden="true" />
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      </div>

      {editTask && editAnchor && (
        <>
          <div className="dlab-popup-backdrop" onPointerDown={() => setEditTask(null)} />
          <div
            className="dlab-popup dlab-popup--dual"
            style={{ left: editAnchor.left, top: editAnchor.top }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setEditTask(null)
            }}
          >
            <TaskComposer
              subjects={subjects}
              defaultDate={editTask.date}
              initial={editTask}
              autoOpen
              onSave={(draft) => {
                onUpdateTask(editTask.id, {
                  title: draft.title,
                  type: draft.type ?? 'personal',
                  date: draft.date,
                  time: draft.time ?? undefined,
                  endTime: draft.endTime ?? undefined,
                  priority: draft.priority ?? 'mid',
                  subject: draft.subject ?? undefined,
                  deadline: draft.deadline ?? undefined,
                })
                setEditTask(null)
              }}
              onCancel={() => setEditTask(null)}
            />
          </div>
        </>
      )}
    </div>
  )
}
