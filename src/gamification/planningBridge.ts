import type { ScheduleFile, Task } from '../types'
import { parseLocalIsoDate } from './engine'
import type { AcademicSubject, ExamRecord, GamificationState } from './types'

export interface StatsDayBadge {
  id: string
  kind: 'gym' | 'club' | 'study' | 'ioai' | 'reading' | 'rest'
  label: string
  creditsLabel: string
}

const SUBJECT_KEYWORD_RULES: ReadonlyArray<{ slug: string; keywords: readonly string[] }> = [
  {
    slug: 'mathematics-ii',
    keywords: ['math', 'matem', 'calc', 'algebr', 'integr', 'deriv'],
  },
  {
    slug: 'physics',
    keywords: ['phys', 'fisic', 'optic', 'mecanic', 'wave'],
  },
  {
    slug: 'history-of-philosophy',
    keywords: ['filo', 'phil', 'kant', 'plat', 'aristot'],
  },
  {
    slug: 'history-of-spain',
    keywords: ['espana', 'spain', 'historia de esp', 'historia', 'history'],
  },
  {
    slug: 'english-ii',
    keywords: ['engl', 'ingl'],
  },
  {
    slug: 'spanish-language-ii',
    keywords: ['leng', 'castell', 'span', 'sintax', 'literat'],
  },
  {
    slug: 'technical-drawing-ii',
    keywords: ['dibu', 'draw', 'diedr', 'axonom', 'tangenc'],
  },
  {
    slug: 'computer-science-digitalization',
    keywords: ['info', 'comp', 'digit', 'tic'],
  },
]

const HH_MM_RE = /^\d{1,2}:\d{2}$/

function normalizeForMatching(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function parseTimeToMinutes(value?: string): number | null {
  if (!value || !HH_MM_RE.test(value)) return null
  const [hoursStr, minsStr] = value.split(':')
  const hours = Number(hoursStr)
  const mins = Number(minsStr)
  if (!Number.isInteger(hours) || !Number.isInteger(mins)) return null
  if (hours < 0 || mins < 0 || mins > 59) return null
  if (hours > 24 || (hours === 24 && mins > 0)) return null
  return hours * 60 + mins
}

/**
 * Matches free-form text (subject or task/event title) to an existing AcademicSubject slug.
 * Normalizes NFD accents and checks exact slug/name substrings before ES/EN keyword rules.
 */
export function matchSubjectSlugFromText(
  text: string,
  subjects: AcademicSubject[],
): string | null {
  const normalized = normalizeForMatching(text)
  if (!normalized || subjects.length === 0) return null

  const availableSlugs = new Set(subjects.map((subject) => subject.slug))

  for (const subject of subjects) {
    const slugNorm = normalizeForMatching(subject.slug)
    const nameNorm = normalizeForMatching(subject.name)
    if ((slugNorm && normalized.includes(slugNorm)) || (nameNorm && normalized.includes(nameNorm))) {
      return subject.slug
    }
  }

  for (const rule of SUBJECT_KEYWORD_RULES) {
    if (!availableSlugs.has(rule.slug)) continue
    if (rule.keywords.some((keyword) => normalized.includes(keyword))) {
      return rule.slug
    }
  }

  return null
}

/** Computes scheduled task duration in minutes, falling back to 45 minutes if absent/invalid. */
export function computeTaskDurationMinutes(task: Task): number {
  const startMins = parseTimeToMinutes(task.time)
  const endMins = parseTimeToMinutes(task.endTime)
  if (startMins !== null && endMins !== null && endMins > startMins) {
    return endMins - startMins
  }
  return 45
}

/**
 * Finds the best unsettled ExamRecord for a study task, preferring the earliest exam
 * on or after `task.date` and falling back to the earliest unsettled exam for that subject.
 */
export function findTargetExamForStudyTask(
  task: Task,
  exams: ExamRecord[],
  subjects: AcademicSubject[],
): ExamRecord | null {
  const slug = matchSubjectSlugFromText([task.subject ?? '', task.title].join(' '), subjects)
  if (!slug) return null

  const unsettled = exams
    .filter((exam) => !exam.settledAt && exam.subjectSlug === slug)
    .sort((a, b) => a.examDate.localeCompare(b.examDate))

  if (unsettled.length === 0) return null

  const upcoming = unsettled.find((exam) => exam.examDate >= task.date)
  return upcoming ?? unsettled[0] ?? null
}

export interface ScheduleSlotMatch {
  start: string
  end: string
  subjectName: string
  slotIndex: number
}

/**
 * Finds the first class slot on the weekday of `dateIso` matching the given subject slug or exam title.
 * Returns null for weekends (Sat/Sun), invalid dates, or subjects absent from that day's timetable.
 */
export function findScheduleSlotForExam(
  dateIso: string,
  subjectOrTitle: string,
  schedule: ScheduleFile,
  subjects: AcademicSubject[],
): ScheduleSlotMatch | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return null
  const parsedDate = parseLocalIsoDate(dateIso)
  if (Number.isNaN(parsedDate.getTime())) return null

  const weekdayIdx = (parsedDate.getDay() + 6) % 7 // 0 = Mon .. 4 = Fri, 5 = Sat, 6 = Sun
  if (weekdayIdx > 4) return null

  const targetSlug = subjects.some((s) => s.slug === subjectOrTitle)
    ? subjectOrTitle
    : matchSubjectSlugFromText(subjectOrTitle, subjects)
  if (!targetSlug) return null

  for (let slotIndex = 0; slotIndex < schedule.slots.length; slotIndex += 1) {
    const slot = schedule.slots[slotIndex]
    if (!slot || slot.label) continue
    const cell = schedule.grid[slotIndex]?.[weekdayIdx]
    if (cell && matchSubjectSlugFromText(cell, subjects) === targetSlug) {
      return {
        start: slot.start,
        end: slot.end,
        subjectName: cell,
        slotIndex,
      }
    }
  }

  return null
}

