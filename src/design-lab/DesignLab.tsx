import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { fetchCurriculum, fetchLessons } from '../lib/api'
import { DesktopOnlyCard, useIsMobile } from '../components/ModalPortal'
import {
  isoWeekKey,
  minutesOf,
  monthKey,
  shortDate,
  todayISO,
  uid,
  weekdayIndex,
} from '../lib/dates'
import { getSupabaseClient, isCloudMode } from '../lib/supabase'
import { GlobalTimerProvider } from '../lib/GlobalTimerContext'
import { ThemeProvider } from '../lib/ThemeContext'
import { useDiskFile } from '../lib/useDiskFile'
import type {
  CalendarEvent,
  CalendarFile,
  CurriculumLessonRow,
  CurriculumResponse,
  CustomOlympiadsFile,
  EventKind,
  FinancesFile,
  HabitsFile,
  LearningProgressFile,
  ProjectsFile,
  ScheduleFile,
  StudyNote,
  StudyNotesFile,
  Task,
  TaskDraft,
  TasksFile,
  Transaction,
  TransactionType,
  TypingProgressFile,
  TypingSessionRecord,
  VacationPeriod,
  WhiteboardFile,
  WishlistFile,
  WishlistItem,
  WorkoutSession,
  WorkoutSplit,
  WorkoutsFile,
} from '../types'
import {
  HabitsBentoView,
  normalizeHabitDays,
} from './BentoWidgets'
import { WorkoutsView } from './WorkoutsView'
import type { SesionRutina } from './gymV3Engine'
import { useGymV3 } from '../lib/useGymV3'
import { FinancesView } from './FinancesView'
import personalHabitsImg from './assets/personal-habits.jpg'
import personalFinancesImg from './assets/personal-finances.jpg'
import personalWorkoutsImg from './assets/personal-workouts.jpg'
import personalProjectsImg from './assets/personal-projects.jpg'
import { GradeExamModal } from '../gamification/GradeExamModal'
import {
  buildStatsCalendarBadges,
  computeTaskDurationMinutes,
  findScheduleSlotForExam,
  findTargetExamForStudyTask,
  matchSubjectSlugFromText,
} from '../gamification/planningBridge'
import {
  createEmptyCheckin,
  getSleepStreakDays,
  toLocalIsoDate,
} from '../gamification/engine'
import {
  QuickCheckinModal,
  type NightSavePayload,
} from '../gamification/QuickCheckinModal'
import type { ExamRecord, GemTransaction } from '../gamification/types'
import { useGamification } from '../gamification/useGamification'
import { SystemHub, type StatsTab } from '../gamification/SystemHub'
import type { StatsSubView } from '../routes'
import './design-lab.css'
import { StudyHubViews, type StudyView } from './StudyHubViews'
import type { ElectronicsCourseFile } from './electronics/types'
import { TypingPractice } from './typing/TypingPractice'
import { ZetamacPractice } from './ZetamacPractice'
import { TimedPracticeView } from './TimedPracticeView'
import { ProjectsBentoView } from './ProjectsBentoView'
import { AppSidebar } from './AppSidebar'
import { WhiteboardLab } from './WhiteboardLab'
import { PracticeHubView, type PracticeToolId } from './PracticeHubView'
import { PlanningView } from './PlanningView'
import { DashboardView } from './DashboardView'
import './personal.css'

export type SectionId = 'home' | 'study' | 'planning' | 'personal' | 'practice' | 'stats'
type PersonalView = 'root' | 'habits' | 'finances' | 'workouts' | 'projects'

const EMPTY_TASKS: TasksFile = { tasks: [] }
const EMPTY_CALENDAR: CalendarFile = { events: [] }
const EMPTY_HABITS: HabitsFile = { habits: [], log: {} }
const EMPTY_FINANCES: FinancesFile = { currency: 'EUR', transactions: [] }
const EMPTY_WISHLIST: WishlistFile = { items: [] }
const EMPTY_WORKOUTS: WorkoutsFile = { splits: [], sessions: [] }
const EMPTY_PROJECTS: ProjectsFile = { projects: [] }
const EMPTY_WHITEBOARD: WhiteboardFile = {
  activeBoardId: 'board-1',
  boards: [
    {
      id: 'board-1',
      name: 'Board 1',
      gridMode: 'square',
      template: 'clean',
      snapToGrid: false,
      strokes: [],
      updatedAt: new Date().toISOString(),
    },
  ],
}
const EMPTY_ELECTRONICS_COURSE: ElectronicsCourseFile = {
  completedLessonIds: [],
  completedBenchIds: [],
  streak: { count: 0, lastDate: null },
  ownedItemIds: [],
  customBoxItems: [],
  journalEntries: [],
  importedUnits: [],
  safetyCheckedByBench: {},
}
const EMPTY_TYPING: TypingProgressFile = {
  keyStats: {},
  sessions: [],
  bestWpm: 0,
  currentStep: 0,
  totalCharsTyped: 0,
  streak: { lastDate: null, count: 0 },
}
const EMPTY_PROGRESS: LearningProgressFile = {
  currentLesson: null,
  currentLessonId: null,
  completedLessons: [],
  lessons: {},
  reviewQueue: [],
  errorLog: [],
}
const FALLBACK_SCHEDULE: ScheduleFile = {
  title: 'Weekly Timetable',
  days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
  slots: [],
  subjects: {},
  grid: [],
}

function normalizeScheduleTime(raw: string): string | null {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(raw.trim())
  if (!match) return null
  return `${match[1]!.padStart(2, '0')}:${match[2]!}`
}

function formatMinutesHHMM(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMinutes))
  const h = Math.floor(clamped / 60)
  const m = clamped % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

