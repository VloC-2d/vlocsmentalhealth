import { useEffect, useMemo, useRef, useState } from 'react'
import { addDays, fromISODate, minutesOf, monthKey, toISODate, weekdayIndex } from '../lib/dates'
import { useGlobalTimer } from '../lib/GlobalTimerContext'
import { useTheme } from '../lib/ThemeContext'
import { ModalPortal, useIsMobile } from '../components/ModalPortal'
import {
  ProgressButton,
  SmoothCollapse,
  useTabGlide,
  useTransientFlag,
} from '../components/MotionPrimitives'
import type {
  CalendarEvent,
  CalendarFile,
  CurriculumLessonRow,
  CurriculumResponse,
  EventKind,
  FinancesFile,
  HabitsFile,
  LearningProgressFile,
  Priority,
  ScheduleFile,
  TaskDraft,
  TasksFile,
  TransactionType,
  TypingProgressFile,
  WorkoutSession,
  WorkoutsFile,
} from '../types'
import { getSubjectAccentColor } from '../gamification/academicEngine'
import { createEmptyCheckin, getActiveComebacks, toLocalIsoDate } from '../gamification/engine'
import {
  computeDailyStreak,
  computeLiveRank,
  computeRadarAxes,
  type RadarTargetView,
} from '../gamification/hudAnalytics'
import {
  PlayerHexagonRadar,
  QuotaRingGauge,
  SegmentedBatteryBar,
} from '../gamification/HudVisuals'
import {
  computeEffectiveWeeklyQuota,
  findActiveVacationForDate,
} from '../gamification/planningBridge'
import { computeMentalAgilityDailyCap } from '../gamification/mentalAgilityEngine'
import type { StatsTab } from '../gamification/SystemHub'
import type { GemCategory } from '../gamification/types'
import type { UseGamificationReturn } from '../gamification/useGamification'
import { normalizeHabitDays } from './BentoWidgets'
import heroHandsUrl from './assets/hero-hands.jpg'
import heroOrbUrl from './assets/hero-orb.jpg'
import { pickRandomPhrase } from './phrases'
import { resolveTodaySplit } from './workoutsAdapter'
import './dashboard.css'

export interface DashboardViewProps {
  gamification: UseGamificationReturn
  tasksFile: { data: TasksFile }
  scheduleFile: { data: ScheduleFile }
  calendarFile: { data: CalendarFile }
  habitsFile: { data: HabitsFile }
  financesFile: { data: FinancesFile }
  workoutsFile: { data: WorkoutsFile }
  quickNotes: {
    data: string
    update: (next: string | ((prev: string) => string)) => void
  }
  learningProgress: { data: LearningProgressFile }
  liveTypingProgress: TypingProgressFile
  curriculum: CurriculumResponse | null
  nextLesson: CurriculumLessonRow | null
  now: Date
  today: string
  weekKey: string
  todayWeekday: number
  taskSubjectOptions: string[]
  heroVariant: 'hands' | 'orb'
  setHeroVariant: (variant: 'hands' | 'orb') => void
  phrase: string
  setPhrase: (updater: (prev: string) => string) => void
  openSection: (next: 'home' | 'study' | 'planning' | 'personal' | 'practice' | 'stats') => void
  openStatsSubView: (tab: StatsTab) => void
  onOpenPersonalSubView: (view: 'habits' | 'finances' | 'workouts' | 'projects') => void
  onOpenPractice: (tab?: 'typing' | 'zetamac' | 'timed' | 'whiteboard') => void
  onOpenCheckin: () => void
  onAddTask: (draft: TaskDraft) => void
  onToggleTask: (id: string) => void
  onAddEvent: (title: string, date: string, kind: EventKind, time?: string) => void
  onAddFinance: (label: string, amount: number, type: TransactionType, date?: string) => void
  onAddSession: (draft: Omit<WorkoutSession, 'id'>) => void
  onToggleHabit: (habitId: string, dayIdx: number) => void
  onCreateFastStudyNote?: (title: string, body: string) => void
  studyNotesPendingCount?: number
  onOpenGym?: () => void
  onOpenNightClose?: () => void
  onOpenShop?: () => void
  gymV3Summary?: {
    routineTitle: string
    statusKind: 'session' | 'rest' | 'gymnastics'
    activeLabel: string | null
    activeTitle: string | null
    nextLabel: string | null
    nextTitle: string | null
    isDeload: boolean
    doneToday: boolean
  } | null
  showSyncToast: (message: string, actionLabel?: string, onAction?: () => void) => void
}

type AgendaMode = 'list' | 'timeline' | 'week'
type CaptureModalKind = 'note' | 'task' | 'finance' | 'workout' | null

const WEEK_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const
const SHORT_WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const
const PRIORITY_WEIGHT: Record<Priority, number> = { high: 0, mid: 1, low: 2 }

const EXPENSE_CATEGORIES: ReadonlyArray<{ id: GemCategory; label: string }> = [
  { id: 'expense', label: 'Expense' },
  { id: 'outing', label: 'Outing' },
  { id: 'other', label: 'Other' },
]

const INCOME_CATEGORIES: ReadonlyArray<{ id: GemCategory; label: string }> = [
  { id: 'referee', label: 'Referee' },
  { id: 'allowance', label: 'Allowance' },
  { id: 'gift', label: 'Gift' },
  { id: 'other', label: 'Other' },
]

function getHoursToSundayClose(now: Date = new Date()): number {
  const dayOfWeek = now.getDay()
  const daysUntilSunday = dayOfWeek === 0 ? 0 : 7 - dayOfWeek
  const nextClose = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + daysUntilSunday,
    23,
    59,
    0,
    0,
  )
  if (nextClose.getTime() <= now.getTime()) {
    nextClose.setDate(nextClose.getDate() + 7)
  }
  return Math.max(0, (nextClose.getTime() - now.getTime()) / 3_600_000)
}

function daysBetweenIso(fromIso: string, toIso: string): number {
  const a = fromISODate(fromIso)
  const b = fromISODate(toIso)
  return Math.round((b.getTime() - a.getTime()) / 86_400_000)
}

function formatEur(value: number): string {
  return `${value.toFixed(2)} €`
}

function formatCountdown(days: number, targetIso: string): string {
  if (days <= 0) return 'Today'
  if (days === 1) return '1d'
  if (days <= 6) {
    const idx = weekdayIndex(fromISODate(targetIso))
    return SHORT_WEEKDAYS[idx] ?? `${days}d`
  }
  return `${days}d`
}

function resolveColorDot(
  label: string | undefined,
  subjects: UseGamificationReturn['state']['subjects'],
  schedule: ScheduleFile,
): string {
  if (!label) return 'var(--accent)'
  const normalized = label.trim().toLowerCase()
  const scheduleColor = schedule.subjects[label]?.color
  if (scheduleColor) return scheduleColor
  const matchedSubject = subjects.find(
    (s) =>
      s.slug.toLowerCase() === normalized ||
      s.name.toLowerCase() === normalized ||
      normalized.includes(s.name.toLowerCase()) ||
      s.name.toLowerCase().includes(normalized),
  )
  if (matchedSubject) {
    return getSubjectAccentColor(matchedSubject.slug)
  }
  if (normalized.includes('ioai')) return '#A78BFA'
  if (normalized.includes('exam')) return '#F59E0B'
  return 'var(--text-secondary)'
}

function getMondayOfIsoWeek(date: Date): Date {
  const idx = weekdayIndex(date) // 0 = Mon .. 6 = Sun
  return addDays(date, -idx)
}