/** Calculates credits awarded for an IOAI study task (clamped integer in 10..25). */
export function calculateIoaiTaskCredits(minutes: number): number {
  if (!Number.isFinite(minutes)) return 10
  return Math.min(25, Math.max(10, Math.round(minutes * 0.4)))
}

function pushDayBadge(
  map: Map<string, StatsDayBadge[]>,
  date: string,
  badge: StatsDayBadge,
): void {
  if (!date) return
  const existing = map.get(date)
  if (existing) {
    existing.push(badge)
  } else {
    map.set(date, [badge])
  }
}

/**
 * Aggregates gamification activity per YYYY-MM-DD for calendar day badges.
 */
export function buildStatsCalendarBadges(state: GamificationState): Map<string, StatsDayBadge[]> {
  const badgesByDate = new Map<string, StatsDayBadge[]>()

  for (const session of state.gymSessions) {
    pushDayBadge(badgesByDate, session.date, {
      id: session.id,
      kind: 'gym',
      label: 'Gym Session',
      creditsLabel: `+${session.totalCredits} cr`,
    })
  }

  for (const session of state.clubSessions) {
    pushDayBadge(badgesByDate, session.date, {
      id: session.id,
      kind: 'club',
      label: 'Club GAM',
      creditsLabel: `+${session.totalCredits} cr`,
    })
  }

  for (const entry of state.ledger) {
    const frozenDelta = entry.meta?.frozenDelta
    if (entry.kind === 'collateral' && typeof frozenDelta === 'number' && frozenDelta > 0) {
      const cleanLabel =
        entry.label.replace(/^Exam study frozen \(\+\d+\s*cr\):\s*/i, '').trim() || 'Exam Study'
      pushDayBadge(badgesByDate, entry.date, {
        id: entry.id,
        kind: 'study',
        label: cleanLabel,
        creditsLabel: `+${frozenDelta}f cr`,
      })
      continue
    }

    const taskId = entry.meta?.taskId
    if (typeof taskId === 'string' && taskId.length > 0 && entry.amount > 0) {
      const cleanLabel = entry.label.replace(/^IOAI study task:\s*/i, '').trim() || 'IOAI Study'
      pushDayBadge(badgesByDate, entry.date, {
        id: entry.id,
        kind: 'ioai',
        label: cleanLabel,
        creditsLabel: `+${entry.amount} cr`,
      })
    }
  }

  for (const deliverable of state.ioaiDeliverables) {
    pushDayBadge(badgesByDate, deliverable.date, {
      id: deliverable.id,
      kind: 'ioai',
      label: deliverable.title || 'IOAI Deliverable',
      creditsLabel: `+${deliverable.creditsAwarded} cr`,
    })
  }

  for (const checkin of Object.values(state.checkins)) {
    if (checkin.readingDone) {
      pushDayBadge(badgesByDate, checkin.date, {
        id: `read-${checkin.date}`,
        kind: 'reading',
        label: 'Daily Reading',
        creditsLabel: '+8 cr',
      })
    }
    if (checkin.dayType === 'rest') {
      pushDayBadge(badgesByDate, checkin.date, {
        id: `rest-${checkin.date}`,
        kind: 'rest',
        label: 'Honest Rest',
        creditsLabel: '0 cr',
      })
    }
  }

  return badgesByDate
}