function formatClock(now: Date): string {
  return now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

/* ── Main DesignLab Component (Refined V1) ──────────────────────────────────────────────── */

export interface DesignLabProps {
  initialSection?: SectionId
  initialLessonId?: string | null
  initialStudyView?: StudyView
  initialPersonalView?: PersonalView
  initialStatsView?: StatsSubView
}

export function DesignLab(props: DesignLabProps) {
  return (
    <ThemeProvider>
      <GlobalTimerProvider>
        <DesignLabInner {...props} />
      </GlobalTimerProvider>
    </ThemeProvider>
  )
}

function DesignLabInner({
  initialSection = 'home',
  initialLessonId = null,
  initialStudyView = 'root',
  initialPersonalView = 'root',
  initialStatsView = 'hub',
}: DesignLabProps) {
  const cloudMode = isCloudMode()
  const isMobile = useIsMobile()
  const scrollContainerRef = useRef<HTMLElement | null>(null)
  const [section, setSection] = useState<SectionId>(initialSection)
  const [practiceTab, setPracticeTab] = useState<PracticeToolId>('hub')
  const [personalView, setPersonalView] = useState<PersonalView>(initialPersonalView)
  const [studyInitialView, setStudyInitialView] = useState<StudyView>(initialStudyView)
  const [activeReaderLessonId, setActiveReaderLessonId] = useState<string | null>(initialLessonId)
  const [studyInSubview, setStudyInSubview] = useState<boolean>(
    Boolean(initialLessonId) || initialStudyView !== 'root',
  )
  const [studyResetNonce, setStudyResetNonce] = useState(0)
  const [planningResetNonce, setPlanningResetNonce] = useState(0)
  const [openStatsShopNonce, setOpenStatsShopNonce] = useState(0)
  const [statsTab, setStatsTab] = useState<StatsTab>(
    initialStatsView === 'physical' ||
      initialStatsView === 'gym' ||
      initialStatsView === 'club' ||
      initialStatsView === 'gam-tree' ||
      initialStatsView === 'academic' ||
      initialStatsView === 'ioai' ||
      initialStatsView === 'library' ||
      initialStatsView === 'mental'
      ? initialStatsView
      : 'hub',
  )
  const [statsQuickView, setStatsQuickView] = useState<'checkin' | 'night' | null>(
    initialStatsView === 'checkin' || initialStatsView === 'night' ? initialStatsView : null,
  )
  const [phrase, setPhrase] = useState<string>('Quiet rooms build louder futures.')
  const [heroVariant, setHeroVariant] = useState<'hands' | 'orb'>('hands')
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(true)

  // Live clock
  const [now, setNow] = useState<Date>(() => new Date())
  const [reminderNow, setReminderNow] = useState<Date>(() => new Date())
  const [globalReminderOpen, setGlobalReminderOpen] = useState(false)
  const [globalReminderMode, setGlobalReminderMode] = useState<'checkin' | 'night'>('checkin')
  const autoOpenedForRef = useRef<'checkin' | 'night' | null>(null)
  const dismissedCheckinRef = useRef<string | null>(null)
  const dismissedNightRef = useRef<string | null>(null)

  // Selected day in Planning
  const [selectedDay, setSelectedDay] = useState<string>(() => todayISO())

  // Real disk/cloud files via useDiskFile
  const tasksFile = useDiskFile<TasksFile>('tasks', 'json', EMPTY_TASKS)
  const quickNotes = useDiskFile<string>('quick-notes', 'text', '')
  const wishlistFile = useDiskFile<WishlistFile>('wishlist', 'json', EMPTY_WISHLIST)
  const scheduleFile = useDiskFile<ScheduleFile>('schedule', 'json', FALLBACK_SCHEDULE)
  const calendarFile = useDiskFile<CalendarFile>('calendar', 'json', EMPTY_CALENDAR)
  const habitsFile = useDiskFile<HabitsFile>('habits', 'json', EMPTY_HABITS)
  const financesFile = useDiskFile<FinancesFile>('finances', 'json', EMPTY_FINANCES)
  const workoutsFile = useDiskFile<WorkoutsFile>('workouts', 'json', EMPTY_WORKOUTS)
  const projectsFile = useDiskFile<ProjectsFile>('projects', 'json', EMPTY_PROJECTS)
  const whiteboardFile = useDiskFile<WhiteboardFile>('whiteboard', 'json', EMPTY_WHITEBOARD)
  const typingFile = useDiskFile<TypingProgressFile>('typing', 'json', EMPTY_TYPING)
  const studyNotesFile = useDiskFile<StudyNotesFile>('study-notes', 'json', { notes: [] })
  const customOlympiadsFile = useDiskFile<CustomOlympiadsFile>('custom-olympiads', 'json', {
    olympiads: [],
  })
  const electronicsCourseFile = useDiskFile<ElectronicsCourseFile>(
    'electronics-course',
    'json',
    EMPTY_ELECTRONICS_COURSE,
  )
  const [sessionTypingUpdates, setSessionTypingUpdates] = useState<TypingSessionRecord[]>([])
  const liveTypingProgress = useMemo<TypingProgressFile>(() => {
    if (sessionTypingUpdates.length === 0) return typingFile.data
    const existingIds = new Set((typingFile.data.sessions ?? []).map((s) => s.id))
    const extras = sessionTypingUpdates.filter((s) => !existingIds.has(s.id))
    if (extras.length === 0) return typingFile.data
    const mergedSessions = [...(typingFile.data.sessions ?? []), ...extras].slice(-60)
    const bestWpm = mergedSessions.reduce(
      (max, s) => Math.max(max, s.wpm),
      typingFile.data.bestWpm ?? 0,
    )
    return {
      ...typingFile.data,
      sessions: mergedSessions,
      bestWpm,
    }
  }, [typingFile.data, sessionTypingUpdates])
  const learningProgress = useDiskFile<LearningProgressFile>(
    'learning-progress',
    'json',
    EMPTY_PROGRESS,
  )
  const gamification = useGamification()
  const gymV3 = useGymV3()

  const [syncToast, setSyncToast] = useState<{
    message: string
    actionLabel?: string
    onAction?: () => void
  } | null>(null)
  const syncToastTimerRef = useRef<number | null>(null)
  const reconciledRef = useRef(false)
  const vaultMigratedRef = useRef(false)
  const skipNextPersonalToStatsSyncRef = useRef(false)
  const [planningGradeTarget, setPlanningGradeTarget] = useState<{
    exam: ExamRecord
    mode: 'grade' | 'edit'
  } | null>(null)
  const openingGradeEventRef = useRef<string | null>(null)

  const showSyncToast = useCallback(
    (message: string, actionLabel?: string, onAction?: () => void): void => {
      if (syncToastTimerRef.current !== null) {
        window.clearTimeout(syncToastTimerRef.current)
      }
      setSyncToast({ message, actionLabel, onAction })
      syncToastTimerRef.current = window.setTimeout(() => {
        setSyncToast(null)
        syncToastTimerRef.current = null
      }, 3200)
    },
    [],
  )

  useEffect(() => {
    return () => {
      if (syncToastTimerRef.current !== null) {
        window.clearTimeout(syncToastTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    setSection((prev) => (prev === initialSection ? prev : initialSection))
  }, [initialSection])

  useEffect(() => {
    window.scrollTo(0, 0)
    scrollContainerRef.current?.scrollTo({ top: 0 })
  }, [section, personalView, practiceTab, statsTab, activeReaderLessonId])

  useEffect(() => {
    if (initialPersonalView === 'workouts') {
      setPersonalView('workouts')
    }
  }, [initialPersonalView])

  useEffect(() => {
    setActiveReaderLessonId(initialLessonId)
  }, [initialLessonId])

  useEffect(() => {
    if (initialStatsView === 'checkin' || initialStatsView === 'night') {
      setStatsQuickView(initialStatsView)
    } else if (
      initialStatsView === 'physical' ||
      initialStatsView === 'gym' ||
      initialStatsView === 'club' ||
      initialStatsView === 'gam-tree' ||
      initialStatsView === 'academic' ||
      initialStatsView === 'ioai' ||
      initialStatsView === 'library' ||
      initialStatsView === 'mental'
    ) {
      setStatsTab(initialStatsView)
      setStatsQuickView(null)
    } else {
      setStatsTab('hub')
      setStatsQuickView(null)
    }
  }, [initialStatsView])

  const openSection = (next: SectionId, targetPracticeTool: PracticeToolId = 'hub'): void => {
    if (next === 'home' && section === 'home') {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
    if (next === 'personal') setPersonalView('root')
    if (next === 'study') {
      setActiveReaderLessonId(null)
      setStudyInitialView('root')
      setStudyInSubview(false)
      setStudyResetNonce((n) => n + 1)
    }
    if (next === 'planning') {
      setSelectedDay(todayISO())
      setPlanningResetNonce((n) => n + 1)
    }
    if (next === 'practice') setPracticeTab(targetPracticeTool)
    if (next === 'stats') {
      setStatsTab('hub')
      setStatsQuickView(null)
    }
    setStudyInSubview(false)
    setSection(next)
    const targetHash = `#/${next}`
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash
    }
  }

  const handleStatsTabChange = (nextTab: StatsTab): void => {
    setStatsTab(nextTab)
    setStatsQuickView(null)
    const targetHash = nextTab === 'hub' ? '#/stats' : `#/stats/${nextTab}`
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash
    }
  }

  const handleClearStatsQuickView = (): void => {
    setStatsQuickView(null)
    const targetHash = statsTab === 'hub' ? '#/stats' : `#/stats/${statsTab}`
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash
    }
  }

  const openStatsSubView = useCallback((nextTab: StatsTab): void => {
    setStudyInSubview(false)
    setSection('stats')
    setStatsTab(nextTab)
    setStatsQuickView(null)
    const targetHash = nextTab === 'hub' ? '#/stats' : `#/stats/${nextTab}`
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash
    }
  }, [])

  // Idempotent startup reconciliation between Calendar exam events and Stats ExamRecords.
  useEffect(() => {
    if (reconciledRef.current) return
    if (
      calendarFile.status !== 'ready' ||
      gamification.status !== 'ready' ||
      scheduleFile.status !== 'ready'
    ) {
      return
    }
    reconciledRef.current = true

    const reconcile = async (): Promise<void> => {
      const currentEvents = calendarFile.data.events
      const currentExams = gamification.state.exams
      const subjects = gamification.state.subjects

      const eventPatches = new Map<string, Partial<CalendarEvent>>()
      const eventsToCreateExamsFor: CalendarEvent[] = []
      const matchedExamIds = new Set<string>()

      for (const ev of currentEvents) {
        if (ev.linkedExamId) {
          matchedExamIds.add(ev.linkedExamId)
          continue
        }
        if (ev.kind !== 'exam') continue

        const evTitleNorm = ev.title.trim().toLowerCase()
        const match = currentExams.find(
          (ex) => ex.examDate === ev.date && ex.title.trim().toLowerCase() === evTitleNorm,
        )
        if (match) {
          eventPatches.set(ev.id, {
            linkedExamId: match.id,
            subjectSlug: match.subjectSlug,
          })
          matchedExamIds.add(match.id)
        } else {
          eventsToCreateExamsFor.push(ev)
        }
      }

      for (const ev of eventsToCreateExamsFor) {
        const subjectSlug =
          ev.subjectSlug ??
          matchSubjectSlugFromText(ev.title, subjects) ??
          subjects[0]?.slug ??
          'mathematics-ii'
        try {
          const created = await gamification.createExam({
            subjectSlug,
            title: ev.title,
            examDate: ev.date,
          })
          eventPatches.set(ev.id, {
            linkedExamId: created.id,
            subjectSlug: created.subjectSlug,
          })
          matchedExamIds.add(created.id)
        } catch {
          // Ignore malformed legacy calendar exam events during reconciliation.
        }
      }

      for (const ev of currentEvents) {
        if (ev.kind !== 'exam' || ev.time) continue
        const existingPatch = eventPatches.get(ev.id)
        const subjectOrTitle = existingPatch?.subjectSlug ?? ev.subjectSlug ?? ev.title
        const slot = findScheduleSlotForExam(ev.date, subjectOrTitle, scheduleFile.data, subjects)
        if (slot) {
          eventPatches.set(ev.id, {
            ...existingPatch,
            time: slot.start,
            endTime: slot.end,
          })
        }
      }

      const missingCalendarEvents: CalendarEvent[] = []
      for (const ex of currentExams) {
        if (ex.settledAt) continue
        if (matchedExamIds.has(ex.id)) continue
        const exTitleNorm = ex.title.trim().toLowerCase()
        const hasMatchingEvent = currentEvents.some(
          (ev) =>
            ev.linkedExamId === ex.id ||
            (ev.kind === 'exam' &&
              ev.date === ex.examDate &&
              ev.title.trim().toLowerCase() === exTitleNorm),
        )
        if (!hasMatchingEvent) {
          const slot = findScheduleSlotForExam(
            ex.examDate,
            ex.subjectSlug,
            scheduleFile.data,
            subjects,
          )
          missingCalendarEvents.push({
            id: uid(),
            title: ex.title,
            date: ex.examDate,
            kind: 'exam',
            linkedExamId: ex.id,
            subjectSlug: ex.subjectSlug,
            ...(slot ? { time: slot.start, endTime: slot.end } : {}),
          })
        }
      }

      if (eventPatches.size > 0 || missingCalendarEvents.length > 0) {
        calendarFile.update((prev) => ({
          ...prev,
          events: [
            ...prev.events.map((ev) => {
              const patch = eventPatches.get(ev.id)
              return patch ? { ...ev, ...patch } : ev
            }),
            ...missingCalendarEvents,
          ],
        }))
      }
    }

    void reconcile()
  }, [
    calendarFile.status,
    calendarFile.data.events,
    calendarFile.update,
    gamification.status,
    gamification.state.exams,
    gamification.state.subjects,
    gamification.createExam,
    scheduleFile.status,
    scheduleFile.data,
  ])

  const [curriculum, setCurriculum] = useState<CurriculumResponse | null>(null)
  const [readyLessonIds, setReadyLessonIds] = useState<Set<string>>(() => new Set())

  useEffect(() => {
    let active = true
    Promise.allSettled([fetchCurriculum(), fetchLessons()]).then(([currRes, lessonsRes]) => {
      if (!active) return
      if (currRes.status === 'fulfilled') {
        setCurriculum(currRes.value)
      }
      if (lessonsRes.status === 'fulfilled') {
        setReadyLessonIds(
          new Set(
            lessonsRes.value.lessons
              .filter((item) => item.meta.status === 'ready')
              .map((item) => item.meta.id),
          ),
        )
      }
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const activeEl = document.activeElement
      const tag = activeEl?.tagName
      const isInput =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        (activeEl instanceof HTMLElement && activeEl.isContentEditable)

      if (section === 'home') {
        if (isInput) return
        if (document.querySelector('[role="dialog"]')) return
        if (e.key === '1') openSection('study')
        else if (e.key === '2') openSection('planning')
        else if (e.key === '3') openSection('personal')
        else if (e.key === '4') openSection('practice')
        else if (e.key === '5') openSection('stats')
      } else if (e.key === 'Escape' && !isInput) {
        if (document.querySelector('[role="dialog"]')) return
        openSection('home')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [section])

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15_000)
    return () => window.clearInterval(id)
  }, [])

  // Poll local clock once per minute so Night Close auto-pops at 21:00 while tab stays open.
  useEffect(() => {
    const id = window.setInterval(() => setReminderNow(new Date()), 60_000)
    return () => window.clearInterval(id)
  }, [])

  const reminderTodayIso = toLocalIsoDate(reminderNow)
  const globalTodayCheckin = useMemo(
    () =>
      gamification.state.checkins[reminderTodayIso] ??
      createEmptyCheckin(
        reminderTodayIso,
        gamification.state.profile,
        gamification.state.profile.updatedAt,
      ),
    [gamification.state.checkins, reminderTodayIso, gamification.state.profile],
  )
  const globalSleepStreakDays = useMemo(
    () => getSleepStreakDays(gamification.state.checkins, reminderTodayIso),
    [gamification.state.checkins, reminderTodayIso],
  )
  const globalHasEarnedDayActivityToday = useMemo(
    () =>
      gamification.state.ledger.some(
        (entry) =>
          entry.date === reminderTodayIso &&
          entry.kind === 'earn' &&
          typeof entry.meta?.dayType === 'string',
      ),
    [gamification.state.ledger, reminderTodayIso],
  )

  const needsMorningCheckin =
    gamification.status === 'ready' &&
    (globalTodayCheckin.sleepHours === null || globalTodayCheckin.bodyState === null)
  const needsNightClose =
    gamification.status === 'ready' &&
    reminderNow.getHours() >= 21 &&
    !globalTodayCheckin.nightClosed
  const statsHasDirectQuickView =
    section === 'stats' && (statsQuickView === 'checkin' || statsQuickView === 'night')

  useEffect(() => {
    if (gamification.status !== 'ready') return
    if (globalReminderOpen) return
    if (statsHasDirectQuickView) return
    if (planningGradeTarget !== null) return

    if (needsMorningCheckin && dismissedCheckinRef.current !== reminderTodayIso) {
      autoOpenedForRef.current = 'checkin'
      setGlobalReminderMode('checkin')
      setGlobalReminderOpen(true)
      return
    }

    if (
      !needsMorningCheckin &&
      needsNightClose &&
      dismissedNightRef.current !== reminderTodayIso
    ) {
      autoOpenedForRef.current = 'night'
      setGlobalReminderMode('night')
      setGlobalReminderOpen(true)
    }
  }, [
    gamification.status,
    globalReminderOpen,
    statsHasDirectQuickView,
    planningGradeTarget,
    needsMorningCheckin,
    needsNightClose,
    reminderTodayIso,
  ])

  const handleDismissGlobalReminder = useCallback((): void => {
    const triggerMode = autoOpenedForRef.current ?? globalReminderMode
    if (triggerMode === 'checkin') {
      dismissedCheckinRef.current = reminderTodayIso
    } else {
      dismissedNightRef.current = reminderTodayIso
    }
    autoOpenedForRef.current = null
    setGlobalReminderOpen(false)
  }, [globalReminderMode, reminderTodayIso])

  const handleCloseGlobalReminder = useCallback((): void => {
    autoOpenedForRef.current = null
    setGlobalReminderOpen(false)
  }, [])

  const handleGlobalMorningSave = useCallback(
    async (
      input: Parameters<typeof gamification.submitMorningCheckin>[0],
    ): Promise<unknown> => {
      const res = await gamification.submitMorningCheckin(input)
      showSyncToast('Check-in saved')
      return res
    },
    [gamification, showSyncToast],
  )

  const handleGlobalNightSave = useCallback(
    async (payload: NightSavePayload): Promise<void> => {
      if (payload.socialMinutes !== globalTodayCheckin.socialMinutes) {
        await gamification.logSocialMinutes(payload.socialMinutes)
      }
      if (payload.readingDone !== globalTodayCheckin.readingDone) {
        await gamification.toggleDailyReading()
      }
      if (payload.dayType) {
        await gamification.logDayActivity({
          dayType: payload.dayType,
          microMissionDone: payload.microMissionDone,
          earnCredits: payload.dayActivityCredits,
          label: payload.dayActivityLabel,
        })
      }
      await gamification.submitNightlyClose({
        microMissionDone: payload.microMissionDone,
        notes: payload.notes,
      })
      showSyncToast('Day closed')
    },
    [gamification, globalTodayCheckin.socialMinutes, globalTodayCheckin.readingDone, showSyncToast],
  )

  // Real derived data
  const today = todayISO()
  const completedIds = useMemo(
    () => new Set(learningProgress.data.completedLessons ?? []),
    [learningProgress.data.completedLessons],
  )

  const nextLesson = useMemo<CurriculumLessonRow | null>(() => {
    if (!curriculum) return null
    const byId = new Map(curriculum.lessons.map((l) => [l.id, l]))
    const currentId = learningProgress.data.currentLessonId
    if (currentId && byId.has(currentId) && !completedIds.has(currentId)) {
      return byId.get(currentId) ?? null
    }
    for (const id of curriculum.studyOrder) {
      if (!completedIds.has(id) && byId.has(id)) {
        return byId.get(id) ?? null
      }
    }
    return curriculum.lessons[0] ?? null
  }, [curriculum, learningProgress.data.currentLessonId, completedIds])

  const weekKey = isoWeekKey(now)
  const todayWeekday = weekdayIndex(now)
  const nowMinutes = now.getHours() * 60 + now.getMinutes()

  const activeScheduleSlotIdx = useMemo(() => {
    if (todayWeekday > 4) return -1
    return scheduleFile.data.slots.findIndex((slot) => {
      const startM = minutesOf(slot.start)
      const endM = minutesOf(slot.end)
      return nowMinutes >= startM && nowMinutes < endM
    })
  }, [scheduleFile.data.slots, todayWeekday, nowMinutes])

  const scheduleSubjectOptions = useMemo(() => {
    const names = new Set<string>()
    for (const key of Object.keys(scheduleFile.data.subjects)) {
      const trimmed = key.trim()
      if (trimmed) names.add(trimmed)
    }
    for (const row of scheduleFile.data.grid) {
      for (const cell of row) {
        const trimmed = cell?.trim()
        if (trimmed) names.add(trimmed)
      }
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b))
  }, [scheduleFile.data.subjects, scheduleFile.data.grid])

  // Subject options for the task composer: timetable subjects + IOAI first.
  const taskSubjectOptions = useMemo(
    () => ['IOAI', ...scheduleSubjectOptions.filter((s) => s !== 'IOAI')],
    [scheduleSubjectOptions],
  )

  const activeClassLabel = useMemo(() => {
    if (todayWeekday > 4 || activeScheduleSlotIdx < 0) return null
    const slot = scheduleFile.data.slots[activeScheduleSlotIdx]
    if (!slot) return null
    const name = slot.label ?? scheduleFile.data.grid[activeScheduleSlotIdx]?.[todayWeekday] ?? null
    return name ? `${name} (${slot.start}–${slot.end})` : null
  }, [scheduleFile.data, todayWeekday, activeScheduleSlotIdx])

  const weeklyHabitsPct = useMemo(() => {
    const habits = habitsFile.data.habits
    if (habits.length === 0) return 0
    const weekMap = habitsFile.data.log[weekKey] ?? {}
    let scheduledTotal = 0
    let checked = 0
    for (const h of habits) {
      const days = normalizeHabitDays(h)
      const row = weekMap[h.id] ?? []
      scheduledTotal += days.length
      for (const d of days) {
        if (row[d]) checked += 1
      }
    }
    return scheduledTotal > 0 ? Math.round((checked / scheduledTotal) * 100) : 0
  }, [habitsFile.data, weekKey])

  const currentMonthKey = monthKey(now)
  const workoutsThisMonthCount = useMemo(() => {
    const v3Count = gymV3.sessions.filter((s) => s.fecha.startsWith(currentMonthKey)).length
    if (v3Count > 0 || gymV3.sessions.length > 0) return v3Count
    return workoutsFile.data.sessions.filter((s) => s.date.startsWith(currentMonthKey)).length
  }, [gymV3.sessions, workoutsFile.data.sessions, currentMonthKey])

  const gymV3Summary = useMemo(() => {
    if (!gymV3.resolved) return null
    const { rutina, statusKind, activeSession, nextSession, periodizationInfo } = gymV3.resolved
    const doneToday = Boolean(
      activeSession &&
        gymV3.sessions.some(
          (s) =>
            s.fecha === today &&
            s.rutina_id === rutina.id &&
            s.sesion_id === activeSession.id,
        ),
    )
    return {
      routineTitle: rutina.titulo,
      statusKind,
      activeLabel: activeSession?.etiqueta_dia ?? null,
      activeTitle: activeSession?.titulo ?? null,
      nextLabel: nextSession?.etiqueta_dia ?? null,
      nextTitle: nextSession?.titulo ?? null,
      isDeload: Boolean(periodizationInfo?.isDeload),
      doneToday,
    }
  }, [gymV3.resolved, gymV3.sessions, today])

  const projectsSummary = useMemo(() => {
    let active = 0
    let done = 0
    for (const p of projectsFile.data.projects) {
      if (p.status === 'active') active += 1
      else if (p.status === 'done') done += 1
    }
    return { active, done, total: projectsFile.data.projects.length }
  }, [projectsFile.data.projects])

  // Clean 0 € initialization, legacy 65 € zero-out, or migration of real Stats balances (idempotent)
  useEffect(() => {
    if (vaultMigratedRef.current) return
    if (financesFile.status !== 'ready' || gamification.status !== 'ready') return
    vaultMigratedRef.current = true

    const noPersonalTx = financesFile.data.transactions.length === 0
    const noStatsTx = gamification.state.gemTransactions.length === 0

    if (noPersonalTx && noStatsTx) {
      const targetAmount = gamification.state.profile.interrailGoal || 850
      const existingVaults = financesFile.data.vaults
      const interrailVault = existingVaults?.find((v) => v.id === 'vault-interrail')
      const hasLegacyPersonalSeed =
        financesFile.data.openingBalance === 65 && interrailVault?.savedAmount === 65
      const hasLegacyStatsSeed =
        gamification.state.profile.interrailVault === 65 &&
        gamification.state.profile.freeBalance === 0

      if (existingVaults === undefined || hasLegacyPersonalSeed) {
        skipNextPersonalToStatsSyncRef.current = true
        financesFile.update((prev) => ({
          ...prev,
          openingBalance: 0,
          vaults:
            prev.vaults !== undefined && prev.vaults.length > 0
              ? prev.vaults.map((v) =>
                  v.id === 'vault-interrail' ? { ...v, savedAmount: 0 } : v,
                )
              : [
                  {
                    id: 'vault-interrail',
                    name: 'Interrail',
                    accentColor: '#A78BFA',
                    targetAmount,
                    savedAmount: 0,
                    isPrimary: true,
                    createdAt: todayISO(),
                  },
                ],
          activeVaultId: prev.activeVaultId ?? 'vault-interrail',
        }))
      }

      if (hasLegacyStatsSeed) {
        void gamification.syncFinancialBalances({ freeBalance: 0, interrailVault: 0 })
      }
      return
    }

    if (financesFile.data.vaults === undefined) {
      const targetAmount = gamification.state.profile.interrailGoal || 850
      const savedAmount = Math.max(0, gamification.state.profile.interrailVault ?? 0)
      const txNet = financesFile.data.transactions.reduce(
        (acc, tx) => acc + (tx.type === 'income' ? tx.amount : -tx.amount),
        0,
      )
      const targetTotal = Math.max(
        savedAmount,
        (gamification.state.profile.freeBalance ?? 0) + savedAmount,
      )
      const openingBalance = Number((targetTotal - txNet).toFixed(2))
      skipNextPersonalToStatsSyncRef.current = true
      financesFile.update((prev) => {
        if (prev.vaults !== undefined) return prev
        return {
          ...prev,
          openingBalance,
          vaults: [
            {
              id: 'vault-interrail',
              name: 'Interrail',
              accentColor: '#A78BFA',
              targetAmount,
              savedAmount,
              isPrimary: true,
              createdAt: todayISO(),
            },
          ],
          activeVaultId: 'vault-interrail',
        }
      })
    }
  }, [
    financesFile.status,
    financesFile.data.vaults,
    financesFile.data.openingBalance,
    financesFile.data.transactions,
    financesFile.update,
    gamification.status,
    gamification.state.gemTransactions.length,
    gamification.state.profile.interrailGoal,
    gamification.state.profile.interrailVault,
    gamification.state.profile.freeBalance,
    gamification.syncFinancialBalances,
  ])

  // Personal → Stats bidirectional sync
  useEffect(() => {
    if (!vaultMigratedRef.current) return
    if (financesFile.status !== 'ready' || gamification.status !== 'ready') return
    if (skipNextPersonalToStatsSyncRef.current) {
      skipNextPersonalToStatsSyncRef.current = false
      return
    }

    const opening = financesFile.data.openingBalance ?? 0
    const txNet = financesFile.data.transactions.reduce(
      (acc, tx) => acc + (tx.type === 'income' ? tx.amount : -tx.amount),
      0,
    )
    const totalBalance = Number((opening + txNet).toFixed(2))
    const vaults = financesFile.data.vaults ?? []
    const totalReserved = vaults.reduce((acc, v) => acc + Math.max(0, v.savedAmount), 0)
    const toSpend = Number(Math.max(0, totalBalance - totalReserved).toFixed(2))
    const targetVault =
      vaults.find((v) => v.name.toLowerCase() === 'interrail') ??
      vaults.find((v) => v.isPrimary) ??
      vaults[0]
    const savedVault = Number(Math.max(0, targetVault?.savedAmount ?? 0).toFixed(2))
    const goalVault = targetVault?.targetAmount

    const profileFree = gamification.state.profile.freeBalance ?? 0
    const profileVault = gamification.state.profile.interrailVault ?? 0
    const profileGoal = gamification.state.profile.interrailGoal ?? 850

    const freeChanged = Math.abs(toSpend - profileFree) >= 0.01
    const vaultChanged = Math.abs(savedVault - profileVault) >= 0.01
    const goalChanged = goalVault !== undefined && Math.abs(goalVault - profileGoal) >= 0.01

    if (freeChanged || vaultChanged || goalChanged) {
      void gamification.syncFinancialBalances({
        freeBalance: toSpend,
        interrailVault: savedVault,
        ...(goalVault !== undefined ? { interrailGoal: goalVault } : {}),
      })
    }
  }, [
    financesFile.status,
    financesFile.data.openingBalance,
    financesFile.data.transactions,
    financesFile.data.vaults,
    gamification.status,
    gamification.state.profile.freeBalance,
    gamification.state.profile.interrailVault,
    gamification.state.profile.interrailGoal,
    gamification.syncFinancialBalances,
  ])

  const handleGemLoggedFromStats = useCallback(
    (tx: GemTransaction): void => {
      skipNextPersonalToStatsSyncRef.current = true
      const mappedTx: Transaction = {
        id: uid(),
        label: tx.note.trim() || tx.category,
        amount: Math.abs(tx.amount),
        type: tx.amount >= 0 ? 'income' : 'expense',
        date: tx.date || todayISO(),
      }
      financesFile.update((prev) => {
        let nextVaults = prev.vaults
        if (tx.toVault > 0 && prev.vaults && prev.vaults.length > 0) {
          const targetIdx = (() => {
            const byName = prev.vaults.findIndex(
              (v) => v.name.toLowerCase() === 'interrail',
            )
            if (byName >= 0) return byName
            const byPrimary = prev.vaults.findIndex((v) => v.isPrimary)
            return byPrimary >= 0 ? byPrimary : 0
          })()
          nextVaults = prev.vaults.map((v, idx) =>
            idx === targetIdx
              ? { ...v, savedAmount: Number((v.savedAmount + tx.toVault).toFixed(2)) }
              : v,
          )
        }
        return {
          ...prev,
          transactions: [...prev.transactions, mappedTx],
          ...(nextVaults !== undefined ? { vaults: nextVaults } : {}),
        }
      })
    },
    [financesFile.update],
  )

  const financesSummary = useMemo(() => {
    let income = 0
    let expense = 0
    for (const tx of financesFile.data.transactions) {
      if (tx.type === 'income') income += tx.amount
      else expense += tx.amount
    }
    const opening = financesFile.data.openingBalance ?? 0
    return {
      currency: financesFile.data.currency || 'EUR',
      income,
      expense,
      balance: opening + income - expense,
      recent: financesFile.data.transactions.slice(-8).reverse(),
    }
  }, [financesFile.data])

  const statsBadgesByDay = useMemo(
    () => buildStatsCalendarBadges(gamification.state),
    [gamification.state],
  )
  const examsById = useMemo(
    () => new Map(gamification.state.exams.map((ex) => [ex.id, ex])),
    [gamification.state.exams],
  )
  const subjectsBySlug = useMemo(
    () => new Map(gamification.state.subjects.map((sub) => [sub.slug, sub])),
    [gamification.state.subjects],
  )

  const handleOpenStudyNotes = (): void => {
    setActiveReaderLessonId(null)
    setStudyInitialView('notes')
    setStudyInSubview(true)
    setSection('study')
  }

  const handleCreateFastStudyNote = (title: string, body: string): void => {
    const stamp = new Date().toISOString()
    const newNote: StudyNote = {
      id: `sn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      title: title.trim() || 'Quick Note',
      status: 'pending',
      outputType: 'content',
      ideaType: null,
      subject: null,
      folder: null,
      resourceUrl: null,
      markdown: body.trim(),
      sketchStrokes: [],
      createdAt: stamp,
      updatedAt: stamp,
    }
    studyNotesFile.update((prev) => ({
      ...prev,
      notes: [newNote, ...prev.notes],
    }))
    showSyncToast('Saved to Study → Notes (Pending)', 'Open Notes →', handleOpenStudyNotes)
  }

  // Mutations backed by useDiskFile
  const handleAddTask = (draft: TaskDraft): void => {
    const type = draft.type ?? 'personal'
    tasksFile.update((prev) => ({
      tasks: [
        ...prev.tasks,
        {
          id: uid(),
          title: draft.title,
          done: false,
          date: draft.date || today,
          createdAt: new Date().toISOString(),
          type,
          ...(draft.time ? { time: draft.time } : {}),
          ...(draft.endTime ? { endTime: draft.endTime } : {}),
          priority: draft.priority ?? 'mid',
          ...(draft.subject && type === 'class' ? { subject: draft.subject } : {}),
          ...(draft.deadline ? { deadline: draft.deadline } : {}),
          ...(draft.subtasks && draft.subtasks.length > 0 ? { subtasks: draft.subtasks } : {}),
        },
      ],
    }))
  }

  const handleToggleTask = (id: string): void => {
    const target = tasksFile.data.tasks.find((t) => t.id === id)
    tasksFile.update((prev) => ({
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)),
    }))

    if (
      gamification.status !== 'ready' ||
      !target ||
      target.done ||
      target.gamificationSynced
    ) {
      return
    }

    const taskType = target.type ?? 'personal'
    const normalizedSubject = (target.subject ?? '').trim().toUpperCase()

    if (taskType === 'class' && normalizedSubject !== 'IOAI') {
      const minutes = computeTaskDurationMinutes(target)
      const examMatch = findTargetExamForStudyTask(
        target,
        gamification.state.exams,
        gamification.state.subjects,
      )
      if (examMatch) {
        void gamification
          .logExamStudySession({
            examId: examMatch.id,
            minutes,
            note: target.title,
            date: target.date,
          })
          .then((res) => {
            if (!res) return
            tasksFile.update((prev) => ({
              tasks: prev.tasks.map((t) =>
                t.id === id
                  ? {
                      ...t,
                      gamificationSynced: true,
                      linkedExamId: examMatch.id,
                      linkedCredits: res.frozenDelta,
                    }
                  : t,
              ),
            }))
            showSyncToast(
              `+${res.frozenDelta} frozen cr → ${examMatch.title}`,
              'Academic →',
              () => openStatsSubView('academic'),
            )
          })
          .catch(() => undefined)
      } else {
        showSyncToast(
          `No open exam for ${target.subject ?? target.title}`,
          'Schedule →',
          () => openStatsSubView('academic'),
        )
      }
      return
    }

    if (taskType === 'class' && normalizedSubject === 'IOAI') {
      const minutes = computeTaskDurationMinutes(target)
      void gamification
        .logLinkedStudyCredits({
          title: target.title,
          minutes,
          date: target.date,
          taskId: target.id,
        })
        .then((res) => {
          tasksFile.update((prev) => ({
            tasks: prev.tasks.map((t) =>
              t.id === id
                ? {
                    ...t,
                    gamificationSynced: true,
                    linkedCredits: res.awarded,
                  }
                : t,
            ),
          }))
          if (res.awarded > 0) {
            showSyncToast(`+${res.awarded} cr · IOAI Study`, 'Stats →', () =>
              openStatsSubView('hub'),
            )
          }
        })
        .catch(() => undefined)
      return
    }

    if (taskType === 'referee') {
      tasksFile.update((prev) => ({
        tasks: prev.tasks.map((t) =>
          t.id === id ? { ...t, gamificationSynced: true } : t,
        ),
      }))
      showSyncToast('Referee match done · Log € in Interrail', 'Log € →', () =>
        openStatsSubView('hub'),
      )
      return
    }

    if (taskType === 'dayoff') {
      void gamification
        .logDayActivity({
          date: target.date,
          dayType: 'rest',
          earnCredits: 0,
        })
        .then(() => {
          tasksFile.update((prev) => ({
            tasks: prev.tasks.map((t) =>
              t.id === id
                ? { ...t, gamificationSynced: true, linkedCredits: 0 }
                : t,
            ),
          }))
          showSyncToast('Honest Rest logged · 0 cr', 'Stats →', () =>
            openStatsSubView('hub'),
          )
        })
        .catch(() => undefined)
    }
  }

  const handleDeleteTask = (id: string): void => {
    tasksFile.update((prev) => ({
      tasks: prev.tasks.filter((t) => t.id !== id),
    }))
  }

  const handleUpdateTask = (id: string, patch: Partial<Omit<Task, 'id'>>): void => {
    tasksFile.update((prev) => ({
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }))
  }

  const handleToggleHabitForWeek = (
    habitId: string,
    targetWeekKey: string,
    dayIdx: number,
  ): void => {
    habitsFile.update((prev) => {
      const weekMap = prev.log[targetWeekKey] ?? {}
      const currentRow = Array.from({ length: 7 }, (_, i) => Boolean(weekMap[habitId]?.[i]))
      const nextRow = currentRow.map((val, idx) => (idx === dayIdx ? !val : val))
      return {
        ...prev,
        log: {
          ...prev.log,
          [targetWeekKey]: {
            ...weekMap,
            [habitId]: nextRow,
          },
        },
      }
    })
  }

  const handleToggleHabit = (habitId: string, dayIdx: number): void => {
    handleToggleHabitForWeek(habitId, weekKey, dayIdx)
  }

  const handleAddHabit = (name: string, days: number[]): void => {
    habitsFile.update((prev) => ({
      ...prev,
      habits: [...prev.habits, { id: uid(), name, days }],
    }))
  }

  const handleDeleteHabit = (habitId: string): void => {
    habitsFile.update((prev) => ({
      ...prev,
      habits: prev.habits.filter((h) => h.id !== habitId),
    }))
  }

  const handleUpdateHabitDays = (habitId: string, days: number[]): void => {
    if (days.length === 0) return
    habitsFile.update((prev) => ({
      ...prev,
      habits: prev.habits.map((h) => (h.id === habitId ? { ...h, days } : h)),
    }))
  }

  const handleRenameHabit = (habitId: string, name: string): void => {
    const trimmed = name.trim()
    if (!trimmed) return
    habitsFile.update((prev) => ({
      ...prev,
      habits: prev.habits.map((h) => (h.id === habitId ? { ...h, name: trimmed } : h)),
    }))
  }

  const handleAddEvent = (
    title: string,
    date: string,
    kind: EventKind,
    time?: string,
    endDate?: string,
  ): void => {
    const eventId = uid()
    const inferredSubjectSlug =
      kind === 'exam'
        ? (matchSubjectSlugFromText(title, gamification.state.subjects) ??
          gamification.state.subjects[0]?.slug ??
          'mathematics-ii')
        : undefined

    const slot =
      kind === 'exam' && !time
        ? findScheduleSlotForExam(date, title, scheduleFile.data, gamification.state.subjects)
        : null
    const resolvedTime = time || slot?.start
    const resolvedEndTime = !time && slot ? slot.end : undefined

    calendarFile.update((prev) => ({
      ...prev,
      events: [
        ...prev.events,
        {
          id: eventId,
          title,
          date,
          kind,
          ...(resolvedTime ? { time: resolvedTime } : {}),
          ...(resolvedEndTime ? { endTime: resolvedEndTime } : {}),
          ...(endDate && endDate > date ? { endDate } : {}),
          ...(inferredSubjectSlug ? { subjectSlug: inferredSubjectSlug } : {}),
        },
      ],
    }))

    if (kind === 'exam' && gamification.status === 'ready') {
      const subjectSlug = inferredSubjectSlug ?? 'mathematics-ii'
      void gamification
        .createExam({ subjectSlug, title, examDate: date })
        .then((created) => {
          calendarFile.update((prev) => ({
            ...prev,
            events: prev.events.map((ev) =>
              ev.id === eventId
                ? { ...ev, linkedExamId: created.id, subjectSlug: created.subjectSlug }
                : ev,
            ),
          }))
          showSyncToast(
            slot ? `Exam linked · ${slot.start}–${slot.end}` : `Linked to Stats · ${created.title}`,
            'Academic →',
            () => openStatsSubView('academic'),
          )
        })
        .catch(() => undefined)
    }
  }

  const handleUpdateEvent = (
    id: string,
    patch: Partial<Omit<CalendarEvent, 'id'>>,
  ): void => {
    const existing = calendarFile.data.events.find((e) => e.id === id)
    let nextPatch: Partial<Omit<CalendarEvent, 'id'>> = patch
    let resolvedSlot: ReturnType<typeof findScheduleSlotForExam> = null

    if (existing && patch.time === undefined) {
      const nextKind = patch.kind ?? existing.kind
      const nextTitle = patch.title ?? existing.title
      const nextDate = patch.date ?? existing.date
      const convertedToExam = existing.kind !== 'exam' && nextKind === 'exam'
      const examModified =
        nextKind === 'exam' &&
        ((patch.title !== undefined && patch.title !== existing.title) ||
          (patch.date !== undefined && patch.date !== existing.date))
      const canAutoSlot =
        (convertedToExam && !existing.time) ||
        (examModified && (!existing.time || Boolean(existing.endTime)))

      if (canAutoSlot) {
        resolvedSlot = findScheduleSlotForExam(
          nextDate,
          nextTitle,
          scheduleFile.data,
          gamification.state.subjects,
        )
        if (resolvedSlot) {
          nextPatch = {
            ...patch,
            time: resolvedSlot.start,
            endTime: resolvedSlot.end,
          }
        }
      }
    }

    calendarFile.update((prev) => ({
      ...prev,
      events: prev.events.map((item) => (item.id === id ? { ...item, ...nextPatch } : item)),
    }))

    if (!existing || gamification.status !== 'ready') return

    if (existing.linkedExamId && patch.kind !== 'event') {
      const titleChanged = patch.title !== undefined && patch.title !== existing.title
      const dateChanged = patch.date !== undefined && patch.date !== existing.date
      if (titleChanged || dateChanged) {
        void gamification
          .updateExam(existing.linkedExamId, {
            title: patch.title ?? existing.title,
            examDate: patch.date ?? existing.date,
          })
          .catch(() => undefined)
      }
      return
    }

    if (existing.kind !== 'exam' && patch.kind === 'exam' && !existing.linkedExamId) {
      const nextTitle = patch.title ?? existing.title
      const nextDate = patch.date ?? existing.date
      const subjectSlug =
        matchSubjectSlugFromText(nextTitle, gamification.state.subjects) ??
        gamification.state.subjects[0]?.slug ??
        'mathematics-ii'
      void gamification
        .createExam({ subjectSlug, title: nextTitle, examDate: nextDate })
        .then((created) => {
          calendarFile.update((prev) => ({
            ...prev,
            events: prev.events.map((item) =>
              item.id === id
                ? { ...item, linkedExamId: created.id, subjectSlug: created.subjectSlug }
                : item,
            ),
          }))
          showSyncToast(
            resolvedSlot
              ? `Exam linked · ${resolvedSlot.start}–${resolvedSlot.end}`
              : `Linked to Stats · ${created.title}`,
            'Academic →',
            () => openStatsSubView('academic'),
          )
        })
        .catch(() => undefined)
    }
  }

  const handleDeleteEvent = (id: string): void => {
    const ev = calendarFile.data.events.find((e) => e.id === id)
    calendarFile.update((prev) => ({
      ...prev,
      events: prev.events.filter((item) => item.id !== id),
    }))
    if (ev?.linkedExamId && gamification.status === 'ready') {
      void gamification.deleteExam(ev.linkedExamId).catch(() => {})
    }
  }

  const handleAddVacation = useCallback(
    (draft: Omit<VacationPeriod, 'id'>): void => {
      calendarFile.update((prev) => ({
        ...prev,
        vacations: [...(prev.vacations ?? []), { ...draft, id: uid() }],
      }))
      showSyncToast(`Vacation added · ${draft.name}`)
    },
    [calendarFile.update, showSyncToast],
  )

  const handleDeleteVacation = useCallback(
    (id: string): void => {
      calendarFile.update((prev) => ({
        ...prev,
        vacations: (prev.vacations ?? []).filter((v) => v.id !== id),
      }))
      showSyncToast('Vacation removed')
    },
    [calendarFile.update, showSyncToast],
  )

  const handleExamCreatedFromStats = useCallback(
    (exam: ExamRecord): void => {
      const slot = findScheduleSlotForExam(
        exam.examDate,
        exam.subjectSlug,
        scheduleFile.data,
        gamification.state.subjects,
      )
      calendarFile.update((prev) => {
        const targetTitle = exam.title.trim().toLowerCase()
        const existingIndex = prev.events.findIndex(
          (ev) =>
            ev.linkedExamId === exam.id ||
            (ev.kind === 'exam' &&
              ev.date === exam.examDate &&
              ev.title.trim().toLowerCase() === targetTitle),
        )
        if (existingIndex >= 0) {
          const existing = prev.events[existingIndex]!
          const needsTime = !existing.time && Boolean(slot)
          if (existing.linkedExamId === exam.id && !needsTime) return prev
          return {
            ...prev,
            events: prev.events.map((ev, idx) =>
              idx === existingIndex
                ? {
                    ...ev,
                    linkedExamId: exam.id,
                    subjectSlug: exam.subjectSlug,
                    ...(needsTime && slot ? { time: slot.start, endTime: slot.end } : {}),
                  }
                : ev,
            ),
          }
        }
        return {
          ...prev,
          events: [
            ...prev.events,
            {
              id: uid(),
              title: exam.title,
              date: exam.examDate,
              kind: 'exam',
              linkedExamId: exam.id,
              subjectSlug: exam.subjectSlug,
              ...(slot ? { time: slot.start, endTime: slot.end } : {}),
            },
          ],
        }
      })
    },
    [calendarFile.update, scheduleFile.data, gamification.state.subjects],
  )

  const handleExamUpdatedFromStats = useCallback(
    (updatedExam: ExamRecord): void => {
      const slot = findScheduleSlotForExam(
        updatedExam.examDate,
        updatedExam.subjectSlug,
        scheduleFile.data,
        gamification.state.subjects,
      )
      calendarFile.update((prev) => {
        let touched = false
        const nextEvents = prev.events.map((ev) => {
          if (ev.linkedExamId !== updatedExam.id) return ev
          const dateOrSubjChanged =
            ev.date !== updatedExam.examDate || ev.subjectSlug !== updatedExam.subjectSlug
          const nextTitle = updatedExam.title
          const nextDate = updatedExam.examDate
          const nextSubjectSlug = updatedExam.subjectSlug

          let nextTime = ev.time
          let nextEndTime = ev.endTime
          if (slot && (dateOrSubjChanged || !ev.time)) {
            nextTime = slot.start
            nextEndTime = slot.end
          } else if (dateOrSubjChanged && !slot && ev.endTime) {
            nextTime = undefined
            nextEndTime = undefined
          }

          if (
            ev.title === nextTitle &&
            ev.date === nextDate &&
            ev.subjectSlug === nextSubjectSlug &&
            ev.time === nextTime &&
            ev.endTime === nextEndTime
          ) {
            return ev
          }

          touched = true
          const updatedEv: CalendarEvent = {
            ...ev,
            title: nextTitle,
            date: nextDate,
            subjectSlug: nextSubjectSlug,
          }
          if (nextTime) {
            updatedEv.time = nextTime
          } else {
            delete updatedEv.time
          }
          if (nextEndTime) {
            updatedEv.endTime = nextEndTime
          } else {
            delete updatedEv.endTime
          }
          return updatedEv
        })

        return touched ? { ...prev, events: nextEvents } : prev
      })
    },
    [calendarFile.update, scheduleFile.data, gamification.state.subjects],
  )

  const handleExamDeletedFromStats = useCallback(
    (examId: string): void => {
      calendarFile.update((prev) => ({
        ...prev,
        events: prev.events.filter((ev) => ev.linkedExamId !== examId),
      }))
    },
    [calendarFile.update],
  )

  const handleOpenGradeModalFromPlanning = useCallback(
    async (ev: CalendarEvent): Promise<void> => {
      if (gamification.status !== 'ready') {
        showSyncToast('Stats still loading…')
        return
      }

      if (ev.linkedExamId) {
        const linked = examsById.get(ev.linkedExamId)
        if (linked) {
          setPlanningGradeTarget({
            exam: linked,
            mode: linked.settledAt ? 'edit' : 'grade',
          })
          return
        }
      }

      const evTitleNorm = ev.title.trim().toLowerCase()
      const matched = gamification.state.exams.find(
        (ex) =>
          ex.examDate === ev.date &&
          ex.title.trim().toLowerCase() === evTitleNorm,
      )
      if (matched) {
        calendarFile.update((prev) => ({
          ...prev,
          events: prev.events.map((item) =>
            item.id === ev.id
              ? { ...item, linkedExamId: matched.id, subjectSlug: matched.subjectSlug }
              : item,
          ),
        }))
        setPlanningGradeTarget({
          exam: matched,
          mode: matched.settledAt ? 'edit' : 'grade',
        })
        return
      }

      if (openingGradeEventRef.current === ev.id) return
      openingGradeEventRef.current = ev.id
      try {
        const subjectSlug =
          ev.subjectSlug ??
          matchSubjectSlugFromText(ev.title, gamification.state.subjects) ??
          gamification.state.subjects[0]?.slug ??
          'mathematics-ii'
        const created = await gamification.createExam({
          subjectSlug,
          title: ev.title,
          examDate: ev.date,
        })
        calendarFile.update((prev) => ({
          ...prev,
          events: prev.events.map((item) =>
            item.id === ev.id
              ? { ...item, linkedExamId: created.id, subjectSlug: created.subjectSlug }
              : item,
          ),
        }))
        setPlanningGradeTarget({ exam: created, mode: 'grade' })
      } catch {
        showSyncToast('Unable to link exam for grading')
      } finally {
        openingGradeEventRef.current = null
      }
    },
    [
      gamification.status,
      gamification.state.exams,
      gamification.state.subjects,
      gamification.createExam,
      examsById,
      calendarFile.update,
      showSyncToast,
    ],
  )

  const handleUpdateScheduleTitle = (title: string): void => {
    const trimmed = title.trim()
    if (!trimmed) return
    scheduleFile.update((prev) => ({
      ...prev,
      title: trimmed,
    }))
  }

  const handleUpdateSlotTime = (
    slotIdx: number,
    field: 'start' | 'end',
    rawTime: string,
  ): void => {
    const normalized = normalizeScheduleTime(rawTime)
    if (!normalized) return
    scheduleFile.update((prev) => ({
      ...prev,
      slots: prev.slots.map((slot, idx) =>
        idx === slotIdx ? { ...slot, [field]: normalized } : slot,
      ),
    }))
  }

  const handleToggleSlotBreak = (slotIdx: number): void => {
    scheduleFile.update((prev) => ({
      ...prev,
      slots: prev.slots.map((slot, idx) => {
        if (idx !== slotIdx) return slot
        if (slot.label) {
          const { label: _removed, ...rest } = slot
          return rest
        }
        return { ...slot, label: 'Break' }
      }),
    }))
  }

  const handleDeleteSlot = (slotIdx: number): void => {
    scheduleFile.update((prev) => ({
      ...prev,
      slots: prev.slots.filter((_, idx) => idx !== slotIdx),
      grid: prev.grid.filter((_, idx) => idx !== slotIdx),
    }))
  }

  const handleAddSlot = (): void => {
    scheduleFile.update((prev) => {
      const last = prev.slots[prev.slots.length - 1]
      const startMin = last ? minutesOf(last.end) : 8 * 60 + 30
      const start = formatMinutesHHMM(startMin)
      const end = formatMinutesHHMM(startMin + 55)
      const emptyRow = Array.from({ length: prev.days.length }, () => null)
      return {
        ...prev,
        slots: [...prev.slots, { start, end }],
        grid: [...prev.grid, emptyRow],
      }
    })
  }

  const handleUpdateScheduleCell = (
    slotIdx: number,
    dayIdx: number,
    rawValue: string,
  ): void => {
    const trimmed = rawValue.trim()
    scheduleFile.update((prev) => {
      const dayCount = prev.days.length
      const nextGrid = prev.slots.map((_, sIdx) => {
        const existingRow = prev.grid[sIdx] ?? []
        return Array.from({ length: dayCount }, (__, dIdx) => existingRow[dIdx] ?? null)
      })
      if (nextGrid[slotIdx]) {
        nextGrid[slotIdx][dayIdx] = trimmed || null
      }
      const nextSubjects = { ...prev.subjects }
      if (trimmed && !Object.prototype.hasOwnProperty.call(nextSubjects, trimmed)) {
        nextSubjects[trimmed] = { color: 'sage' }
      }
      return {
        ...prev,
        subjects: nextSubjects,
        grid: nextGrid,
      }
    })
  }

  const handleAddFinance = (
    label: string,
    amount: number,
    type: TransactionType,
    date = today,
  ): void => {
    financesFile.update((prev) => ({
      ...prev,
      transactions: [
        ...prev.transactions,
        { id: uid(), label, amount, type, date: date || today },
      ],
    }))
  }

  const handleChangeCurrency = (currency: string): void => {
    const normalized = currency.trim().toUpperCase()
    if (!normalized) return
    financesFile.update((prev) => ({
      ...prev,
      currency: normalized,
    }))
  }

  const handleUpdateFinance = (
    id: string,
    patch: Partial<Omit<Transaction, 'id'>>,
  ): void => {
    financesFile.update((prev) => ({
      ...prev,
      transactions: prev.transactions.map((tx) => (tx.id === id ? { ...tx, ...patch } : tx)),
    }))
  }

  const handleAddSession = (draft: Omit<WorkoutSession, 'id'>): void => {
    workoutsFile.update((prev) => ({
      ...prev,
      sessions: [...prev.sessions, { ...draft, id: uid() }],
    }))
  }

  const handleCompleteGymV3Session = useCallback(
    async (sesion: SesionRutina, dateIso: string): Promise<void> => {
      await gymV3.completeSession(sesion, dateIso)
      void gamification.logSimpleGymSession({
        date: dateIso,
        splitName: `${sesion.etiqueta_dia} · ${sesion.titulo}`,
        splitId: sesion.id,
      })
      showSyncToast(`Workout logged · ${sesion.etiqueta_dia}`)
    },
    [gymV3, gamification, showSyncToast],
  )

  const handleCompleteWorkoutRoutine = useCallback(
    (split: WorkoutSplit, splitIdx: number): void => {
      const dateIso = todayISO()
      workoutsFile.update((prev) => {
        const nextChecked = { ...(prev.checkedExercisesByDate ?? {}) }
        delete nextChecked[dateIso]
        return {
          ...prev,
          sessions: [
            ...prev.sessions,
            {
              id: uid(),
              date: dateIso,
              title: split.name,
              splitId: split.id,
              exercises: [],
              note: '',
            },
          ],
          nextSplitIndex: (splitIdx + 1) % Math.max(1, prev.splits.length),
          checkedExercisesByDate: nextChecked,
        }
      })
      void gamification.logSimpleGymSession({
        date: dateIso,
        splitName: split.name,
        splitId: split.id,
      })
      showSyncToast(`Workout logged · ${split.name}`)
    },
    [gamification, showSyncToast, workoutsFile],
  )

  const handleSwitchWorkoutSplit = useCallback(
    (nextIdx: number): void => {
      workoutsFile.update((prev) => ({ ...prev, nextSplitIndex: nextIdx }))
    },
    [workoutsFile],
  )

  const handleDeleteFinance = (id: string): void => {
    financesFile.update((prev) => ({
      ...prev,
      transactions: prev.transactions.filter((tx) => tx.id !== id),
    }))
  }

  const handleAddWishlist = (draft: Omit<WishlistItem, 'id' | 'bought'>): void => {
    wishlistFile.update((prev) => ({
      items: [
        ...prev.items,
        {
          ...draft,
          id: uid(),
          bought: false,
        },
      ],
    }))
  }

  const handleUpdateWishlist = (
    id: string,
    patch: Partial<Omit<WishlistItem, 'id'>>,
  ): void => {
    wishlistFile.update((prev) => ({
      items: prev.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }))
  }

  const handleToggleWishlist = (id: string): void => {
    wishlistFile.update((prev) => ({
      items: prev.items.map((item) =>
        item.id === id ? { ...item, bought: !item.bought } : item,
      ),
    }))
  }

  const handleDeleteWishlist = (id: string): void => {
    wishlistFile.update((prev) => ({
      items: prev.items.filter((item) => item.id !== id),
    }))
  }

  const handleLessonChange = (lessonId: string | null): void => {
    setActiveReaderLessonId(lessonId)
    const targetHash = lessonId ? `#/learning/${encodeURIComponent(lessonId)}` : '#/learning'
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash
    }
  }

  const clockStr = formatClock(now)
  const dateShortStr = shortDate.format(now)

  /* ── Module Views (Study, Planning, Personal, Practice) ─────────────────────────────────── */

  const renderModuleContent = () => {
    if (section === 'stats') {
      return (
        <SystemHub
          gamification={gamification}
          activeTab={statsTab}
          onTabChange={handleStatsTabChange}
          initialQuickView={statsQuickView}
          onClearQuickView={handleClearStatsQuickView}
          onOpenPractice={(tab = 'typing') => {
            openSection('practice', tab)
          }}
          onOpenPlanning={() => openSection('planning')}
          calendarEvents={calendarFile.data.events}
          learningProgress={learningProgress.data}
          totalCurriculumLessons={curriculum?.totalLessons ?? 0}
          typingProgress={liveTypingProgress}
          planningTasks={tasksFile.data.tasks}
          onExamCreated={handleExamCreatedFromStats}
          onExamUpdated={handleExamUpdatedFromStats}
          onExamDeleted={handleExamDeletedFromStats}
          onGemLogged={handleGemLoggedFromStats}
          vacations={calendarFile.data.vacations ?? []}
          gymV3={gymV3}
          onCompleteGymV3Session={handleCompleteGymV3Session}
          workoutsFile={workoutsFile.data}
          onCompleteWorkoutRoutine={handleCompleteWorkoutRoutine}
          onSwitchWorkoutSplit={handleSwitchWorkoutSplit}
          onOpenWorkouts={() => handleOpenPersonalSubView('workouts')}
          onOpenToday={() => openSection('home')}
          openShopNonce={openStatsShopNonce}
        />
      )
    }

    if (section === 'study') {
      return (
        <StudyHubViews
          curriculum={curriculum}
          readyLessonIds={readyLessonIds}
          completedIds={completedIds}
          activeLessonId={nextLesson?.id ?? null}
          nextLesson={nextLesson}
          schedule={scheduleFile.data}
          calendarEvents={calendarFile.data.events}
          progress={learningProgress.data}
          onUpdateProgress={learningProgress.update}
          initialView={initialLessonId ? 'ioai' : studyInitialView}
          initialLessonId={activeReaderLessonId}
          onLessonChange={handleLessonChange}
          onStudyDepthChange={setStudyInSubview}
          tasks={tasksFile.data.tasks}
          gamification={gamification}
          onStatsRouted={(msg, tab) =>
            showSyncToast(msg, 'Stats →', () => openStatsSubView(tab))
          }
          onOpenWhiteboard={() => {
            openSection('practice', 'whiteboard')
          }}
          studyNotesFile={studyNotesFile.data}
          onUpdateStudyNotes={studyNotesFile.update}
          customOlympiadsFile={customOlympiadsFile.data}
          onUpdateCustomOlympiads={customOlympiadsFile.update}
          classSubjectsList={scheduleSubjectOptions}
          electronicsCourseFile={electronicsCourseFile.data}
          onUpdateElectronicsCourse={electronicsCourseFile.update}
          resetNonce={studyResetNonce}
        />
      )
    }

    if (section === 'planning') {
      return (
        <PlanningView
          tasks={tasksFile.data.tasks}
          events={calendarFile.data.events}
          today={today}
          selectedDay={selectedDay}
          onSelectDay={setSelectedDay}
          subjects={taskSubjectOptions}
          scheduleSubjectOptions={scheduleSubjectOptions}
          statsBadgesByDay={statsBadgesByDay}
          examsById={examsById}
          subjectsBySlug={subjectsBySlug}
          schedule={scheduleFile.data}
          todayWeekday={todayWeekday}
          activeScheduleSlotIdx={activeScheduleSlotIdx}
          activeClassLabel={activeClassLabel}
          onAddTask={handleAddTask}
          onToggleTask={handleToggleTask}
          onDeleteTask={handleDeleteTask}
          onUpdateTask={handleUpdateTask}
          onAddEvent={handleAddEvent}
          onUpdateEvent={handleUpdateEvent}
          onDeleteEvent={handleDeleteEvent}
          onGradeExam={(ev) => void handleOpenGradeModalFromPlanning(ev)}
          onUpdateScheduleTitle={handleUpdateScheduleTitle}
          onUpdateSlotTime={handleUpdateSlotTime}
          onToggleSlotBreak={handleToggleSlotBreak}
          onDeleteSlot={handleDeleteSlot}
          onAddSlot={handleAddSlot}
          onUpdateScheduleCell={handleUpdateScheduleCell}
          vacations={calendarFile.data.vacations ?? []}
          onAddVacation={handleAddVacation}
          onDeleteVacation={handleDeleteVacation}
          resetNonce={planningResetNonce}
        />
      )
    }

    if (section === 'personal') {
      if (personalView === 'root') {
        const balancePrefix = financesSummary.balance < 0 ? '−' : ''
        const formattedTotalBalance = `${balancePrefix}${Math.abs(financesSummary.balance).toFixed(2)} ${financesSummary.currency}`

        return (
          <section className="personal-hub">
            <header className="personal-hub__head">
              <h1 className="personal-hub__title">Personal</h1>
              <p className="personal-hub__sub">
                Four quiet spaces for habits, finances, training, and builds
              </p>
            </header>

            <div className="personal-hub-grid dos-stagger-grid">
              <button
                type="button"
                className="personal-bento-card"
                onClick={() => setPersonalView('habits')}
              >
                <div className="personal-bento-card__preview">
                  <img src={personalHabitsImg} alt="" />
                  <div className="personal-bento-card__scrim" aria-hidden="true" />
                  <div className="personal-bento-card__fade" aria-hidden="true" />
                  <div className="personal-bento-card__overlay-top">
                    <span className="personal-bento-card__icon-badge" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                        <polyline points="22 4 12 14.01 9 11.01" />
                      </svg>
                    </span>
                    <span className="personal-bento-card__status-pill">{weeklyHabitsPct}% week</span>
                  </div>
                </div>
                <div className="personal-bento-card__body">
                  <div className="personal-bento-card__mobile-title-row">
                    <span className="personal-bento-card__mobile-dot" aria-hidden="true" />
                    <h2 className="personal-bento-card__title">Habits</h2>
                  </div>
                  <p className="personal-bento-card__desc">
                    Scheduled weekday cadence and monthly streak grid
                  </p>
                  <div className="personal-bento-card__footer">
                    <span className="personal-bento-card__mobile-stat">{weeklyHabitsPct}% week</span>
                    <span aria-hidden="true">→</span>
                  </div>
                </div>
                <span className="personal-bento-card__mobile-chevron" aria-hidden="true">›</span>
              </button>

              <button
                type="button"
                className="personal-bento-card"
                onClick={() => setPersonalView('finances')}
              >
                <div className="personal-bento-card__preview">
                  <img src={personalFinancesImg} alt="" />
                  <div className="personal-bento-card__scrim" aria-hidden="true" />
                  <div className="personal-bento-card__fade" aria-hidden="true" />
                  <div className="personal-bento-card__overlay-top">
                    <span className="personal-bento-card__icon-badge" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                        <line x1="12" y1="2" x2="12" y2="22" />
                        <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                      </svg>
                    </span>
                    <span className="personal-bento-card__status-pill">{formattedTotalBalance}</span>
                  </div>
                </div>
                <div className="personal-bento-card__body">
                  <div className="personal-bento-card__mobile-title-row">
                    <span className="personal-bento-card__mobile-dot" aria-hidden="true" />
                    <h2 className="personal-bento-card__title">Finances</h2>
                  </div>
                  <p className="personal-bento-card__desc">
                    Balance trend, savings vaults, and wishlist
                  </p>
                  <div className="personal-bento-card__footer">
                    <span className="personal-bento-card__mobile-stat">{formattedTotalBalance}</span>
                    <span aria-hidden="true">→</span>
                  </div>
                </div>
                <span className="personal-bento-card__mobile-chevron" aria-hidden="true">›</span>
              </button>

              <button
                type="button"
                className="personal-bento-card"
                onClick={() => setPersonalView('workouts')}
              >
                <div className="personal-bento-card__preview">
                  <img src={personalWorkoutsImg} alt="" />
                  <div className="personal-bento-card__scrim" aria-hidden="true" />
                  <div className="personal-bento-card__fade" aria-hidden="true" />
                  <div className="personal-bento-card__overlay-top">
                    <span className="personal-bento-card__icon-badge" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M6.5 6.5h11" />
                        <path d="M6.5 17.5h11" />
                        <rect x="3" y="8" width="3.5" height="8" rx="1" />
                        <rect x="17.5" y="8" width="3.5" height="8" rx="1" />
                        <line x1="6.5" y1="12" x2="17.5" y2="12" />
                      </svg>
                    </span>
                    <span className="personal-bento-card__status-pill">{workoutsThisMonthCount} this month</span>
                  </div>
                </div>
                <div className="personal-bento-card__body">
                  <div className="personal-bento-card__mobile-title-row">
                    <span className="personal-bento-card__mobile-dot" aria-hidden="true" />
                    <h2 className="personal-bento-card__title">Workouts</h2>
                  </div>
                  <p className="personal-bento-card__desc">
                    Training splits, session log, and monthly volume
                  </p>
                  <div className="personal-bento-card__footer">
                    <span className="personal-bento-card__mobile-stat">{workoutsThisMonthCount} this month</span>
                    <span aria-hidden="true">→</span>
                  </div>
                </div>
                <span className="personal-bento-card__mobile-chevron" aria-hidden="true">›</span>
              </button>

              <button
                type="button"
                className="personal-bento-card"
                onClick={() => setPersonalView('projects')}
              >
                <div className="personal-bento-card__preview">
                  <img src={personalProjectsImg} alt="" />
                  <div className="personal-bento-card__scrim" aria-hidden="true" />
                  <div className="personal-bento-card__fade" aria-hidden="true" />
                  <div className="personal-bento-card__overlay-top">
                    <span className="personal-bento-card__icon-badge" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                        <polygon points="12 2 2 7 12 12 22 7 12 2" />
                        <polyline points="2 17 12 22 22 17" />
                        <polyline points="2 12 12 17 22 12" />
                      </svg>
                    </span>
                    <span className="personal-bento-card__status-pill">{projectsSummary.active} active</span>
                  </div>
                </div>
                <div className="personal-bento-card__body">
                  <div className="personal-bento-card__mobile-title-row">
                    <span className="personal-bento-card__mobile-dot" aria-hidden="true" />
                    <h2 className="personal-bento-card__title">Projects</h2>
                  </div>
                  <p className="personal-bento-card__desc">
                    Personal builds, milestones, and active ideas
                  </p>
                  <div className="personal-bento-card__footer">
                    <span className="personal-bento-card__mobile-stat">{projectsSummary.active} active</span>
                    <span aria-hidden="true">→</span>
                  </div>
                </div>
                <span className="personal-bento-card__mobile-chevron" aria-hidden="true">›</span>
              </button>
            </div>
          </section>
        )
      }

      return (
        <section className="dlab-module-page personal-subview">
          <div>
            <button
              type="button"
              className="dlab-back-btn"
              onClick={() => setPersonalView('root')}
            >
              ← Back to Personal
            </button>
            <header className="dlab-page-head">
              <div>
                <h1 className="dlab-page-title">
                  {personalView === 'habits' && 'Habits'}
                  {personalView === 'finances' && 'Finances'}
                  {personalView === 'workouts' && 'Workouts'}
                  {personalView === 'projects' && 'Projects'}
                </h1>
                <p className="dlab-page-sub">
                  {personalView === 'habits' &&
                    `Week ${weekKey} · ${weeklyHabitsPct}% scheduled completion`}
                  {personalView === 'finances' &&
                    `${financesSummary.currency} ledger · ${financesFile.data.transactions.length} entries`}
                  {personalView === 'workouts' && 'Rotation, exercise checklist & session log'}
                  {personalView === 'projects' &&
                    `${projectsSummary.active} active · ${projectsSummary.total} tracked`}
                </p>
              </div>
            </header>
          </div>

          {personalView === 'habits' && (
            <HabitsBentoView
              habitsFile={habitsFile.data}
              now={now}
              weekKey={weekKey}
              weeklyHabitsPct={weeklyHabitsPct}
              onToggleHabit={handleToggleHabit}
              onToggleHabitForWeek={handleToggleHabitForWeek}
              onAddHabit={handleAddHabit}
              onDeleteHabit={handleDeleteHabit}
              onUpdateHabitDays={handleUpdateHabitDays}
              onRenameHabit={handleRenameHabit}
            />
          )}

          {personalView === 'finances' && (
            <FinancesView
              financesFile={financesFile.data}
              wishlistItems={wishlistFile.data.items}
              now={now}
              onUpdateFinances={financesFile.update}
              onAddFinance={handleAddFinance}
              onUpdateFinance={handleUpdateFinance}
              onDeleteFinance={handleDeleteFinance}
              onChangeCurrency={handleChangeCurrency}
              onAddWishlist={handleAddWishlist}
              onUpdateWishlist={handleUpdateWishlist}
              onToggleWishlist={handleToggleWishlist}
              onDeleteWishlist={handleDeleteWishlist}
            />
          )}

          {personalView === 'workouts' && (
            <WorkoutsView
              gymV3={gymV3}
              onCompleteGymV3Session={handleCompleteGymV3Session}
              workoutsFile={workoutsFile.data}
              onUpdateWorkouts={workoutsFile.update}
              onCompleteRoutine={handleCompleteWorkoutRoutine}
              onSwitchSplit={handleSwitchWorkoutSplit}
              todayIso={today}
            />
          )}

          {personalView === 'projects' && (
            <ProjectsBentoView
              projectsFile={projectsFile.data}
              onUpdateProjects={projectsFile.update}
              isReady={projectsFile.status === 'ready'}
            />
          )}
        </section>
      )
    }

    // section === 'practice'
    if (isMobile && (practiceTab === 'typing' || practiceTab === 'whiteboard')) {
      return (
        <DesktopOnlyCard
          title={practiceTab === 'typing' ? 'Typing Lab' : 'Whiteboard Lab'}
          onBack={() => setPracticeTab('hub')}
        />
      )
    }

    return (
      <PracticeHubView
        activeTool={practiceTab}
        onSelectTool={setPracticeTab}
        gamification={gamification}
        typingProgress={liveTypingProgress}
        onOpenMentalStats={() => openStatsSubView('mental')}
        whiteboardFile={whiteboardFile.data}
      >
        {practiceTab === 'typing' && (
          <TypingPractice
            onSessionComplete={(session) => {
              setSessionTypingUpdates((prev) => [...prev, session])
              void gamification
                .logTypingSessionReward({
                  wpm: session.wpm,
                  accuracy: session.accuracy,
                })
                .then((res) => {
                  if (!res.validated) {
                    showSyncToast('ACCURACY < 96% · 0 CR')
                  } else if (res.creditsAwarded > 0) {
                    showSyncToast(
                      `+${res.creditsAwarded} CR · TYPING (>=96% ACC)`,
                      'Stats →',
                      () => {
                        openStatsSubView('mental')
                      },
                    )
                  } else {
                    showSyncToast(
                      'TYPING VALIDATED · DAILY CAP REACHED',
                      'Stats →',
                      () => {
                        openStatsSubView('mental')
                      },
                    )
                  }
                })
                .catch(() => {
                  showSyncToast('TYPING SYNC FAILED')
                })
            }}
          />
        )}

        {practiceTab === 'zetamac' && (
          <ZetamacPractice
            gamification={gamification}
            onSprintSaved={(res) => {
              if (res.creditsAwarded > 0) {
                showSyncToast(
                  `+${res.creditsAwarded} cr · Zetamac (${res.score} pts)`,
                  'Stats →',
                  () => openStatsSubView('mental'),
                )
              } else if (res.isNewPr) {
                showSyncToast(`New PR · ${res.score} pts`, 'Stats →', () =>
                  openStatsSubView('mental'),
                )
              } else {
                showSyncToast(`Zetamac sprint saved · ${res.score} pts`)
              }
            }}
          />
        )}

        {practiceTab === 'timed' && (
          <TimedPracticeView
            gamification={gamification}
            onStatsRouted={(msg, targetTab) =>
              showSyncToast(msg, 'Stats →', () => openStatsSubView(targetTab))
            }
          />
        )}

        {practiceTab === 'whiteboard' && <WhiteboardLab />}
      </PracticeHubView>
    )
  }

  const handleOpenManualCheckin = useCallback((): void => {
    setGlobalReminderMode('checkin')
    setGlobalReminderOpen(true)
  }, [])

  const handleOpenPersonalSubView = useCallback(
    (view: 'habits' | 'finances' | 'workouts' | 'projects'): void => {
      setStudyInSubview(false)
      setSection('personal')
      setPersonalView(view)
      const targetHash = '#/personal'
      if (window.location.hash !== targetHash) {
        window.location.hash = targetHash
      }
    },
    [],
  )

  const handleOpenPractice = useCallback(
    (tab?: 'typing' | 'zetamac' | 'timed' | 'whiteboard'): void => {
      openSection('practice', tab ?? 'hub')
    },
    [openSection],
  )

  return (
    <div className="dlab-root">
      <div
        className={`dlab-shell dlab-shell--sidebar${sidebarCollapsed ? ' is-sidebar-collapsed' : ' is-sidebar-expanded'}`}
        style={
          {
            '--sidebar-width': sidebarCollapsed ? '56px' : '210px',
          } as CSSProperties
        }
      >
        <AppSidebar
          activeSection={section}
          onSelect={(id) => openSection(id)}
          activePersonalView={personalView}
          onSelectGym={() => handleOpenPersonalSubView('workouts')}
          isCloudMode={cloudMode}
          onSignOut={() => void getSupabaseClient()?.auth.signOut()}
          clockStr={`${clockStr} · ${dateShortStr}`}
          onCollapsedChange={setSidebarCollapsed}
          gamification={gamification}
          onStatsRouted={(msg, tab) =>
            showSyncToast(msg, 'Stats →', () => openStatsSubView(tab))
          }
        />

        <main className="dlab-main" ref={scrollContainerRef}>
          {section === 'home' ? (
            <DashboardView
              gamification={gamification}
              tasksFile={tasksFile}
              scheduleFile={scheduleFile}
              calendarFile={calendarFile}
              habitsFile={habitsFile}
              financesFile={financesFile}
              workoutsFile={workoutsFile}
              studyNotesPendingCount={
                studyNotesFile.data.notes.filter((n) => n.status === 'pending').length
              }
              quickNotes={quickNotes}
              learningProgress={learningProgress}
              liveTypingProgress={liveTypingProgress}
              curriculum={curriculum}
              nextLesson={nextLesson}
              now={now}
              today={today}
              weekKey={weekKey}
              todayWeekday={todayWeekday}
              taskSubjectOptions={taskSubjectOptions}
              heroVariant={heroVariant}
              setHeroVariant={setHeroVariant}
              phrase={phrase}
              setPhrase={setPhrase}
              openSection={openSection}
              openStatsSubView={openStatsSubView}
              onOpenPersonalSubView={handleOpenPersonalSubView}
              onOpenGym={() => handleOpenPersonalSubView('workouts')}
              onOpenNightClose={() => {
                setGlobalReminderMode('night')
                setGlobalReminderOpen(true)
              }}
              onOpenShop={() => {
                setOpenStatsShopNonce((n) => n + 1)
                openStatsSubView('hub')
              }}
              gymV3Summary={gymV3Summary}
              onOpenPractice={handleOpenPractice}
              onOpenCheckin={handleOpenManualCheckin}
              onAddTask={handleAddTask}
              onToggleTask={handleToggleTask}
              onAddEvent={handleAddEvent}
              onAddFinance={handleAddFinance}
              onAddSession={handleAddSession}
              onToggleHabit={handleToggleHabit}
              onCreateFastStudyNote={handleCreateFastStudyNote}
              showSyncToast={showSyncToast}
            />
          ) : (
            <div className="dlab-module-shell">
              {!(
                (section === 'study' && (studyInSubview || Boolean(activeReaderLessonId))) ||
                (section === 'personal' && personalView !== 'root') ||
                (section === 'practice' && practiceTab !== 'hub')
              ) && (
                <button
                  type="button"
                  className="dlab-back-home-btn"
                  onClick={() => openSection('home')}
                >
                  ← Back
                </button>
              )}
              <div key={section} className="dos-view-enter">
                {renderModuleContent()}
              </div>
            </div>
          )}
        </main>
      </div>

      <QuickCheckinModal
        open={globalReminderOpen}
        mode={globalReminderMode}
        blocking={false}
        todayCheckin={globalTodayCheckin}
        sleepStreakDays={globalSleepStreakDays}
        hasEarnedDayActivityToday={globalHasEarnedDayActivityToday}
        onSwitchMode={setGlobalReminderMode}
        onClose={handleCloseGlobalReminder}
        onLater={handleDismissGlobalReminder}
        onSaveMorning={handleGlobalMorningSave}
        onSaveNight={handleGlobalNightSave}
      />

      {planningGradeTarget !== null && (
        <GradeExamModal
          open
          mode={planningGradeTarget.mode}
          exam={planningGradeTarget.exam}
          subjects={gamification.state.subjects}
          onClose={() => setPlanningGradeTarget(null)}
          onGradeOpenExam={async (input) => {
            const res = await gamification.settleExamGrade(input)
            if (res) {
              handleExamUpdatedFromStats(res.exam)
              const deltaStr =
                res.totalCreditDelta > 0
                  ? `+${res.totalCreditDelta} cr`
                  : `${res.totalCreditDelta} cr`
              showSyncToast(
                `Exam graded · ${res.exam.grade}/10 (${deltaStr})`,
                'Academic →',
                () => openStatsSubView('academic'),
              )
            }
            return res
          }}
          onUpdateExam={async (examId, patch) => {
            const updated = await gamification.updateExam(examId, patch)
            if (updated) {
              handleExamUpdatedFromStats(updated)
              showSyncToast(
                updated.settledAt
                  ? `Exam updated · ${updated.grade}/10`
                  : `Exam updated · ${updated.title}`,
                'Academic →',
                () => openStatsSubView('academic'),
              )
            }
            return updated
          }}
        />
      )}

      {syncToast && (
        <div className="dlab-sync-toast" role="status" aria-live="polite">
          <span className="dlab-sync-toast__msg">{syncToast.message}</span>
          {syncToast.actionLabel && syncToast.onAction && (
            <button
              type="button"
              className="dlab-sync-toast__btn"
              onClick={() => {
                const action = syncToast.onAction
                if (syncToastTimerRef.current !== null) {
                  window.clearTimeout(syncToastTimerRef.current)
                  syncToastTimerRef.current = null
                }
                setSyncToast(null)
                action?.()
              }}
            >
              {syncToast.actionLabel}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