export function DashboardView({
  gamification,
  tasksFile,
  scheduleFile,
  calendarFile,
  habitsFile,
  financesFile,
  workoutsFile,
  quickNotes,
  learningProgress,
  liveTypingProgress,
  curriculum,
  nextLesson,
  now,
  today,
  weekKey,
  todayWeekday,
  taskSubjectOptions,
  heroVariant,
  setHeroVariant,
  phrase,
  setPhrase,
  openSection,
  openStatsSubView,
  onOpenPersonalSubView,
  onOpenPractice,
  onOpenCheckin,
  onAddTask,
  onToggleTask,
  onAddEvent,
  onAddFinance,
  onAddSession,
  onToggleHabit,
  onCreateFastStudyNote,
  studyNotesPendingCount = 0,
  onOpenGym,
  onOpenNightClose,
  onOpenShop,
  gymV3Summary = null,
  showSyncToast,
}: DashboardViewProps) {
  const { sessionTimer } = useGlobalTimer()
  const { theme, toggleTheme } = useTheme()
  const isMobile = useIsMobile()
  const [agendaMode, setAgendaMode] = useState<AgendaMode>('list')
  const [selectedWeekIso, setSelectedWeekIso] = useState<string>(today)
  const [modalKind, setModalKind] = useState<CaptureModalKind>(null)
  const agendaTabsRef = useRef<HTMLDivElement>(null)
  const agendaGlide = useTabGlide(agendaTabsRef, agendaMode)
  const [optimisticReading, setOptimisticReading] = useState<boolean | null>(null)
  const [readingPulse, triggerReadingPulse] = useTransientFlag(260)
  const [pulsedTaskId, setPulsedTaskId] = useState<string | null>(null)
  const [taskPulse, triggerTaskPulse] = useTransientFlag(260)
  const [modalShake, triggerModalShake] = useTransientFlag(240)

  // Modal form states (never open inline)
  const [noteMode, setNoteMode] = useState<'append' | 'edit'>('append')
  const [noteDraft, setNoteDraft] = useState('')
  const [taskTitle, setTaskTitle] = useState('')
  const [taskDate, setTaskDate] = useState(today)
  const [taskTime, setTaskTime] = useState('')
  const [taskType, setTaskType] = useState<'personal' | 'class' | 'exam'>('personal')
  const [taskSubject, setTaskSubject] = useState(taskSubjectOptions[0] ?? 'IOAI')
  const [taskPriority, setTaskPriority] = useState<Priority>('mid')

  const [finType, setFinType] = useState<TransactionType>('expense')
  const [finAmount, setFinAmount] = useState('')
  const [finLabel, setFinLabel] = useState('')
  const [finCategory, setFinCategory] = useState<GemCategory>('expense')
  const [finDate, setFinDate] = useState(today)
  const [finBusy, setFinBusy] = useState(false)

  const [workoutTitle, setWorkoutTitle] = useState('')
  const [workoutDuration, setWorkoutDuration] = useState('45')
  const [workoutNotes, setWorkoutNotes] = useState('')

  const primaryInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null)

  useEffect(() => {
    setSelectedWeekIso(today)
  }, [today])

  useEffect(() => {
    if (!modalKind) return
    const timer = window.setTimeout(() => {
      primaryInputRef.current?.focus()
    }, 30)
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setModalKind(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [modalKind])

  const openCaptureModal = (kind: Exclude<CaptureModalKind, null>): void => {
    if (kind === 'note') {
      setNoteMode('append')
      setNoteDraft('')
    } else if (kind === 'task') {
      setTaskTitle('')
      setTaskDate(today)
      setTaskTime('')
      setTaskType('personal')
      setTaskSubject(taskSubjectOptions[0] ?? 'IOAI')
      setTaskPriority('mid')
    } else if (kind === 'finance') {
      setFinType('expense')
      setFinAmount('')
      setFinLabel('')
      setFinCategory('expense')
      setFinDate(today)
    } else if (kind === 'workout') {
      setWorkoutTitle('')
      setWorkoutDuration('45')
      setWorkoutNotes('')
    }
    setModalKind(kind)
  }

  const nowMinutes = now.getHours() * 60 + now.getMinutes()
  const todayIsoLocal = toLocalIsoDate(now)
  const { profile, checkins, subjects, exams, comebacks, ledger, gymSessions, clubSessions } =
    gamification.state

  // ── Stage A: Right Now Focus Computation ─────────────────────────────
  const activeVacation = useMemo(
    () => findActiveVacationForDate(today, calendarFile.data.vacations),
    [today, calendarFile.data.vacations],
  )

  const todayClassSlots = useMemo(() => {
    if (activeVacation || todayWeekday > 4) return []
    return scheduleFile.data.slots
      .map((slot, idx) => {
        const subjectName = slot.label ?? scheduleFile.data.grid[idx]?.[todayWeekday] ?? null
        if (!subjectName) return null
        return {
          id: `slot-${idx}`,
          subjectName,
          start: slot.start,
          end: slot.end,
          startMin: minutesOf(slot.start),
          endMin: minutesOf(slot.end),
        }
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
  }, [activeVacation, scheduleFile.data, todayWeekday])

  const activeClassSlot = useMemo(
    () => todayClassSlots.find((s) => nowMinutes >= s.startMin && nowMinutes < s.endMin) ?? null,
    [todayClassSlots, nowMinutes],
  )

  const upcomingClassSlots = useMemo(
    () => todayClassSlots.filter((s) => s.endMin > nowMinutes),
    [todayClassSlots, nowMinutes],
  )

  const todayOpenTasks = useMemo(() => {
    return tasksFile.data.tasks
      .filter((t) => t.date === today && !t.done)
      .sort((a, b) => {
        const aTimed = a.time ? 0 : 1
        const bTimed = b.time ? 0 : 1
        if (aTimed !== bTimed) return aTimed - bTimed
        if (a.time && b.time && a.time !== b.time) return a.time.localeCompare(b.time)
        const pDiff = PRIORITY_WEIGHT[a.priority ?? 'mid'] - PRIORITY_WEIGHT[b.priority ?? 'mid']
        if (pDiff !== 0) return pDiff
        return a.createdAt.localeCompare(b.createdAt)
      })
  }, [tasksFile.data.tasks, today])

  const upcomingEvents7d = useMemo(() => {
    return calendarFile.data.events
      .filter((ev) => {
        const d = daysBetweenIso(today, ev.date)
        return d >= 0 && d <= 7
      })
      .sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date)
        return (a.time ?? '23:59').localeCompare(b.time ?? '23:59')
      })
  }, [calendarFile.data.events, today])

  const upcomingExam7d = useMemo(
    () => upcomingEvents7d.find((ev) => ev.kind === 'exam') ?? null,
    [upcomingEvents7d],
  )

  const rightNow = useMemo(() => {
    if (!activeVacation && activeClassSlot) {
      const nextSlot = upcomingClassSlots.find((s) => s.startMin > activeClassSlot.startMin)
      const nextTask = todayOpenTasks[0]
      return {
        kicker: 'In session',
        title: `${activeClassSlot.subjectName} · ${activeClassSlot.start}–${activeClassSlot.end}`,
        next: nextSlot
          ? `${nextSlot.subjectName} at ${nextSlot.start}`
          : nextTask
            ? nextTask.title
            : nextLesson
              ? `${nextLesson.id} · ${nextLesson.title}`
              : 'Free block ahead',
        target: 'study' as const,
      }
    }
    if (todayOpenTasks[0]) {
      const primary = todayOpenTasks[0]
      const secondary = todayOpenTasks[1]
      const nextSlot = activeVacation ? undefined : upcomingClassSlots[0]
      return {
        kicker: 'Up next',
        title: primary.time ? `${primary.title} · ${primary.time}` : primary.title,
        next: secondary
          ? secondary.title
          : nextSlot
            ? `${nextSlot.subjectName} at ${nextSlot.start}`
            : nextLesson
              ? `${nextLesson.id} · ${nextLesson.title}`
              : 'Clear schedule after this',
        target: 'planning' as const,
      }
    }
    if (upcomingExam7d) {
      const d = daysBetweenIso(today, upcomingExam7d.date)
      return {
        kicker: 'Exam prep',
        title: `${upcomingExam7d.title} · ${formatCountdown(d, upcomingExam7d.date)}`,
        next: nextLesson ? `${nextLesson.id} · ${nextLesson.title}` : 'Review key mistakes',
        target: 'study' as const,
      }
    }
    if (nextLesson) {
      const nextSlot = activeVacation ? undefined : upcomingClassSlots[0]
      return {
        kicker: 'IOAI track',
        title: `${nextLesson.id} · ${nextLesson.title}`,
        next: nextSlot
          ? `${nextSlot.subjectName} at ${nextSlot.start}`
          : 'Stay consistent',
        target: 'study' as const,
      }
    }
    return {
      kicker: 'Focus',
      title: 'Open focus block',
      next: 'Pick a priority or review notes',
      target: 'planning' as const,
    }
  }, [activeVacation, activeClassSlot, upcomingClassSlots, todayOpenTasks, upcomingExam7d, nextLesson, today])

  const handleStartNow = (): void => {
    if (!sessionTimer.running) {
      sessionTimer.selectPreset('25m')
      sessionTimer.toggle()
    }
    showSyncToast(`Focus started · ${rightNow.title}`)
    openSection(rightNow.target)
  }

  // ── Stage B: Conditional Alert Banner ────────────────────────────────
  const activeComebacks = useMemo(
    () => getActiveComebacks(comebacks),
    [comebacks],
  )
  const activeQuotaComeback = useMemo(
    () => activeComebacks.find((c) => c.kind === 'quota') ?? null,
    [activeComebacks],
  )
  const showAlertBanner = profile.isDebtor || activeComebacks.length > 0

  // ── Mobile Today Helpers ─────────────────────────────────────────────
  const todayWorkoutSplit = useMemo(
    () => resolveTodaySplit(workoutsFile.data).split,
    [workoutsFile.data],
  )

  const mobileDateLabel = useMemo(
    () =>
      now.toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
      }),
    [now],
  )

  const mobileUpcomingItems = useMemo(() => {
    const items: Array<
      | {
          key: string
          kind: 'task'
          id: string
          title: string
          done: boolean
          date: string
          time?: string
          color: string
          badge: string
          isUrgent: boolean
        }
      | {
          key: string
          kind: 'exam'
          id: string
          title: string
          date: string
          time?: string
          color: string
          badge: string
          isUrgent: boolean
        }
    > = []

    for (const task of tasksFile.data.tasks) {
      const diff = daysBetweenIso(today, task.date)
      if (diff === 0 || (diff > 0 && diff <= 3 && !task.done)) {
        items.push({
          key: `task-${task.id}`,
          kind: 'task',
          id: task.id,
          title: task.title,
          done: task.done,
          date: task.date,
          time: task.time,
          color: resolveColorDot(task.subject, subjects, scheduleFile.data),
          badge: diff === 0 ? (task.time ?? 'Today') : formatCountdown(diff, task.date),
          isUrgent: diff <= 0 && !task.done,
        })
      }
    }

    for (const ev of upcomingEvents7d) {
      if (ev.kind !== 'exam') continue
      const diff = daysBetweenIso(today, ev.date)
      items.push({
        key: `exam-${ev.id}`,
        kind: 'exam',
        id: ev.id,
        title: ev.title,
        date: ev.date,
        time: ev.time,
        color: '#F59E0B',
        badge: formatCountdown(diff, ev.date),
        isUrgent: diff <= 2,
      })
    }

    return items
      .sort((a, b) => {
        if (a.kind === 'exam' && b.kind !== 'exam' && a.date === b.date) return -1
        if (b.kind === 'exam' && a.kind !== 'exam' && a.date === b.date) return 1
        if (a.date !== b.date) return a.date.localeCompare(b.date)
        return (a.time ?? '23:59').localeCompare(b.time ?? '23:59')
      })
      .slice(0, 6)
  }, [tasksFile.data.tasks, upcomingEvents7d, today, subjects, scheduleFile.data])

  // ── Stage B: Agenda Data ─────────────────────────────────────────────
  const todayAllTasks = useMemo(
    () => tasksFile.data.tasks.filter((t) => t.date === today),
    [tasksFile.data.tasks, today],
  )

  const timelineDays = useMemo(() => {
    const start = fromISODate(today)
    return Array.from({ length: 7 }, (_, idx) => {
      const d = addDays(start, idx)
      const iso = toISODate(d)
      const wd = weekdayIndex(d)
      const dayEvents = calendarFile.data.events.filter((ev) => ev.date === iso)
      const dayTasks = tasksFile.data.tasks.filter((t) => t.date === iso)
      return {
        iso,
        label: idx === 0 ? 'Today' : SHORT_WEEKDAYS[wd] ?? '',
        dateNum: d.getDate(),
        isToday: idx === 0,
        events: dayEvents,
        tasks: dayTasks,
      }
    })
  }, [today, calendarFile.data.events, tasksFile.data.tasks])

  const isoWeekDays = useMemo(() => {
    const monday = getMondayOfIsoWeek(fromISODate(today))
    return Array.from({ length: 7 }, (_, idx) => {
      const d = addDays(monday, idx)
      const iso = toISODate(d)
      const dayTasks = tasksFile.data.tasks.filter((t) => t.date === iso)
      const dayEvents = calendarFile.data.events.filter((ev) => ev.date === iso)
      const hasExam = dayEvents.some((ev) => ev.kind === 'exam')
      const hasEvent = dayEvents.length > 0
      const hasTask = dayTasks.length > 0
      const dayVacation = findActiveVacationForDate(iso, calendarFile.data.vacations)
      const slots =
        !dayVacation && idx <= 4
          ? scheduleFile.data.slots
              .map((slot, sIdx) => {
                const name = slot.label ?? scheduleFile.data.grid[sIdx]?.[idx] ?? null
                if (!name) return null
                return { id: `wk-${idx}-${sIdx}`, name, start: slot.start, end: slot.end }
              })
              .filter((item): item is NonNullable<typeof item> => item !== null)
          : []
      return {
        iso,
        letter: WEEK_LETTERS[idx] ?? '',
        num: d.getDate(),
        isToday: iso === today,
        hasExam,
        hasEvent,
        hasTask,
        vacation: dayVacation,
        tasks: dayTasks,
        events: dayEvents,
        slots,
      }
    })
  }, [today, tasksFile.data.tasks, calendarFile.data.events, calendarFile.data.vacations, scheduleFile.data])

  const selectedWeekDayData = useMemo(
    () => isoWeekDays.find((d) => d.iso === selectedWeekIso) ?? isoWeekDays[0] ?? null,
    [isoWeekDays, selectedWeekIso],
  )

  // ── Stage B: Finances Summary ────────────────────────────────────────
  const hasMultiVaults = Boolean(financesFile.data.vaults && financesFile.data.vaults.length > 0)
  const {
    totalEur,
    toSpendEur,
    primaryVaultName,
    primaryVaultSaved,
    primaryVaultTarget,
    primaryVaultPct,
    primaryVaultColor,
  } = useMemo(() => {
    if (hasMultiVaults && financesFile.data.vaults) {
      const txNet = financesFile.data.transactions.reduce(
        (sum, tx) => sum + (tx.type === 'income' ? tx.amount : -tx.amount),
        0,
      )
      const total = Math.round(((financesFile.data.openingBalance ?? 0) + txNet) * 100) / 100
      const activeVaults = financesFile.data.vaults.filter((v) => !v.archived)
      const reserved = activeVaults.reduce((sum, v) => sum + Math.max(0, v.savedAmount), 0)
      const toSpend = Math.round((total - reserved) * 100) / 100
      const primary = activeVaults.find((v) => v.isPrimary) ?? activeVaults[0] ?? null
      if (primary) {
        const target = primary.targetAmount > 0 ? primary.targetAmount : 1
        return {
          totalEur: total,
          toSpendEur: toSpend,
          primaryVaultName: primary.name,
          primaryVaultSaved: primary.savedAmount,
          primaryVaultTarget: primary.targetAmount,
          primaryVaultPct: Math.min(100, Math.max(0, Math.round((primary.savedAmount / target) * 100))),
          primaryVaultColor: primary.accentColor || 'var(--accent)',
        }
      }
      return {
        totalEur: total,
        toSpendEur: toSpend,
        primaryVaultName: 'No active vault',
        primaryVaultSaved: 0,
        primaryVaultTarget: 0,
        primaryVaultPct: 0,
        primaryVaultColor: 'var(--accent)',
      }
    }

    const interrailTarget = profile.interrailGoal > 0 ? profile.interrailGoal : 850
    return {
      totalEur: profile.freeBalance + profile.interrailVault,
      toSpendEur: profile.freeBalance,
      primaryVaultName: 'Interrail',
      primaryVaultSaved: profile.interrailVault,
      primaryVaultTarget: interrailTarget,
      primaryVaultPct: Math.min(
        100,
        Math.max(0, Math.round((profile.interrailVault / interrailTarget) * 100)),
      ),
      primaryVaultColor: 'var(--accent)',
    }
  }, [hasMultiVaults, financesFile.data.vaults, financesFile.data.transactions, financesFile.data.openingBalance, profile.freeBalance, profile.interrailVault, profile.interrailGoal])

  const currentMonthKey = monthKey(now)
  const monthNetEur = useMemo(() => {
    let net = 0
    for (const tx of financesFile.data.transactions) {
      if (!tx.date.startsWith(currentMonthKey)) continue
      net += tx.type === 'income' ? tx.amount : -tx.amount
    }
    return Math.round(net * 100) / 100
  }, [financesFile.data.transactions, currentMonthKey])

  // ── Stage B: Habits · Today ──────────────────────────────────────────
  const todayCheckin = useMemo(
    () => checkins[todayIsoLocal] ?? createEmptyCheckin(todayIsoLocal, profile, profile.updatedAt),
    [checkins, todayIsoLocal, profile],
  )
  const readingDone = optimisticReading ?? todayCheckin.readingDone

  useEffect(() => {
    setOptimisticReading(null)
  }, [todayCheckin.readingDone])

  const handleToggleTaskWithPulse = (taskId: string, currentlyDone: boolean): void => {
    onToggleTask(taskId)
    if (!currentlyDone) {
      setPulsedTaskId(taskId)
      triggerTaskPulse()
    }
  }
  const mentalCap = useMemo(
    () => computeMentalAgilityDailyCap(ledger, todayIsoLocal),
    [ledger, todayIsoLocal],
  )
  const workoutDoneToday = useMemo(() => {
    return (
      Boolean(gymV3Summary?.doneToday) ||
      workoutsFile.data.sessions.some((s) => s.date === today) ||
      gymSessions.some((s) => s.date === todayIsoLocal) ||
      clubSessions.some((s) => s.date === todayIsoLocal)
    )
  }, [gymV3Summary?.doneToday, workoutsFile.data.sessions, gymSessions, clubSessions, today, todayIsoLocal])
  const checkinDoneToday =
    todayCheckin.sleepHours !== null && todayCheckin.bodyState !== null

  const customHabitsToday = useMemo(() => {
    const weekMap = habitsFile.data.log[weekKey] ?? {}
    return habitsFile.data.habits
      .filter((h) => normalizeHabitDays(h).includes(todayWeekday))
      .slice(0, 3)
      .map((h) => ({
        id: h.id,
        name: h.name,
        done: Boolean(weekMap[h.id]?.[todayWeekday]),
      }))
  }, [habitsFile.data, weekKey, todayWeekday])

  // ── Stage B: Live Stats Mini-View (Exact same helpers as SystemHub) ─
  const curriculumTotal = curriculum?.lessons.length ? curriculum.lessons.length : 81
  const radarAxes = useMemo(
    () =>
      computeRadarAxes({
        subjects,
        skillNodes: gamification.state.skillNodes,
        gymExercises: gamification.state.gymExercises,
        gymSessions,
        clubSessions,
        checkins,
        ledger,
        ioaiDeliverables: gamification.state.ioaiDeliverables,
        ebooks: gamification.state.ebooks,
        readingNotes: gamification.state.readingNotes,
        learningProgress: learningProgress.data,
        totalCurriculumLessons: curriculumTotal,
        typingProgress: liveTypingProgress,
        mentalMathSessions: gamification.state.mentalMathSessions,
        chessSnapshot: profile.chessSnapshot ?? null,
        chessSessions: gamification.state.chessSessions,
        discipline14d: gamification.discipline14d,
      }),
    [
      subjects,
      gamification.state.skillNodes,
      gamification.state.gymExercises,
      gymSessions,
      clubSessions,
      checkins,
      ledger,
      gamification.state.ioaiDeliverables,
      gamification.state.ebooks,
      gamification.state.readingNotes,
      learningProgress.data,
      curriculumTotal,
      liveTypingProgress,
      gamification.state.mentalMathSessions,
      profile.chessSnapshot,
      gamification.state.chessSessions,
      gamification.discipline14d,
    ],
  )

  const liveRank = useMemo(
    () =>
      computeLiveRank({
        axes: radarAxes,
        isDebtor: profile.isDebtor,
        discipline14d: gamification.discipline14d,
      }),
    [radarAxes, profile.isDebtor, gamification.discipline14d],
  )

  const dailyStreak = useMemo(
    () =>
      computeDailyStreak({
        checkins,
        ledger,
        gymSessions,
        chessSessions: gamification.state.chessSessions,
        mentalMathSessions: gamification.state.mentalMathSessions,
        readingNotes: gamification.state.readingNotes,
        isDebtor: profile.isDebtor,
        today: todayIsoLocal,
      }),
    [
      checkins,
      ledger,
      gymSessions,
      gamification.state.chessSessions,
      gamification.state.mentalMathSessions,
      gamification.state.readingNotes,
      profile.isDebtor,
      todayIsoLocal,
    ],
  )

  const frozenCollateral = useMemo(
    () =>
      exams
        .filter((ex) => !ex.settledAt)
        .reduce(
          (sum, ex) => sum + Math.max(0, ex.frozenCredits - ex.usedAsQuotaCollateral),
          0,
        ),
    [exams],
  )

  const effectiveQuota = useMemo(
    () =>
      computeEffectiveWeeklyQuota(
        profile.weeklyQuota,
        weekKey,
        calendarFile.data.vacations,
      ),
    [profile.weeklyQuota, weekKey, calendarFile.data.vacations],
  )
  const rolloverCap = Math.floor(effectiveQuota.quota * 0.15)
  const hoursToClose = getHoursToSundayClose(now)

  const handleRadarNavigate = (target: RadarTargetView): void => {
    if (target === 'practice') {
      onOpenPractice()
      return
    }
    if (target === 'checkin' || target === 'night') {
      onOpenCheckin()
      return
    }
    openStatsSubView(target)
  }

  // ── Modal Submit Handlers ────────────────────────────────────────────
  const handleNoteSubmit = (e: React.FormEvent): void => {
    e.preventDefault()
    if (noteMode === 'edit') {
      quickNotes.update(noteDraft)
      showSyncToast('Quick note updated')
    } else {
      const trimmed = noteDraft.trim()
      if (!trimmed) {
        triggerModalShake()
        return
      }
      if (onCreateFastStudyNote) {
        const lines = trimmed.split('\n')
        const firstLine = (lines[0] ?? '').trim()
        const cleanTitle = firstLine.slice(0, 64) || 'Quick Note'
        const cleanBody = lines.length > 1 ? lines.slice(1).join('\n').trim() : trimmed
        onCreateFastStudyNote(cleanTitle, cleanBody)
      } else {
        const timeTag = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
        quickNotes.update((prev) =>
          prev.trim().length > 0 ? `${prev.trimEnd()}\n[${timeTag}] ${trimmed}` : `[${timeTag}] ${trimmed}`,
        )
        showSyncToast('Note appended')
      }
    }
    setNoteDraft('')
    setModalKind(null)
  }

  const handleTaskSubmit = (e: React.FormEvent): void => {
    e.preventDefault()
    const title = taskTitle.trim()
    if (!title) {
      triggerModalShake()
      return
    }
    const dateVal = taskDate || today
    if (taskType === 'exam') {
      onAddEvent(title, dateVal, 'exam', taskTime || undefined)
      onAddTask({
        title,
        date: dateVal,
        time: taskTime || undefined,
        type: 'class',
        subject: taskSubject,
        priority: taskPriority,
      })
      showSyncToast('Exam scheduled', 'Academic →', () => openStatsSubView('academic'))
    } else {
      onAddTask({
        title,
        date: dateVal,
        time: taskTime || undefined,
        type: taskType,
        subject: taskType === 'class' ? taskSubject : undefined,
        priority: taskPriority,
      })
      showSyncToast('Task added')
    }
    setModalKind(null)
  }

  const handleFinanceSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const parsed = Number.parseFloat(finAmount.replace(',', '.'))
    if (!Number.isFinite(parsed) || parsed <= 0 || finBusy) {
      if (!finBusy) triggerModalShake()
      return
    }
    const cleanAmount = Math.round(parsed * 100) / 100
    const cleanLabel = finLabel.trim() || finCategory
    const txDate = finDate || today

    setFinBusy(true)
    try {
      await gamification.logGemTransaction({
        amount: cleanAmount,
        category: finCategory,
        note: cleanLabel,
        date: txDate,
      })
      onAddFinance(cleanLabel, cleanAmount, finType, txDate)
      showSyncToast(
        `${finType === 'income' ? '+' : '−'}${cleanAmount.toFixed(2)} € logged`,
      )
      setModalKind(null)
    } finally {
      setFinBusy(false)
    }
  }

  const handleWorkoutSubmit = (e: React.FormEvent): void => {
    e.preventDefault()
    const title = workoutTitle.trim()
    if (!title) {
      triggerModalShake()
      return
    }
    const mins = Math.max(1, Number.parseInt(workoutDuration, 10) || 45)
    const composedNote = workoutNotes.trim()
      ? `${mins} min · ${workoutNotes.trim()}`
      : `${mins} min`
    onAddSession({
      date: today,
      title,
      exercises: [],
      note: composedNote,
    })
    showSyncToast('Workout logged')
    setModalKind(null)
  }

  const financeCategories = finType === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES

  const renderAgendaRowEvent = (ev: CalendarEvent) => {
    const d = daysBetweenIso(today, ev.date)
    const dotColor = resolveColorDot(ev.subjectSlug ?? ev.title, subjects, scheduleFile.data)
    return (
      <div key={ev.id} className="dash-agenda-row">
        <span className="dash-dot" style={{ background: dotColor }} aria-hidden="true" />
        <span className="dash-agenda-row__title">{ev.title}</span>
        {ev.time && <span className="dash-agenda-row__meta">{ev.time}</span>}
        <span className={`dash-badge${ev.kind === 'exam' ? ' dash-badge--warn' : ''}`}>
          {formatCountdown(d, ev.date)}
        </span>
      </div>
    )
  }

  const captureModal = modalKind ? (
    <ModalPortal open={Boolean(modalKind)}>
      <div
        className="dash-modal-backdrop dos-backdrop-enter"
        onClick={(e) => {
          if (e.target === e.currentTarget) setModalKind(null)
        }}
      >
        <div
          className={`dash-modal dos-modal-enter${modalShake ? ' dos-shake' : ''}`}
          role="dialog"
          aria-modal="true"
          aria-label={modalKind}
        >
          <div className="dash-modal__head">
            <h3 className="dash-modal__title">
              {modalKind === 'note'
                ? 'Quick Note'
                : modalKind === 'task'
                  ? 'New Task'
                  : modalKind === 'finance'
                    ? 'Log Transaction'
                    : 'Log Workout'}
            </h3>
            <button
              type="button"
              className="dash-modal__close"
              onClick={() => setModalKind(null)}
              aria-label="Close modal"
            >
              ×
            </button>
          </div>

          {modalKind === 'note' && (
            <form className="dash-stack" style={{ gap: '12px' }} onSubmit={handleNoteSubmit}>
              <div className="dash-segmented" style={{ alignSelf: 'flex-start' }}>
                <button
                  type="button"
                  className={`dash-seg-btn${noteMode === 'append' ? ' is-active' : ''}`}
                  onClick={() => {
                    setNoteMode('append')
                    setNoteDraft('')
                  }}
                >
                  Append
                </button>
                <button
                  type="button"
                  className={`dash-seg-btn${noteMode === 'edit' ? ' is-active' : ''}`}
                  onClick={() => {
                    setNoteMode('edit')
                    setNoteDraft(quickNotes.data)
                  }}
                >
                  Edit all
                </button>
              </div>
              <textarea
                ref={(el) => {
                  primaryInputRef.current = el
                }}
                className="dash-textarea"
                placeholder={noteMode === 'append' ? 'Write a thought…' : 'Edit quick notes…'}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
              />
              <div className="dash-modal__actions">
                <button
                  type="button"
                  className="dash-btn-ghost"
                  onClick={() => setModalKind(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="dash-btn-primary">
                  Save
                </button>
              </div>
            </form>
          )}

          {modalKind === 'task' && (
            <form className="dash-stack" style={{ gap: '12px' }} onSubmit={handleTaskSubmit}>
              <label className="dash-field">
                <span className="dash-field__label">Title</span>
                <input
                  ref={(el) => {
                    primaryInputRef.current = el
                  }}
                  type="text"
                  className="dash-input"
                  placeholder="What needs to be done?"
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                />
              </label>

              <div className="dash-form-row">
                <label className="dash-field">
                  <span className="dash-field__label">Date</span>
                  <input
                    type="date"
                    className="dash-input"
                    value={taskDate}
                    onChange={(e) => setTaskDate(e.target.value)}
                  />
                </label>
                <label className="dash-field">
                  <span className="dash-field__label">Start time (optional)</span>
                  <input
                    type="time"
                    className="dash-input"
                    value={taskTime}
                    onChange={(e) => setTaskTime(e.target.value)}
                  />
                </label>
              </div>

              <div className="dash-form-row">
                <label className="dash-field">
                  <span className="dash-field__label">Type</span>
                  <select
                    className="dash-select"
                    value={taskType}
                    onChange={(e) => setTaskType(e.target.value as 'personal' | 'class' | 'exam')}
                  >
                    <option value="personal">Personal</option>
                    <option value="class">Class</option>
                    <option value="exam">Exam</option>
                  </select>
                </label>
                <label className="dash-field">
                  <span className="dash-field__label">Priority</span>
                  <select
                    className="dash-select"
                    value={taskPriority}
                    onChange={(e) => setTaskPriority(e.target.value as Priority)}
                  >
                    <option value="high">High</option>
                    <option value="mid">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </label>
              </div>

              {(taskType === 'class' || taskType === 'exam') && (
                <label className="dash-field">
                  <span className="dash-field__label">Subject</span>
                  <select
                    className="dash-select"
                    value={taskSubject}
                    onChange={(e) => setTaskSubject(e.target.value)}
                  >
                    {taskSubjectOptions.map((sub) => (
                      <option key={sub} value={sub}>
                        {sub}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <div className="dash-modal__actions">
                <button
                  type="button"
                  className="dash-btn-ghost"
                  onClick={() => setModalKind(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="dash-btn-primary">
                  Add
                </button>
              </div>
            </form>
          )}

          {modalKind === 'finance' && (
            <form className="dash-stack" style={{ gap: '12px' }} onSubmit={handleFinanceSubmit}>
              <div className="dash-segmented" style={{ alignSelf: 'flex-start' }}>
                <button
                  type="button"
                  className={`dash-seg-btn${finType === 'expense' ? ' is-active' : ''}`}
                  onClick={() => {
                    setFinType('expense')
                    setFinCategory('expense')
                  }}
                >
                  Expense
                </button>
                <button
                  type="button"
                  className={`dash-seg-btn${finType === 'income' ? ' is-active' : ''}`}
                  onClick={() => {
                    setFinType('income')
                    setFinCategory('referee')
                  }}
                >
                  Income
                </button>
              </div>

              <div className="dash-form-row">
                <label className="dash-field">
                  <span className="dash-field__label">Amount (€)</span>
                  <input
                    ref={(el) => {
                      primaryInputRef.current = el
                    }}
                    type="number"
                    step="0.01"
                    min="0.01"
                    className="dash-input"
                    placeholder="0.00"
                    value={finAmount}
                    onChange={(e) => setFinAmount(e.target.value)}
                  />
                </label>
                <label className="dash-field">
                  <span className="dash-field__label">Date</span>
                  <input
                    type="date"
                    className="dash-input"
                    value={finDate}
                    onChange={(e) => setFinDate(e.target.value)}
                  />
                </label>
              </div>

              <label className="dash-field">
                <span className="dash-field__label">Label</span>
                <input
                  type="text"
                  className="dash-input"
                  placeholder="e.g. Saturday match or lunch"
                  value={finLabel}
                  onChange={(e) => setFinLabel(e.target.value)}
                />
              </label>

              <label className="dash-field">
                <span className="dash-field__label">Category</span>
                <select
                  className="dash-select"
                  value={finCategory}
                  onChange={(e) => setFinCategory(e.target.value as GemCategory)}
                >
                  {financeCategories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="dash-modal__actions">
                <button
                  type="button"
                  className="dash-btn-ghost"
                  onClick={() => setModalKind(null)}
                >
                  Cancel
                </button>
                <ProgressButton
                  type="submit"
                  className="dash-btn-primary"
                  loading={finBusy}
                  loadingLabel="Saving…"
                >
                  Save
                </ProgressButton>
              </div>
            </form>
          )}

          {modalKind === 'workout' && (
            <form className="dash-stack" style={{ gap: '12px' }} onSubmit={handleWorkoutSubmit}>
              <div className="dash-form-row">
                <label className="dash-field">
                  <span className="dash-field__label">Session title</span>
                  <input
                    ref={(el) => {
                      primaryInputRef.current = el
                    }}
                    type="text"
                    className="dash-input"
                    placeholder="e.g. Push / Rings"
                    value={workoutTitle}
                    onChange={(e) => setWorkoutTitle(e.target.value)}
                  />
                </label>
                <label className="dash-field">
                  <span className="dash-field__label">Duration (min)</span>
                  <input
                    type="number"
                    min="1"
                    className="dash-input"
                    value={workoutDuration}
                    onChange={(e) => setWorkoutDuration(e.target.value)}
                  />
                </label>
              </div>

              <label className="dash-field">
                <span className="dash-field__label">Notes (optional)</span>
                <textarea
                  className="dash-textarea"
                  style={{ minHeight: '76px' }}
                  placeholder="Key sets or how it felt…"
                  value={workoutNotes}
                  onChange={(e) => setWorkoutNotes(e.target.value)}
                />
              </label>

              <div className="dash-modal__actions dash-modal__actions--split">
                <button
                  type="button"
                  className="dash-link-btn"
                  onClick={() => {
                    setModalKind(null)
                    openStatsSubView('gym')
                  }}
                >
                  Open Live Gym Logger →
                </button>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    className="dash-btn-ghost"
                    onClick={() => setModalKind(null)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="dash-btn-primary">
                    Log
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </ModalPortal>
  ) : null

  if (isMobile) {
    const quotaRatio =
      effectiveQuota.quota > 0
        ? Math.min(1, Math.max(0, profile.creditsBalance / effectiveQuota.quota))
        : 0
    const ringRadius = 17
    const ringCirc = 2 * Math.PI * ringRadius
    const ringDashOffset = ringCirc * (1 - quotaRatio)

    return (
      <div className="dash-mobile">
        {/* Top visible zone */}
        <header className="dash-mobile__header">
          <div className="dash-mobile__title-wrap">
            <span className="dash-mobile__eyebrow">{mobileDateLabel}</span>
            <h1 className="dash-mobile__title">Today</h1>
          </div>

          <div className="dash-mobile__header-actions">
            <button
              type="button"
              className="dash-mobile__theme-btn"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Daylight Paper' : 'Studio Mono'}
            >
              {theme === 'dark' ? (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                </svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                </svg>
              )}
            </button>

            <button
              type="button"
              className="dash-mobile__quota-btn"
              onClick={() => openStatsSubView('hub')}
              aria-label={`Weekly quota ${profile.creditsBalance} of ${effectiveQuota.quota} credits`}
            >
              <svg width="42" height="42" viewBox="0 0 42 42" className="dash-mobile__quota-svg" aria-hidden="true">
                <circle
                  cx="21"
                  cy="21"
                  r={ringRadius}
                  fill="none"
                  stroke="var(--border-subtle)"
                  strokeWidth="3.5"
                />
                <circle
                  cx="21"
                  cy="21"
                  r={ringRadius}
                  fill="none"
                  stroke={profile.isDebtor ? 'var(--color-danger)' : 'var(--accent)'}
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeDasharray={ringCirc}
                  strokeDashoffset={ringDashOffset}
                  transform="rotate(-90 21 21)"
                />
              </svg>
              <span className="dash-mobile__quota-val">{profile.creditsBalance}</span>
            </button>
          </div>
        </header>

        {/* Compact Debtor · Quota Comeback banner */}
        {activeQuotaComeback && (
          <button
            type="button"
            className="dash-mobile__debtor"
            onClick={() => openStatsSubView('hub')}
          >
            <span className="dash-alert-banner__dot" aria-hidden="true" />
            <span className="dash-mobile__debtor-text">Debtor · Quota Comeback</span>
            <span className="dash-mobile__debtor-arrow" aria-hidden="true">→</span>
          </button>
        )}

        {/* Contextual Hero Card */}
        {gymV3Summary ? (
          <button
            type="button"
            className="dash-mobile__hero"
            onClick={() => (onOpenGym ? onOpenGym() : onOpenPersonalSubView('workouts'))}
          >
            <div className="dash-mobile__hero-meta">
              <div className="dash-now__kicker-row">
                <span className="dash-now__kicker">
                  {gymV3Summary.statusKind === 'session' ? 'Next up' : 'Training'}
                </span>
                {gymV3Summary.isDeload && (
                  <span className="gv3-pill gv3-pill--amber">Deload</span>
                )}
                {activeVacation && (
                  <span className="dash-now__vac-pill">{`Vacation · ${activeVacation.name}`}</span>
                )}
              </div>
              <p className="dash-mobile__hero-title">
                {gymV3Summary.statusKind === 'session' && gymV3Summary.activeLabel
                  ? `Today's Workout · ${gymV3Summary.activeLabel}`
                  : gymV3Summary.statusKind === 'rest'
                    ? 'Rest Day'
                    : 'Club Gymnastics'}
              </p>
              <p className="dash-mobile__hero-sub">
                {gymV3Summary.statusKind === 'session' && gymV3Summary.activeLabel
                  ? gymV3Summary.doneToday
                    ? 'Session logged today'
                    : (gymV3Summary.activeTitle ?? gymV3Summary.routineTitle)
                  : `Next: ${gymV3Summary.nextLabel ?? 'Session'}${
                      gymV3Summary.nextTitle ? ` · ${gymV3Summary.nextTitle}` : ''
                    }`}
              </p>
            </div>
            <span className="dash-mobile__hero-arrow" aria-hidden="true">→</span>
          </button>
        ) : todayWorkoutSplit ? (
          <button
            type="button"
            className="dash-mobile__hero"
            onClick={() => (onOpenGym ? onOpenGym() : onOpenPersonalSubView('workouts'))}
          >
            <div className="dash-mobile__hero-meta">
              <div className="dash-now__kicker-row">
                <span className="dash-now__kicker">Next up</span>
                {activeVacation && (
                  <span className="dash-now__vac-pill">{`Vacation · ${activeVacation.name}`}</span>
                )}
              </div>
              <p className="dash-mobile__hero-title">{`Today's Workout · ${todayWorkoutSplit.name}`}</p>
              <p className="dash-mobile__hero-sub">
                {workoutDoneToday ? 'Session logged today' : rightNow.title}
              </p>
            </div>
            <span className="dash-mobile__hero-arrow" aria-hidden="true">→</span>
          </button>
        ) : (
          <button
            type="button"
            className="dash-mobile__hero"
            onClick={() => openSection(rightNow.target)}
          >
            <div className="dash-mobile__hero-meta">
              <div className="dash-now__kicker-row">
                <span className="dash-now__kicker">{rightNow.kicker}</span>
                {activeVacation && (
                  <span className="dash-now__vac-pill">{`Vacation · ${activeVacation.name}`}</span>
                )}
              </div>
              <p className="dash-mobile__hero-title">{rightNow.title}</p>
              <p className="dash-mobile__hero-sub">{`Next: ${rightNow.next}`}</p>
            </div>
            <span className="dash-mobile__hero-arrow" aria-hidden="true">→</span>
          </button>
        )}

        {/* Side-by-side quick ritual actions */}
        <div className="dash-mobile__actions-row">
          <button
            type="button"
            className={`dash-mobile__action-card${checkinDoneToday ? ' is-done' : ''}`}
            onClick={onOpenCheckin}
          >
            <span className="dash-mobile__action-label">5s Check-in</span>
            <span className="dash-mobile__action-sub">
              {checkinDoneToday ? 'Recorded' : 'Morning status'}
            </span>
          </button>
          <button
            type="button"
            className="dash-mobile__action-card"
            onClick={onOpenNightClose ?? onOpenCheckin}
          >
            <span className="dash-mobile__action-label">Night Close</span>
            <span className="dash-mobile__action-sub">Wrap up today</span>
          </button>
        </div>

        {/* Upcoming tasks & exams */}
        <article className="dash-mobile__card">
          <header className="dash-mobile__card-head">
            <h2 className="dash-mobile__card-title">Upcoming tasks &amp; exams</h2>
            <button
              type="button"
              className="dash-link-btn"
              onClick={() => openSection('planning')}
            >
              Plan →
            </button>
          </header>

          {mobileUpcomingItems.length > 0 ? (
            <div className="dash-agenda-list">
              {mobileUpcomingItems.map((item) =>
                item.kind === 'task' ? (
                  <div
                    key={item.key}
                    className={`dash-agenda-row${item.done ? ' is-done' : ''}`}
                  >
                    <button
                      type="button"
                      className={`dash-check${item.done ? ' is-checked' : ''}${taskPulse && pulsedTaskId === item.id ? ' dos-pulse' : ''}`}
                      aria-label={item.done ? `Mark "${item.title}" incomplete` : `Complete "${item.title}"`}
                      aria-pressed={item.done}
                      onClick={() => handleToggleTaskWithPulse(item.id, item.done)}
                    >
                      {item.done ? '✓' : ''}
                    </button>
                    <span className="dash-agenda-row__title">{item.title}</span>
                    <span className="dash-badge">{item.badge}</span>
                  </div>
                ) : (
                  <div key={item.key} className="dash-agenda-row">
                    <span
                      className="dash-dot"
                      style={{ background: item.color }}
                      aria-hidden="true"
                    />
                    <span className="dash-agenda-row__title">{item.title}</span>
                    <span className="dash-badge dash-badge--warn">{item.badge}</span>
                  </div>
                ),
              )}
            </div>
          ) : (
            <div className="dash-mobile__empty">Clear for the next few days.</div>
          )}
        </article>

        {/* 2×2 Quick Access Grid */}
        <div className="dash-mobile__grid" aria-label="Quick access">
          <button
            type="button"
            className="dash-mobile__tile"
            onClick={() => openSection('practice')}
          >
            <span className="dash-mobile__tile-title">Practice</span>
            <span className="dash-mobile__tile-meta">2 apps</span>
          </button>

          <button
            type="button"
            className="dash-mobile__tile"
            onClick={() => (onOpenShop ? onOpenShop() : openStatsSubView('hub'))}
          >
            <span className="dash-mobile__tile-title">Shop</span>
            <span className="dash-mobile__tile-meta">{`${profile.creditsBalance} cr`}</span>
          </button>

          <button
            type="button"
            className="dash-mobile__tile"
            onClick={() => openStatsSubView('hub')}
          >
            <span className="dash-mobile__tile-title">Stats</span>
            <span className="dash-mobile__tile-meta">{`${liveRank.rank} · ${Math.round(liveRank.index)}`}</span>
          </button>

          <button
            type="button"
            className="dash-mobile__tile"
            onClick={() => openCaptureModal('note')}
          >
            <span className="dash-mobile__tile-title">+ Fast Note</span>
            <span className="dash-mobile__tile-meta">Pending inbox</span>
          </button>
        </div>

        {/* Compact Summary Strip: Primary Vault & Pending Notes */}
        <div className="dash-mobile__summary-strip">
          <button
            type="button"
            className="dash-mobile__summary-cell"
            onClick={() => onOpenPersonalSubView('finances')}
          >
            <div className="dash-mobile__summary-head">
              <span className="dash-mobile__summary-label">{primaryVaultName}</span>
              <span className="dash-mobile__summary-val">{`${primaryVaultPct}%`}</span>
            </div>
            <div className="dash-vault__track" aria-hidden="true">
              <div
                className="dash-vault__fill"
                style={{ width: `${primaryVaultPct}%`, background: primaryVaultColor }}
              />
            </div>
          </button>

          {studyNotesPendingCount > 0 && (
            <button
              type="button"
              className="dash-mobile__notes-pill"
              onClick={() => openSection('study')}
            >
              <span>{`${studyNotesPendingCount} Pending`}</span>
              <span aria-hidden="true">→</span>
            </button>
          )}
        </div>

        {captureModal}
      </div>
    )
  }

  return (
    <div className="dash-root">
      {/* ── Stage A: Full-Viewport Cover (100vh) ───────────────────────── */}
      <section className="dash-cover" aria-label="Dashboard cover">
        <div className="dash-cover__hero">
          <div className="dash-cover__copy">
            <h1 className="dash-cover__phrase">{phrase}</h1>
          </div>
          <div className="dash-cover__art" aria-hidden="true">
            <img
              src={heroVariant === 'hands' ? heroHandsUrl : heroOrbUrl}
              alt=""
              className={`dash-cover__img${heroVariant === 'orb' ? ' is-orb' : ' is-hands'}`}
            />
          </div>
          <div className="dash-cover__art-switch" role="group" aria-label="Quote and artwork">
            <button
              type="button"
              className="dash-art-btn"
              onClick={() => setPhrase((prev) => pickRandomPhrase(prev))}
              aria-label="Cycle quote"
              title="New quote"
            >
              ↻
            </button>
            <span className="dash-art-sep" aria-hidden="true">
              |
            </span>
            <button
              type="button"
              className={`dash-art-btn${heroVariant === 'hands' ? ' is-active' : ''}`}
              onClick={() => setHeroVariant('hands')}
              aria-label="Artwork I"
            >
              I
            </button>
            <span className="dash-art-sep" aria-hidden="true">
              |
            </span>
            <button
              type="button"
              className={`dash-art-btn${heroVariant === 'orb' ? ' is-active' : ''}`}
              onClick={() => setHeroVariant('orb')}
              aria-label="Artwork II"
            >
              II
            </button>
          </div>
        </div>

        <div className="dash-now" aria-label="Right now focus">
          <div className="dash-now__meta">
            <div className="dash-now__kicker-row">
              <span className="dash-now__kicker">{rightNow.kicker}</span>
              {activeVacation && (
                <span className="dash-now__vac-pill">{`Vacation · ${activeVacation.name}`}</span>
              )}
            </div>
            <p className="dash-now__title">{rightNow.title}</p>
            <p className="dash-now__next">{`Next: ${rightNow.next}`}</p>
          </div>
          <button type="button" className="dash-now__cta" onClick={handleStartNow}>
            <span>Start</span>
            <span aria-hidden="true">→</span>
          </button>
        </div>

        <button
          type="button"
          className="dash-scroll-cue"
          onClick={() =>
            document
              .getElementById('dashboard-workspace')
              ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }
        >
          <span>Scroll</span>
          <span aria-hidden="true">↓</span>
        </button>
      </section>

      {/* ── Stage B: Workspace (strictly below the 100vh fold) ─────────── */}
      <section id="dashboard-workspace" className="dash-workspace" aria-label="Dashboard workspace">
        {/* Conditional Alert Banner (hidden when on track) */}
        {showAlertBanner && (
          <div className="dash-alert-banner" role="alert">
            <div className="dash-alert-banner__text">
              <span className="dash-alert-banner__dot" aria-hidden="true" />
              <span>
                {profile.isDebtor
                  ? 'Debtor status active — resolve your comeback contract to unlock normal gaming rates.'
                  : `${activeComebacks.length} active comeback contract${activeComebacks.length > 1 ? 's' : ''} require attention.`}
              </span>
            </div>
            <button
              type="button"
              className="dash-alert-banner__btn"
              onClick={() => openStatsSubView('hub')}
            >
              Open Stats →
            </button>
          </div>
        )}

        {/* Quick Capture Bar */}
        <div className="dash-capture-bar" role="toolbar" aria-label="Quick capture">
          <button
            type="button"
            className="dash-capture-pill"
            onClick={() => openCaptureModal('note')}
          >
            <span className="dash-capture-pill__plus" aria-hidden="true">
              +
            </span>
            <span>Quick Note</span>
          </button>
          <button
            type="button"
            className="dash-capture-pill"
            onClick={() => openCaptureModal('task')}
          >
            <span className="dash-capture-pill__plus" aria-hidden="true">
              +
            </span>
            <span>Task</span>
          </button>
          <button
            type="button"
            className="dash-capture-pill"
            onClick={() => openCaptureModal('finance')}
          >
            <span className="dash-capture-pill__plus" aria-hidden="true">
              +
            </span>
            <span>Expense / Income</span>
          </button>
          <button
            type="button"
            className="dash-capture-pill"
            onClick={() => openCaptureModal('workout')}
          >
            <span className="dash-capture-pill__plus" aria-hidden="true">
              +
            </span>
            <span>Workout</span>
          </button>
        </div>

        {/* Main Semi-Independent Grid */}
        <div className="dash-grid">
          {/* Agenda Card */}
          <article className="dash-card dash-card--agenda">
            <header className="dash-card__head">
              <h2 className="dash-card__title">Agenda</h2>
              <div className="dash-card__head-actions">
                <div
                  ref={agendaTabsRef}
                  className="dash-segmented dos-tab-track"
                  role="tablist"
                  aria-label="Agenda view mode"
                >
                  <span
                    className="dos-tab-indicator dos-tab-indicator--pill"
                    aria-hidden="true"
                    style={{
                      transform: `translate3d(${agendaGlide.x}px, 0, 0)`,
                      width: `${agendaGlide.width}px`,
                      opacity: agendaGlide.ready ? 1 : 0,
                    }}
                  />
                  {(['list', 'timeline', 'week'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      role="tab"
                      aria-selected={agendaMode === mode}
                      data-tab-active={agendaMode === mode ? 'true' : undefined}
                      className={`dash-seg-btn${agendaMode === mode ? ' is-active' : ''}`}
                      onClick={() => setAgendaMode(mode)}
                    >
                      {mode === 'list' ? 'List' : mode === 'timeline' ? 'Timeline' : 'Week'}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="dash-link-btn"
                  onClick={() => openSection('planning')}
                >
                  Planning →
                </button>
              </div>
            </header>

            {agendaMode === 'list' && (
              <div className="dash-agenda-list">
                {upcomingClassSlots.map((slot) => (
                  <div key={slot.id} className="dash-agenda-row">
                    <span
                      className="dash-dot"
                      style={{
                        background: resolveColorDot(slot.subjectName, subjects, scheduleFile.data),
                      }}
                      aria-hidden="true"
                    />
                    <span className="dash-agenda-row__title">{slot.subjectName}</span>
                    <span className="dash-agenda-row__meta">{`${slot.start}–${slot.end}`}</span>
                  </div>
                ))}

                {todayAllTasks.map((task) => (
                  <div key={task.id} className={`dash-agenda-row${task.done ? ' is-done' : ''}`}>
                    <button
                      type="button"
                      className={`dash-check${task.done ? ' is-checked' : ''}${taskPulse && pulsedTaskId === task.id ? ' dos-pulse' : ''}`}
                      aria-label={task.done ? `Mark "${task.title}" incomplete` : `Complete "${task.title}"`}
                      aria-pressed={task.done}
                      onClick={() => handleToggleTaskWithPulse(task.id, task.done)}
                    >
                      {task.done ? '✓' : ''}
                    </button>
                    {task.subject && (
                      <span
                        className="dash-dot"
                        style={{
                          background: resolveColorDot(task.subject, subjects, scheduleFile.data),
                        }}
                        aria-hidden="true"
                      />
                    )}
                    <span className="dash-agenda-row__title">{task.title}</span>
                    {task.time && <span className="dash-agenda-row__meta">{task.time}</span>}
                  </div>
                ))}

                {upcomingEvents7d
                  .filter((ev) => ev.date > today || ev.kind === 'exam')
                  .map((ev) => renderAgendaRowEvent(ev))}

                {upcomingClassSlots.length === 0 &&
                  todayAllTasks.length === 0 &&
                  upcomingEvents7d.length === 0 && (
                    <div className="dash-empty">
                      <span>Nothing scheduled yet.</span>
                      <button
                        type="button"
                        className="dash-btn-soft"
                        onClick={() => openCaptureModal('task')}
                      >
                        + Add task
                      </button>
                    </div>
                  )}
              </div>
            )}

            {agendaMode === 'timeline' && (
              <div className="dash-timeline">
                {timelineDays.map((day) => {
                  const hasItems = day.events.length > 0 || day.tasks.length > 0
                  return (
                    <div
                      key={day.iso}
                      className={`dash-tl-day${day.isToday ? ' is-today' : ''}`}
                    >
                      <div className="dash-tl-day__label">
                        <span className="dash-tl-day__name">{day.label}</span>
                        <span className="dash-tl-day__date">{day.dateNum}</span>
                      </div>
                      <div className="dash-tl-day__bar">
                        {day.events.map((ev) => (
                          <div key={ev.id} className="dash-tl-chip">
                            <span
                              className="dash-dot"
                              style={{
                                background: resolveColorDot(
                                  ev.subjectSlug ?? ev.title,
                                  subjects,
                                  scheduleFile.data,
                                ),
                              }}
                              aria-hidden="true"
                            />
                            <span className="dash-tl-chip__text">{ev.title}</span>
                            {ev.time && <span className="dash-tl-chip__time">{ev.time}</span>}
                          </div>
                        ))}
                        {day.tasks.map((t) => (
                          <div key={t.id} className="dash-tl-chip">
                            <span
                              className="dash-dot"
                              style={{
                                background: t.done
                                  ? 'var(--color-success)'
                                  : resolveColorDot(t.subject, subjects, scheduleFile.data),
                              }}
                              aria-hidden="true"
                            />
                            <span
                              className="dash-tl-chip__text"
                              style={t.done ? { textDecoration: 'line-through', opacity: 0.65 } : undefined}
                            >
                              {t.title}
                            </span>
                            {t.time && <span className="dash-tl-chip__time">{t.time}</span>}
                          </div>
                        ))}
                        {!hasItems && (
                          <span className="dash-agenda-row__meta" style={{ paddingTop: '2px' }}>
                            —
                          </span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            {agendaMode === 'week' && (
              <>
                <div className="dash-week-strip" role="tablist" aria-label="Current week">
                  {isoWeekDays.map((day) => {
                    const isSelected = selectedWeekDayData?.iso === day.iso
                    return (
                      <button
                        key={day.iso}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        className={`dash-week-day${isSelected ? ' is-selected' : ''}${day.isToday ? ' is-today' : ''}`}
                        onClick={() => setSelectedWeekIso(day.iso)}
                      >
                        <span className="dash-week-day__letter">{day.letter}</span>
                        <span className="dash-week-day__num">{day.num}</span>
                        <span className="dash-week-day__dots" aria-hidden="true">
                          {day.hasExam && (
                            <span className="dash-week-day__dot" style={{ background: '#F59E0B' }} />
                          )}
                          {day.hasTask && (
                            <span
                              className="dash-week-day__dot"
                              style={{ background: 'var(--accent)' }}
                            />
                          )}
                          {day.hasEvent && !day.hasExam && (
                            <span
                              className="dash-week-day__dot"
                              style={{ background: 'var(--text-secondary)' }}
                            />
                          )}
                        </span>
                      </button>
                    )
                  })}
                </div>

                <SmoothCollapse open={Boolean(selectedWeekDayData)}>
                  {selectedWeekDayData && (
                    <div className="dash-week-detail dash-agenda-list">
                      {selectedWeekDayData.vacation && (
                        <div className="dash-agenda-row">
                          <span className="dash-now__vac-pill">
                            {`Vacation · ${selectedWeekDayData.vacation.name}`}
                          </span>
                        </div>
                      )}
                      {selectedWeekDayData.slots.map((slot) => (
                        <div key={slot.id} className="dash-agenda-row">
                          <span
                            className="dash-dot"
                            style={{
                              background: resolveColorDot(slot.name, subjects, scheduleFile.data),
                            }}
                            aria-hidden="true"
                          />
                          <span className="dash-agenda-row__title">{slot.name}</span>
                          <span className="dash-agenda-row__meta">{`${slot.start}–${slot.end}`}</span>
                        </div>
                      ))}
                      {selectedWeekDayData.tasks.map((task) => (
                        <div
                          key={task.id}
                          className={`dash-agenda-row${task.done ? ' is-done' : ''}`}
                        >
                          <button
                            type="button"
                            className={`dash-check${task.done ? ' is-checked' : ''}${taskPulse && pulsedTaskId === task.id ? ' dos-pulse' : ''}`}
                            aria-label={task.done ? `Mark "${task.title}" incomplete` : `Complete "${task.title}"`}
                            aria-pressed={task.done}
                            onClick={() => handleToggleTaskWithPulse(task.id, task.done)}
                          >
                            {task.done ? '✓' : ''}
                          </button>
                          <span className="dash-agenda-row__title">{task.title}</span>
                          {task.time && <span className="dash-agenda-row__meta">{task.time}</span>}
                        </div>
                      ))}
                      {selectedWeekDayData.events.map((ev) => (
                        <div key={ev.id} className="dash-agenda-row">
                          <span
                            className="dash-dot"
                            style={{
                              background: resolveColorDot(
                                ev.subjectSlug ?? ev.title,
                                subjects,
                                scheduleFile.data,
                              ),
                            }}
                            aria-hidden="true"
                          />
                          <span className="dash-agenda-row__title">{ev.title}</span>
                          {ev.kind === 'exam' && (
                            <span className="dash-badge dash-badge--warn">Exam</span>
                          )}
                        </div>
                      ))}
                      {selectedWeekDayData.slots.length === 0 &&
                        selectedWeekDayData.tasks.length === 0 &&
                        selectedWeekDayData.events.length === 0 && (
                          <div className="dash-empty">No items for this day.</div>
                        )}
                    </div>
                  )}
                </SmoothCollapse>
              </>
            )}
          </article>

          {/* Right Column Stack: Finances + Habits · Today */}
          <div className="dash-stack">
            {/* Finances Card */}
            <article className="dash-card">
              <header className="dash-card__head">
                <h2 className="dash-card__title">Finances</h2>
                <div className="dash-card__head-actions">
                  <button
                    type="button"
                    className="dash-btn-soft"
                    onClick={() => openCaptureModal('finance')}
                  >
                    + Log
                  </button>
                  <button
                    type="button"
                    className="dash-link-btn"
                    onClick={() => onOpenPersonalSubView('finances')}
                  >
                    View finances →
                  </button>
                </div>
              </header>

              <div className="dash-fin-figures">
                <div className="dash-fin-stat">
                  <span className="dash-fin-stat__label">Total</span>
                  <span className="dash-fin-stat__value">{formatEur(totalEur)}</span>
                </div>
                <div className="dash-fin-stat">
                  <span className="dash-fin-stat__label">To spend</span>
                  <span className="dash-fin-stat__value">{formatEur(toSpendEur)}</span>
                </div>
              </div>

              <div className="dash-fin-month">
                <span>This month</span>
                <span
                  className={`dash-fin-month__val${monthNetEur > 0 ? ' is-pos' : monthNetEur < 0 ? ' is-neg' : ''}`}
                >
                  {monthNetEur > 0
                    ? `+${monthNetEur.toFixed(2)} €`
                    : monthNetEur < 0
                      ? `−${Math.abs(monthNetEur).toFixed(2)} €`
                      : '0.00 €'}
                </span>
              </div>

              {primaryVaultTarget > 0 ? (
                <div className="dash-vault">
                  <div className="dash-vault__head">
                    <span>{`${primaryVaultName} · ${formatEur(primaryVaultSaved)} / ${primaryVaultTarget} €`}</span>
                    <span>{`${primaryVaultPct}%`}</span>
                  </div>
                  <div
                    className="dash-vault__track"
                    role="progressbar"
                    aria-label={`${primaryVaultName} savings progress`}
                    aria-valuemin={0}
                    aria-valuemax={primaryVaultTarget}
                    aria-valuenow={Math.round(primaryVaultSaved)}
                  >
                    <div
                      className="dash-vault__fill"
                      style={{ width: `${primaryVaultPct}%`, background: primaryVaultColor }}
                    />
                  </div>
                </div>
              ) : (
                <div className="dash-vault">
                  <div className="dash-vault__head">
                    <span>{primaryVaultName}</span>
                    <span>—</span>
                  </div>
                </div>
              )}
            </article>

            {/* Habits · Today Card */}
            <article className="dash-card">
              <header className="dash-card__head">
                <h2 className="dash-card__title">Habits · Today</h2>
                <button
                  type="button"
                  className="dash-link-btn"
                  onClick={() => onOpenPersonalSubView('habits')}
                >
                  Habits →
                </button>
              </header>

              <div className="dash-habits-grid">
                <button
                  type="button"
                  className={`dash-habit-tile${readingDone ? ' is-done' : ''}${readingPulse ? ' dos-pulse' : ''}`}
                  aria-pressed={readingDone}
                  onClick={() => {
                    const prev = readingDone
                    const next = !prev
                    setOptimisticReading(next)
                    if (next) triggerReadingPulse()
                    void gamification
                      .toggleDailyReading()
                      .then((done) => {
                        setOptimisticReading(null)
                        showSyncToast(done ? 'Reading checked' : 'Reading unchecked')
                      })
                      .catch(() => {
                        setOptimisticReading(prev)
                        showSyncToast('Could not update reading')
                      })
                  }}
                >
                  <span className="dash-habit-tile__check" aria-hidden="true">
                    {readingDone ? '✓' : ''}
                  </span>
                  <span className="dash-habit-tile__copy">
                    <span>Reading</span>
                    <span className="dash-habit-tile__sub">
                      {readingDone ? 'Done' : 'Tap to check'}
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  className={`dash-habit-tile${mentalCap.totalCr > 0 ? ' is-done' : ''}`}
                  onClick={() => openSection('practice')}
                >
                  <span className="dash-habit-tile__check" aria-hidden="true">
                    {mentalCap.totalCr > 0 ? '✓' : ''}
                  </span>
                  <span className="dash-habit-tile__copy">
                    <span>Mental</span>
                    <span className="dash-habit-tile__sub">{`${mentalCap.totalCr} / ${mentalCap.cap} cr`}</span>
                  </span>
                </button>

                <button
                  type="button"
                  className={`dash-habit-tile${workoutDoneToday ? ' is-done' : ''}`}
                  onClick={() => openCaptureModal('workout')}
                >
                  <span className="dash-habit-tile__check" aria-hidden="true">
                    {workoutDoneToday ? '✓' : ''}
                  </span>
                  <span className="dash-habit-tile__copy">
                    <span>Workout</span>
                    <span className="dash-habit-tile__sub">
                      {workoutDoneToday ? 'Logged' : 'Log session'}
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  className={`dash-habit-tile${checkinDoneToday ? ' is-done' : ''}`}
                  onClick={onOpenCheckin}
                >
                  <span className="dash-habit-tile__check" aria-hidden="true">
                    {checkinDoneToday ? '✓' : ''}
                  </span>
                  <span className="dash-habit-tile__copy">
                    <span>Check-in</span>
                    <span className="dash-habit-tile__sub">
                      {checkinDoneToday ? 'Recorded' : 'Open 5S'}
                    </span>
                  </span>
                </button>
              </div>

              {customHabitsToday.length > 0 && (
                <div className="dash-custom-habits">
                  {customHabitsToday.map((habit) => (
                    <button
                      key={habit.id}
                      type="button"
                      className={`dash-custom-habit-row${habit.done ? ' is-done' : ''}`}
                      onClick={() => onToggleHabit(habit.id, todayWeekday)}
                    >
                      <span
                        className={`dash-check${habit.done ? ' is-checked' : ''}`}
                        aria-hidden="true"
                      >
                        {habit.done ? '✓' : ''}
                      </span>
                      <span>{habit.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </article>
          </div>
        </div>

        {/* Bottom Block: Live Mini-View of Stats */}
        <article className="dash-card" aria-label="Live stats overview">
          <header className="dash-card__head">
            <h2 className="dash-card__title">Stats</h2>
            <button
              type="button"
              className="dash-link-btn"
              onClick={() => openStatsSubView('hub')}
            >
              Open Stats →
            </button>
          </header>

          <div className="dash-stats-mini">
            <div className="dash-stats-zone--radar">
              <PlayerHexagonRadar
                compact
                axes={radarAxes}
                rank={liveRank.rank}
                index={liveRank.index}
                streak={dailyStreak.days}
                locked={profile.isDebtor}
                onNavigate={handleRadarNavigate}
              />
            </div>

            <div className="dash-stats-zone--quota" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
              <QuotaRingGauge
                compact
                creditsBalance={profile.creditsBalance}
                frozenCredits={frozenCollateral}
                weeklyQuota={effectiveQuota.quota}
                rolloverCap={rolloverCap}
                hoursToClose={hoursToClose}
                isDebtor={profile.isDebtor}
              />
              {effectiveQuota.isReduced && (
                <span className="dash-badge dash-badge--warn">
                  Reduced quota · Vacation
                </span>
              )}
            </div>

            <div className="dash-stats-batteries">
              <SegmentedBatteryBar compact label="Physical" value={profile.physicalBattery} />
              <SegmentedBatteryBar compact label="Mental" value={profile.mentalBattery} />
            </div>
          </div>
        </article>
      </section>

      {/* ── Quick Capture Modals ───────────────────────────────────────── */}
      {captureModal}
    </div>
  )
}
