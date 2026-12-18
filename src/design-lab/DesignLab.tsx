import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { fetchCurriculum, fetchLessons } from '../lib/api'
import {
  addDays,
  fromISODate,
  isoWeekKey,
  longDate,
  minutesOf,
  monthKey,
  monthTitle,
  shortDate,
  toISODate,
  todayISO,
  uid,
  weekdayIndex,
} from '../lib/dates'
import { getSupabaseClient, isCloudMode } from '../lib/supabase'
import { getInitialDocument } from '../lib/defaultSeed'
import { GlobalTimerProvider } from '../lib/GlobalTimerContext'
import { useDiskFile } from '../lib/useDiskFile'
import type {
  CalendarEvent,
  CalendarFile,
  ChessDojoFile,
  CurriculumLessonRow,
  CurriculumResponse,
  EventKind,
  FinancesFile,
  HabitsFile,
  LearningProgressFile,
  Priority,
  ProjectsFile,
  ScheduleFile,
  Task,
  TaskDraft,
  TasksFile,
  Transaction,
  TransactionType,
  TypingProgressFile,
  TypingSessionRecord,
  WishlistFile,
  WishlistItem,
  WorkoutSession,
  WorkoutSplit,
  WorkoutsFile,
} from '../types'
import {
  FinancesBentoView,
  HabitsBentoView,
  InlineDraftInput,
  PlanningBentoLeft,
  TaskComposer,
  TaskRow,
  WorkoutsBentoView,
  normalizeHabitDays,
} from './BentoWidgets'
import {
  GRADE_TRAFFIC_HEX,
  getGradeTrafficTone,
  getSubjectAccentColor,
} from '../gamification/academicEngine'
import { GradeExamModal, hexToRgba } from '../gamification/GradeExamModal'
import {
  buildStatsCalendarBadges,
  computeTaskDurationMinutes,
  findScheduleSlotForExam,
  findTargetExamForStudyTask,
  matchSubjectSlugFromText,
} from '../gamification/planningBridge'
import type { ExamRecord } from '../gamification/types'
import { useGamification } from '../gamification/useGamification'
import { SystemHub, type StatsTab } from '../gamification/SystemHub'
import type { StatsSubView } from '../routes'
import { StudyHubViews, type StudyView } from './StudyHubViews'
import { TypingPractice } from './typing/TypingPractice'
import { ZetamacPractice } from './ZetamacPractice'
import { ChessDojoView } from './chess/ChessDojoView'
import { TimedPracticeView } from './TimedPracticeView'
import { ProjectsBentoView } from './ProjectsBentoView'
import { TopbarTimerWidget } from './TopbarTimerWidget'
import { WhiteboardLab } from './WhiteboardLab'
import { WeeklyTimeline } from './WeeklyTimeline'
import heroHandsUrl from './assets/hero-hands.jpg'
import heroOrbUrl from './assets/hero-orb.jpg'
import { pickRandomPhrase } from './phrases'
import './design-lab.css'

export type SectionId = 'home' | 'study' | 'planning' | 'personal' | 'practice' | 'stats'
type ModuleId = Exclude<SectionId, 'home'>
type PersonalView = 'root' | 'notes' | 'habits' | 'finances' | 'workouts' | 'projects'

const EMPTY_TASKS: TasksFile = { tasks: [] }
const EMPTY_CALENDAR: CalendarFile = { events: [] }
const EMPTY_HABITS: HabitsFile = { habits: [], log: {} }
const EMPTY_FINANCES: FinancesFile = { currency: 'EUR', transactions: [] }
const EMPTY_WISHLIST: WishlistFile = { items: [] }
const EMPTY_WORKOUTS: WorkoutsFile = { splits: [], sessions: [] }
const EMPTY_PROJECTS: ProjectsFile = { projects: [] }
const EMPTY_CHESS_DOJO: ChessDojoFile = getInitialDocument<ChessDojoFile>('chess-dojo')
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

const WEEK_DAYS_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] as const
const CAL_WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const

const DOCK_MODULES: ReadonlyArray<{ id: ModuleId; label: string }> = [
  { id: 'study', label: 'Study' },
  { id: 'planning', label: 'Planning' },
  { id: 'personal', label: 'Personal' },
  { id: 'practice', label: 'Practice' },
  { id: 'stats', label: 'Stats' },
]

const PRIORITY_RANK: Record<Priority, number> = { high: 0, mid: 1, low: 2 }

function nextPriority(current: Priority): Priority {
  if (current === 'mid') return 'high'
  if (current === 'high') return 'low'
  return 'mid'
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

function parseWishlistPrice(raw: string): { valid: boolean; value: number | null } {
  const normalized = raw.trim().replace(',', '.')
  if (!normalized) return { valid: true, value: null }
  const parsed = Number.parseFloat(normalized)
  if (!Number.isFinite(parsed) || parsed < 0) return { valid: false, value: null }
  return { valid: true, value: Math.round(parsed * 100) / 100 }
}

function formatClock(now: Date): string {
  return now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

function monthGridCells(
  year: number,
  month: number,
): Array<{ iso: string; day: number; inMonth: boolean }> {
  const first = new Date(year, month, 1)
  const leading = (first.getDay() + 6) % 7
  const start = addDays(first, -leading)
  const cells: Array<{ iso: string; day: number; inMonth: boolean }> = []
  for (let i = 0; i < 42; i++) {
    const d = addDays(start, i)
    cells.push({
      iso: toISODate(d),
      day: d.getDate(),
      inMonth: d.getMonth() === month,
    })
  }
  return cells
}

/* ── Brand Emblem & Monochrome Dock Icons ───────────────────────────────────────────────── */

function BrandEmblem() {
  return (
    <svg viewBox="0 0 24 24" className="dlab-brand__mark" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.9" />
      <path d="M6.5 16.5L17.5 7.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  )
}

function DockIcon({ kind, filled }: { kind: ModuleId; filled: boolean }) {
  const sw = filled ? 0 : 1.5
  const fill = filled ? 'currentColor' : 'none'
  const stroke = filled ? 'none' : 'currentColor'

  switch (kind) {
    case 'study':
      return (
        <svg viewBox="0 0 20 20" className="dlab-dock__svg" aria-hidden="true">
          <path
            d="M3.8 4.4A1.5 1.5 0 0 1 5.3 3H9.6v13.4H5.3a1.5 1.5 0 0 0-1.5 1.5V4.4zm12.4 0A1.5 1.5 0 0 0 14.7 3h-4.3v13.4h4.3a1.5 1.5 0 0 1 1.5 1.5V4.4z"
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
        </svg>
      )
    case 'planning':
      return (
        <svg viewBox="0 0 20 20" className="dlab-dock__svg" aria-hidden="true">
          <rect
            x="3.2"
            y="4.4"
            width="13.6"
            height="12.2"
            rx="2"
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
          />
          {filled ? (
            <>
              <rect x="6" y="2.4" width="1.6" height="3" rx="0.8" fill="currentColor" />
              <rect x="12.4" y="2.4" width="1.6" height="3" rx="0.8" fill="currentColor" />
              <path d="M3.2 8.2h13.6" stroke="#1b1b1d" strokeWidth="1.4" />
            </>
          ) : (
            <path
              d="M3.2 8.4h13.6M6.8 2.8v2.6M13.2 2.8v2.6"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          )}
        </svg>
      )
    case 'personal':
      return (
        <svg viewBox="0 0 20 20" className="dlab-dock__svg" aria-hidden="true">
          <path
            d="M4.8 3.2h7.6L16 6.8v9.8a1.2 1.2 0 0 1-1.2 1.2h-10a1.2 1.2 0 0 1-1.2-1.2V4.4a1.2 1.2 0 0 1 1.2-1.2z"
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          {filled ? (
            <path d="M7 10h6M7 13h4" stroke="#1b1b1d" strokeWidth="1.4" strokeLinecap="round" />
          ) : (
            <path d="M7 10h6M7 13h4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          )}
        </svg>
      )
    case 'practice':
      return (
        <svg viewBox="0 0 20 20" className="dlab-dock__svg" aria-hidden="true">
          <rect
            x="2.8"
            y="3.8"
            width="14.4"
            height="12.4"
            rx="2"
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
          />
          {filled ? (
            <path
              d="M6.2 7.6l2.6 2.4-2.6 2.4M10.4 12.4h3.4"
              fill="none"
              stroke="#1b1b1d"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : (
            <path
              d="M6.2 7.6l2.6 2.4-2.6 2.4M10.4 12.4h3.4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
        </svg>
      )
    case 'stats':
      return (
        <svg viewBox="0 0 20 20" className="dlab-dock__svg" aria-hidden="true">
          <rect
            x="3.2"
            y="10.4"
            width="3.2"
            height="6.4"
            rx="0.8"
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
          />
          <rect
            x="8.4"
            y="3.6"
            width="3.2"
            height="13.2"
            rx="0.8"
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
          />
          <rect
            x="13.6"
            y="7.2"
            width="3.2"
            height="9.6"
            rx="0.8"
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
          />
        </svg>
      )
  }
}

function ExpandableDock({
  activeModule,
  onSelect,
}: {
  activeModule: ModuleId | null
  onSelect: (id: ModuleId) => void
}) {
  return (
    <nav className="dlab-dock" aria-label="Primary modules">
      {DOCK_MODULES.map((item) => {
        const active = activeModule === item.id
        return (
          <button
            key={item.id}
            type="button"
            className={`dlab-dock__item${active ? ' is-active' : ''}`}
            onClick={() => onSelect(item.id)}
            aria-current={active ? 'page' : undefined}
            aria-label={item.label}
            title={item.label}
          >
            <DockIcon kind={item.id} filled={active} />
            {active && <span className="dlab-dock__label">{item.label}</span>}
          </button>
        )
      })}
    </nav>
  )
}

/* ── Quiet Progressive Disclosure Composers ─────────────────────────────────────────────── */

function QuietEventAdder({
  selectedDate,
  onAdd,
}: {
  selectedDate: string
  onAdd: (title: string, date: string, kind: EventKind, time?: string, endDate?: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<EventKind>('event')
  const [time, setTime] = useState('')
  const [endDate, setEndDate] = useState('')
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  const resetAndClose = (): void => {
    setTitle('')
    setKind('event')
    setTime('')
    setEndDate('')
    setError('')
    setOpen(false)
  }

  if (!open) {
    return (
      <button type="button" className="dlab-inline-trigger" onClick={() => setOpen(true)}>
        + Add event on {selectedDate}
      </button>
    )
  }

  return (
    <form
      className="dlab-inline-composer"
      onSubmit={(e) => {
        e.preventDefault()
        const trimmed = title.trim()
        if (!trimmed) {
          setError('Enter an event title.')
          inputRef.current?.focus()
          return
        }
        onAdd(trimmed, selectedDate, kind, time || undefined, endDate || undefined)
        resetAndClose()
      }}
    >
      <div className="dlab-inline-form dlab-inline-form--wrap">
        <input
          ref={inputRef}
          type="text"
          className="dlab-inline-input"
          placeholder={`Event on ${selectedDate}…`}
          value={title}
          onChange={(e) => {
            setTitle(e.target.value)
            if (error) setError('')
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') resetAndClose()
          }}
        />
        <span className="dlab-chip">
          <span className="dlab-chip-l">FROM</span>
          <input
            type="date"
            className="dlab-inline-input dlab-chip-input dlab-chip-date"
            value={selectedDate}
            readOnly
            aria-label="Event start date"
          />
        </span>
        <span className="dlab-chip">
          <span className="dlab-chip-l">TO</span>
          <input
            type="date"
            className="dlab-inline-input dlab-chip-input dlab-chip-date"
            value={endDate}
            min={selectedDate}
            onChange={(e) => setEndDate(e.target.value)}
            aria-label="Event end date (multi-day)"
          />
        </span>
        <button
          type="button"
          className="dlab-pill-toggle"
          onClick={() => setKind((k) => (k === 'event' ? 'exam' : 'event'))}
        >
          {kind === 'exam' ? 'Exam' : 'Event'}
        </button>
        <button type="submit" className="dlab-white-btn dlab-inline-submit">
          Add
        </button>
        <button
          type="button"
          className="dlab-inline-cancel"
          onClick={resetAndClose}
          aria-label="Cancel event input"
        >
          ×
        </button>
      </div>
      {error && <p className="dlab-inline-error">{error}</p>}
    </form>
  )
}

function QuietWishlistAdder({
  currency,
  onAdd,
}: {
  currency: string
  onAdd: (item: Omit<WishlistItem, 'id' | 'bought'>) => void
}) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [priority, setPriority] = useState<Priority>('mid')
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  const resetAndClose = (): void => {
    setName('')
    setPrice('')
    setPriority('mid')
    setError('')
    setOpen(false)
  }

  if (!open) {
    return (
      <button type="button" className="dlab-inline-trigger" onClick={() => setOpen(true)}>
        + Add item
      </button>
    )
  }

  return (
    <form
      className="dlab-inline-composer"
      onSubmit={(e) => {
        e.preventDefault()
        const trimmed = name.trim()
        if (!trimmed) {
          setError('Enter an item name.')
          inputRef.current?.focus()
          return
        }
        const rawPrice = price.trim().replace(',', '.')
        const parsed = Number.parseFloat(rawPrice)
        if (rawPrice && (!Number.isFinite(parsed) || parsed < 0)) {
          setError('Enter a valid non-negative price.')
          return
        }
        onAdd({
          name: trimmed,
          type: '',
          price: rawPrice ? Math.round(parsed * 100) / 100 : null,
          priority,
          description: '',
        })
        resetAndClose()
      }}
    >
      <div className="dlab-inline-form dlab-inline-form--wrap">
        <input
          ref={inputRef}
          type="text"
          className="dlab-inline-input"
          placeholder="Item name…"
          value={name}
          onChange={(e) => {
            setName(e.target.value)
            if (error) setError('')
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') resetAndClose()
          }}
        />
        <input
          type="text"
          inputMode="decimal"
          className="dlab-inline-input dlab-inline-input--amount"
          placeholder={currency}
          value={price}
          onChange={(e) => {
            setPrice(e.target.value)
            if (error) setError('')
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') resetAndClose()
          }}
        />
        <button
          type="button"
          className="dlab-pill-toggle"
          onClick={() => setPriority((p) => nextPriority(p))}
          title="Cycle priority"
        >
          {priority.toUpperCase()}
        </button>
        <button type="submit" className="dlab-white-btn dlab-inline-submit">
          Add
        </button>
        <button
          type="button"
          className="dlab-inline-cancel"
          onClick={resetAndClose}
          aria-label="Cancel wishlist item"
        >
          ×
        </button>
      </div>
      {error && <p className="dlab-inline-error">{error}</p>}
    </form>
  )
}

/* ── Main DesignLab Component (Refined V1) ──────────────────────────────────────────────── */

export interface DesignLabProps {
  initialSection?: SectionId
  initialLessonId?: string | null
  initialStudyView?: StudyView
  initialStatsView?: StatsSubView
}

export function DesignLab(props: DesignLabProps) {
  return (
    <GlobalTimerProvider>
      <DesignLabInner {...props} />
    </GlobalTimerProvider>
  )
}

function DesignLabInner({
  initialSection = 'home',
  initialLessonId = null,
  initialStudyView = 'root',
  initialStatsView = 'hub',
}: DesignLabProps) {
  const cloudMode = isCloudMode()
  const [section, setSection] = useState<SectionId>(initialSection)
  const [practiceTab, setPracticeTab] = useState<
    'typing' | 'zetamac' | 'chess' | 'timed' | 'whiteboard'
  >('typing')
  const [personalView, setPersonalView] = useState<PersonalView>('root')
  const [activeReaderLessonId, setActiveReaderLessonId] = useState<string | null>(initialLessonId)
  const [studyInSubview, setStudyInSubview] = useState<boolean>(
    Boolean(initialLessonId) || initialStudyView !== 'root',
  )
  const [statsTab, setStatsTab] = useState<StatsTab>(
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
  const [phrase, setPhrase] = useState<string>(() => pickRandomPhrase())
  const [heroVariant, setHeroVariant] = useState<'hands' | 'orb'>('hands')

  // Live clock
  const [now, setNow] = useState<Date>(() => new Date())

  // Calendar cursor & selected day
  const [selectedDay, setSelectedDay] = useState<string>(() => todayISO())
  const [calCursor, setCalCursor] = useState<{ year: number; month: number }>(() => {
    const d = new Date()
    return { year: d.getFullYear(), month: d.getMonth() }
  })

  // Section edit mode toggles (always initialized to false)
  const [timetableEditMode, setTimetableEditMode] = useState(false)
  const [calendarEditMode, setCalendarEditMode] = useState(false)
  const [calView, setCalView] = useState<'week' | 'month'>('week')
  const [wishlistEditMode, setWishlistEditMode] = useState(false)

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
  const chessDojoFile = useDiskFile<ChessDojoFile>('chess-dojo', 'json', EMPTY_CHESS_DOJO)
  const typingFile = useDiskFile<TypingProgressFile>('typing', 'json', EMPTY_TYPING)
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

  const [syncToast, setSyncToast] = useState<{
    message: string
    actionLabel?: string
    onAction?: () => void
  } | null>(null)
  const syncToastTimerRef = useRef<number | null>(null)
  const reconciledRef = useRef(false)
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
    setActiveReaderLessonId(initialLessonId)
  }, [initialLessonId])

  useEffect(() => {
    if (initialStatsView === 'checkin' || initialStatsView === 'night') {
      setStatsQuickView(initialStatsView)
    } else if (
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

  const openSection = (next: SectionId): void => {
    if (next === 'personal') setPersonalView('root')
    if (next === 'study') setActiveReaderLessonId(null)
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

  // Real derived data
  const today = todayISO()
  const todayTasks = useMemo(
    () => tasksFile.data.tasks.filter((t) => t.date === today),
    [tasksFile.data.tasks, today],
  )
  const openTasksCount = useMemo(
    () => todayTasks.filter((t) => !t.done).length,
    [todayTasks],
  )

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
  const workoutsThisMonthCount = useMemo(
    () => workoutsFile.data.sessions.filter((s) => s.date.startsWith(currentMonthKey)).length,
    [workoutsFile.data.sessions, currentMonthKey],
  )

  const projectsSummary = useMemo(() => {
    let active = 0
    let done = 0
    for (const p of projectsFile.data.projects) {
      if (p.status === 'active') active += 1
      else if (p.status === 'done') done += 1
    }
    return { active, done, total: projectsFile.data.projects.length }
  }, [projectsFile.data.projects])

  const financesSummary = useMemo(() => {
    let income = 0
    let expense = 0
    for (const tx of financesFile.data.transactions) {
      if (tx.type === 'income') income += tx.amount
      else expense += tx.amount
    }
    return {
      currency: financesFile.data.currency || 'EUR',
      income,
      expense,
      balance: income - expense,
      recent: financesFile.data.transactions.slice(-8).reverse(),
    }
  }, [financesFile.data])

  const sortedWishlist = useMemo(
    () =>
      [...wishlistFile.data.items].sort(
        (a, b) =>
          Number(a.bought) - Number(b.bought) ||
          PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority],
      ),
    [wishlistFile.data.items],
  )

  const wishlistPendingTotal = useMemo(
    () =>
      wishlistFile.data.items
        .filter((i) => !i.bought)
        .reduce((sum, i) => sum + (i.price ?? 0), 0),
    [wishlistFile.data.items],
  )

  const calendarGrid = useMemo(
    () => monthGridCells(calCursor.year, calCursor.month),
    [calCursor.year, calCursor.month],
  )

  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>()
    for (const ev of calendarFile.data.events) {
      const list = map.get(ev.date) ?? []
      list.push(ev)
      map.set(ev.date, list)
    }
    return map
  }, [calendarFile.data.events])

  const tasksByDay = useMemo(() => {
    const map = new Map<string, Task[]>()
    for (const t of tasksFile.data.tasks) {
      const list = map.get(t.date) ?? []
      list.push(t)
      map.set(t.date, list)
    }
    return map
  }, [tasksFile.data.tasks])

  // Days covered by multi-day events (vacations, trips, long day-offs).
  const eventSpanDays = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>()
    for (const ev of calendarFile.data.events) {
      if (!ev.endDate || ev.endDate <= ev.date) continue
      let cursor = fromISODate(ev.date)
      const end = fromISODate(ev.endDate)
      let guard = 0
      while (cursor <= end && guard < 180) {
        const iso = toISODate(cursor)
        const list = map.get(iso) ?? []
        list.push(ev)
        map.set(iso, list)
        cursor = addDays(cursor, 1)
        guard += 1
      }
    }
    return map
  }, [calendarFile.data.events])

  const selectedDayEvents = useMemo(
    () => eventsByDay.get(selectedDay) ?? [],
    [eventsByDay, selectedDay],
  )
  const selectedDayTasks = useMemo(
    () => tasksByDay.get(selectedDay) ?? [],
    [tasksByDay, selectedDay],
  )
  const statsBadgesByDay = useMemo(
    () => buildStatsCalendarBadges(gamification.state),
    [gamification.state],
  )
  const selectedDayStatsBadges = useMemo(
    () => statsBadgesByDay.get(selectedDay) ?? [],
    [statsBadgesByDay, selectedDay],
  )
  const examsById = useMemo(
    () => new Map(gamification.state.exams.map((ex) => [ex.id, ex])),
    [gamification.state.exams],
  )
  const subjectsBySlug = useMemo(
    () => new Map(gamification.state.subjects.map((sub) => [sub.slug, sub])),
    [gamification.state.subjects],
  )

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
      events: prev.events.filter((item) => item.id !== id),
    }))
    if (ev?.linkedExamId && gamification.status === 'ready') {
      void gamification.deleteExam(ev.linkedExamId).catch(() => {})
    }
  }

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

        return touched ? { events: nextEvents } : prev
      })
    },
    [calendarFile.update, scheduleFile.data, gamification.state.subjects],
  )

  const handleExamDeletedFromStats = useCallback(
    (examId: string): void => {
      calendarFile.update((prev) => ({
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

  const handleAddSplit = (draft: Omit<WorkoutSplit, 'id'>): void => {
    workoutsFile.update((prev) => ({
      ...prev,
      splits: [...prev.splits, { ...draft, id: uid() }],
    }))
  }

  const handleUpdateSplit = (updated: WorkoutSplit): void => {
    workoutsFile.update((prev) => ({
      ...prev,
      splits: prev.splits.map((s) => (s.id === updated.id ? updated : s)),
    }))
  }

  const handleDeleteSplit = (splitId: string): void => {
    workoutsFile.update((prev) => ({
      ...prev,
      splits: prev.splits.filter((s) => s.id !== splitId),
    }))
  }

  const handleAddSession = (draft: Omit<WorkoutSession, 'id'>): void => {
    workoutsFile.update((prev) => ({
      ...prev,
      sessions: [...prev.sessions, { ...draft, id: uid() }],
    }))
  }

  const handleUpdateSession = (updated: WorkoutSession): void => {
    workoutsFile.update((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) => (s.id === updated.id ? updated : s)),
    }))
  }

  const handleDeleteSession = (sessionId: string): void => {
    workoutsFile.update((prev) => ({
      ...prev,
      sessions: prev.sessions.filter((s) => s.id !== sessionId),
    }))
  }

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
  const dateLongStr = longDate.format(now)
  const dateShortStr = shortDate.format(now)
  const monthLabel = monthTitle.format(new Date(calCursor.year, calCursor.month, 1))

  const stepMonth = (delta: number): void => {
    setCalCursor((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1)
      return { year: d.getFullYear(), month: d.getMonth() }
    })
  }

  const activeModule: ModuleId | null = section === 'home' ? null : section
  const dayProgressPct = Math.min(100, Math.max(0, (nowMinutes / 1440) * 100))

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
            setPracticeTab(tab)
            openSection('practice')
          }}
          onOpenPlanning={() => openSection('planning')}
          calendarEvents={calendarFile.data.events}
          learningProgress={learningProgress.data}
          totalCurriculumLessons={curriculum?.totalLessons ?? 0}
          typingProgress={liveTypingProgress}
          chessDojo={chessDojoFile.data}
          planningTasks={tasksFile.data.tasks}
          onExamCreated={handleExamCreatedFromStats}
          onExamUpdated={handleExamUpdatedFromStats}
          onExamDeleted={handleExamDeletedFromStats}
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
          initialView={initialLessonId ? 'ioai' : initialStudyView}
          initialLessonId={activeReaderLessonId}
          onLessonChange={handleLessonChange}
          onStudyDepthChange={setStudyInSubview}
          tasks={tasksFile.data.tasks}
          gamification={gamification}
          onStatsRouted={(msg, tab) =>
            showSyncToast(msg, 'Stats →', () => openStatsSubView(tab))
          }
          onOpenWhiteboard={() => {
            setPracticeTab('whiteboard')
            openSection('practice')
          }}
        />
      )
    }

    if (section === 'planning') {
      const renderSelectedDayDetail = () => (
        <div className="dlab-day-detail">
          <div className="dlab-day-detail__head">
            <span>Selected · {selectedDay}</span>
            <div className="dlab-day-detail__head-right">
              <span>
                {selectedDayEvents.length} events · {selectedDayTasks.length} tasks
              </span>
              {(selectedDayEvents.length > 0 || calendarEditMode) && (
                <button
                  type="button"
                  className={`dlab-edit-toggle${calendarEditMode ? ' is-active' : ''}`}
                  onClick={() => setCalendarEditMode((v) => !v)}
                  aria-pressed={calendarEditMode}
                >
                  {calendarEditMode ? 'Done' : 'Edit'}
                </button>
              )}
            </div>
          </div>
          {selectedDayEvents.map((ev) => {
            if (calendarEditMode) {
              return (
                <div key={ev.id} className="dlab-slot-row is-editing">
                  <button
                    type="button"
                    className={`dlab-pill-toggle${ev.kind === 'exam' ? ' is-exam' : ''}`}
                    onClick={() =>
                      handleUpdateEvent(ev.id, {
                        kind: ev.kind === 'exam' ? 'event' : 'exam',
                      })
                    }
                    title="Toggle event kind"
                  >
                    {ev.kind === 'exam' ? 'EXAM' : 'EVENT'}
                  </button>
                  <InlineDraftInput
                    value={ev.title}
                    className="dlab-inline-input"
                    ariaLabel={`Edit event ${ev.title}`}
                    placeholder="Event title…"
                    onCommit={(title) => handleUpdateEvent(ev.id, { title })}
                  />
                  <button
                    type="button"
                    className="dlab-habit-del-btn"
                    onClick={() => handleDeleteEvent(ev.id)}
                    aria-label={`Delete ${ev.title}`}
                    title={`Delete ${ev.title}`}
                  >
                    ×
                  </button>
                </div>
              )
            }

            const linkedExam =
              ev.kind === 'exam' && ev.linkedExamId ? examsById.get(ev.linkedExamId) : undefined
            const subjSlug = linkedExam?.subjectSlug ?? ev.subjectSlug ?? ''
            const accent = ev.kind === 'exam' && subjSlug ? getSubjectAccentColor(subjSlug) : undefined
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
              <div key={ev.id} className="dlab-slot-row">
                <span
                  className="dlab-slot-row__time"
                  style={accent ? { color: accent } : undefined}
                >
                  {ev.kind === 'exam' ? 'EXAM' : 'EVENT'}
                  {ev.time ? ` · ${ev.time}${ev.endTime ? `–${ev.endTime}` : ''}` : ''}
                </span>
                <span className="dlab-slot-row__name">{ev.title}</span>
                {ev.kind === 'exam' && (
                  <button
                    type="button"
                    className={`dlab-grade-btn${isSettled ? ' is-graded' : ''}`}
                    style={
                      isSettled && toneHex
                        ? {
                            borderColor: hexToRgba(toneHex, 0.55),
                            backgroundColor: hexToRgba(toneHex, 0.14),
                            color: toneHex,
                          }
                        : undefined
                    }
                    onClick={() => void handleOpenGradeModalFromPlanning(ev)}
                  >
                    {isSettled && linkedExam?.grade !== null && linkedExam?.grade !== undefined
                      ? `Graded · ${linkedExam.grade.toFixed(1)}`
                      : 'Grade'}
                  </button>
                )}
              </div>
            )
          })}

          {selectedDayTasks.length > 0 && (
            <div className="dlab-day-tasks">
              <span className="dlab-mono-label">TASKS · {selectedDay}</span>
              {selectedDayTasks.map((t) => (
                <TaskRow
                  key={t.id}
                  task={t}
                  today={today}
                  subjects={taskSubjectOptions}
                  onToggle={handleToggleTask}
                  onDelete={handleDeleteTask}
                  onUpdate={handleUpdateTask}
                />
              ))}
            </div>
          )}

          {selectedDayStatsBadges.length > 0 && (
            <div className="dlab-stats-day-strip">
              <span className="dlab-mono-label">STATS · {selectedDay}</span>
              <div className="dlab-stats-day-strip__list">
                {selectedDayStatsBadges.map((badge) => (
                  <span key={badge.id} className="dlab-stats-badge">
                    <span className="dlab-stats-badge__label">{badge.label}</span>
                    <span className="dlab-stats-badge__cr">{badge.creditsLabel}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          <TaskComposer
            subjects={taskSubjectOptions}
            defaultDate={selectedDay}
            onAdd={handleAddTask}
            label={`+ Add task on ${selectedDay}`}
          />
          <QuietEventAdder selectedDate={selectedDay} onAdd={handleAddEvent} />
        </div>
      )

      return (
        <section className="dlab-module-page">
          <header className="dlab-page-head">
            <div>
              <h1 className="dlab-page-title">Planning</h1>
              <p className="dlab-page-sub">
                {dateLongStr} · {clockStr}
                {activeClassLabel ? ` · Now: ${activeClassLabel}` : ''}
              </p>
            </div>

            <span className="dlab-mono-label">
              {openTasksCount} open · {scheduleFile.data.title}
            </span>
          </header>

          <div className="dlab-planning-stack">
            <div className="dlab-planning-top">
              {/* Left Column: Today Progress Pulse + Today Tasks Checklist */}
              <PlanningBentoLeft
                tasks={tasksFile.data.tasks}
                today={today}
                subjects={taskSubjectOptions}
                onAddTask={handleAddTask}
                onToggleTask={handleToggleTask}
                onDeleteTask={handleDeleteTask}
                onUpdateTask={handleUpdateTask}
              />

              {/* Calendar area: Week / Month toggle */}
              <div className="dlab-planning-col">
                <div className="dlab-cal-viewbar" role="tablist" aria-label="Calendar view">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={calView === 'week'}
                    className={`dlab-filter-btn${calView === 'week' ? ' is-active' : ''}`}
                    onClick={() => setCalView('week')}
                  >
                    Week
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={calView === 'month'}
                    className={`dlab-filter-btn${calView === 'month' ? ' is-active' : ''}`}
                    onClick={() => setCalView('month')}
                  >
                    Month
                  </button>
                </div>

                {calView === 'week' ? (
                  <article className="dlab-surface-card">
                    <WeeklyTimeline
                      tasks={tasksFile.data.tasks}
                      events={calendarFile.data.events}
                      today={today}
                      subjects={taskSubjectOptions}
                      statsBadgesByDay={statsBadgesByDay}
                      examsById={examsById}
                      subjectsBySlug={subjectsBySlug}
                      selectedDay={selectedDay}
                      onSelectDay={setSelectedDay}
                      onGradeExam={(ev) => void handleOpenGradeModalFromPlanning(ev)}
                      onAddTask={handleAddTask}
                      onUpdateTask={handleUpdateTask}
                    />
                    {renderSelectedDayDetail()}
                  </article>
                ) : (
                <article className="dlab-surface-card">
                  <div className="dlab-surface-card__head">
                    <h2 className="dlab-surface-card__title">{monthLabel}</h2>
                    <div className="dlab-cal-nav">
                      <button type="button" className="dlab-dark-btn" onClick={() => stepMonth(-1)}>
                        ‹
                      </button>
                      <button
                        type="button"
                        className="dlab-dark-btn"
                        onClick={() => {
                          const d = new Date()
                          setCalCursor({ year: d.getFullYear(), month: d.getMonth() })
                          setSelectedDay(today)
                        }}
                      >
                        Today
                      </button>
                      <button type="button" className="dlab-dark-btn" onClick={() => stepMonth(1)}>
                        ›
                      </button>
                    </div>
                  </div>

                  <div className="dlab-cal-grid">
                    {CAL_WEEKDAYS.map((wd) => (
                      <div key={wd} className="dlab-cal-wd">
                        {wd}
                      </div>
                    ))}
                    {calendarGrid.map((cell) => {
                      const isSelected = cell.iso === selectedDay
                      const isToday = cell.iso === today
                      const dayEvents = eventsByDay.get(cell.iso) ?? []
                      const spans = eventSpanDays.get(cell.iso) ?? []
                      const dayTasks = tasksByDay.get(cell.iso) ?? []
                      const openDayTasks = dayTasks.filter((t) => !t.done).length
                      const dayStatsBadges = statsBadgesByDay.get(cell.iso) ?? []
                      const spanStart = spans.find((ev) => ev.date === cell.iso)
                      const inSpan = spans.length > 0
                      const indicator =
                        spanStart?.title ??
                        dayEvents[0]?.title ??
                        (dayTasks.length > 0 ? `${dayTasks.length} task${dayTasks.length === 1 ? '' : 's'}` : null)
                      return (
                        <button
                          key={cell.iso}
                          type="button"
                          onClick={() => setSelectedDay(cell.iso)}
                          className={`dlab-cal-cell${cell.inMonth ? '' : ' is-out'}${
                            isSelected ? ' is-selected' : ''
                          }${isToday ? ' is-today' : ''}${inSpan ? ' is-span' : ''}${
                            spanStart ? ' is-span-start' : ''
                          }`}
                        >
                          <span className="dlab-cal-num">{cell.day}</span>
                          {openDayTasks > 0 && (
                            <span className="dlab-cal-taskdot" aria-hidden="true" />
                          )}
                          {dayStatsBadges.length > 0 && (
                            <span
                              className="dlab-cal-statsdot"
                              aria-hidden="true"
                              title={`${dayStatsBadges.length} Stats`}
                            />
                          )}
                          {indicator && <span className="dlab-cal-ev">{indicator}</span>}
                        </button>
                      )
                    })}
                  </div>

                  {renderSelectedDayDetail()}
                </article>
                )}
              </div>
            </div>

            {/* Full-Width Below: Weekly Timetable from schedule.json */}
            <article className="dlab-surface-card dlab-timetable-card">
              <div className="dlab-surface-card__head">
                <div>
                  <h2 className="dlab-surface-card__title">Timetable</h2>
                  {timetableEditMode ? (
                    <InlineDraftInput
                      value={scheduleFile.data.title}
                      className="dlab-tt-title-input"
                      ariaLabel="Schedule title"
                      placeholder="Schedule title…"
                      onCommit={handleUpdateScheduleTitle}
                    />
                  ) : (
                    <p className="dlab-muted-line">{scheduleFile.data.title}</p>
                  )}
                </div>
                <div className="dlab-card-head-right">
                  <span className="dlab-mono-label">
                    {todayWeekday <= 4
                      ? `Today · ${scheduleFile.data.days[todayWeekday] ?? WEEK_DAYS_SHORT[todayWeekday]}`
                      : 'Weekend'}
                    {activeClassLabel ? ` · In class: ${activeClassLabel}` : ''}
                  </span>
                  <button
                    type="button"
                    className={`dlab-edit-toggle${timetableEditMode ? ' is-active' : ''}`}
                    onClick={() => setTimetableEditMode((v) => !v)}
                    aria-pressed={timetableEditMode}
                  >
                    {timetableEditMode ? 'Done' : 'Edit'}
                  </button>
                </div>
              </div>

              {timetableEditMode && (
                <datalist id="dlab-schedule-subjects">
                  {scheduleSubjectOptions.map((subjectName) => (
                    <option key={subjectName} value={subjectName} />
                  ))}
                </datalist>
              )}

              <div className="dlab-timetable">
                <div
                  className={`dlab-tt-row dlab-tt-row--head${
                    timetableEditMode ? ' is-editing' : ''
                  }`}
                >
                  <div className="dlab-tt-time">Time</div>
                  {scheduleFile.data.days.map((d, dIdx) => (
                    <div
                      key={d}
                      className={`dlab-tt-cell${dIdx === todayWeekday ? ' is-today' : ''}`}
                    >
                      <span>{d}</span>
                      {dIdx === todayWeekday && <span className="dlab-tt-badge">TODAY</span>}
                    </div>
                  ))}
                </div>
                {scheduleFile.data.slots.map((slot, sIdx) => (
                  <div
                    key={`${slot.start}-${sIdx}`}
                    className={`dlab-tt-row${timetableEditMode ? ' is-editing' : ''}`}
                  >
                    {timetableEditMode ? (
                      <div className="dlab-tt-time is-editing">
                        <div className="dlab-tt-time-range">
                          <InlineDraftInput
                            value={slot.start}
                            className="dlab-tt-time-input"
                            ariaLabel={`Slot ${sIdx + 1} start time`}
                            placeholder="08:30"
                            validate={(raw) => normalizeScheduleTime(raw) !== null}
                            onCommit={(val) => handleUpdateSlotTime(sIdx, 'start', val)}
                          />
                          <span className="dlab-mono-label">–</span>
                          <InlineDraftInput
                            value={slot.end}
                            className="dlab-tt-time-input"
                            ariaLabel={`Slot ${sIdx + 1} end time`}
                            placeholder="09:25"
                            validate={(raw) => normalizeScheduleTime(raw) !== null}
                            onCommit={(val) => handleUpdateSlotTime(sIdx, 'end', val)}
                          />
                        </div>
                        <div className="dlab-tt-time-actions">
                          <button
                            type="button"
                            className={`dlab-tt-break-btn${slot.label ? ' is-active' : ''}`}
                            onClick={() => handleToggleSlotBreak(sIdx)}
                            aria-pressed={Boolean(slot.label)}
                          >
                            Break
                          </button>
                          <button
                            type="button"
                            className="dlab-habit-del-btn"
                            onClick={() => handleDeleteSlot(sIdx)}
                            aria-label={`Delete slot ${slot.start} to ${slot.end}`}
                            title="Delete slot"
                          >
                            ×
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="dlab-tt-time">
                        {slot.start}–{slot.end}
                      </div>
                    )}
                    {scheduleFile.data.days.map((d, dIdx) => {
                      const rawSubj = scheduleFile.data.grid[sIdx]?.[dIdx] ?? ''
                      const subj = slot.label ?? (rawSubj || '—')
                      const isTodayCol = dIdx === todayWeekday
                      const isNowCell = !timetableEditMode && isTodayCol && sIdx === activeScheduleSlotIdx
                      return (
                        <div
                          key={`${d}-${sIdx}`}
                          className={`dlab-tt-cell${isTodayCol ? ' is-today' : ''}${
                            isNowCell ? ' is-now' : ''
                          }${slot.label ? ' is-break' : ''}${
                            timetableEditMode ? ' is-editing' : ''
                          }`}
                        >
                          {timetableEditMode ? (
                            slot.label ? (
                              <span className="dlab-tt-break-label">{slot.label}</span>
                            ) : (
                              <InlineDraftInput
                                value={rawSubj}
                                allowEmpty={true}
                                className="dlab-tt-cell-input"
                                list="dlab-schedule-subjects"
                                placeholder="—"
                                ariaLabel={`${d} ${slot.start} to ${slot.end}`}
                                onCommit={(val) => handleUpdateScheduleCell(sIdx, dIdx, val)}
                              />
                            )
                          ) : (
                            <>
                              <span>{subj}</span>
                              {isNowCell && <span className="dlab-tt-now-tag">NOW</span>}
                            </>
                          )}
                        </div>
                      )
                    })}
                  </div>
                ))}
              </div>

              {timetableEditMode && (
                <div className="dlab-card-foot-action">
                  <button type="button" className="dlab-inline-trigger" onClick={handleAddSlot}>
                    + Add time slot
                  </button>
                </div>
              )}
            </article>
          </div>
        </section>
      )
    }

    if (section === 'personal') {
      if (personalView === 'root') {
        const pendingWishlistCount = sortedWishlist.filter((i) => !i.bought).length
        const balancePrefix = financesSummary.balance < 0 ? '−' : ''
        const formattedBalance = `${balancePrefix}${Math.abs(financesSummary.balance).toFixed(2)} ${financesSummary.currency}`

        return (
          <section className="dlab-module-page">
            <header className="dlab-page-head">
              <div>
                <h1 className="dlab-page-title">Personal</h1>
                <p className="dlab-page-sub dlab-page-sub--mono">
                  5 quiet workspaces synced to local disk
                </p>
              </div>
            </header>

            <div className="dlab-personal-concept-grid">
              <button
                type="button"
                className="dlab-course-card dlab-course-card--concept"
                onClick={() => setPersonalView('notes')}
              >
                <div className="dlab-course-card__preview">
                  <span className="dlab-course-card__kicker">WRITING &amp; ITEMS</span>
                  <span className="dlab-course-card__corner">
                    {pendingWishlistCount} PENDING
                  </span>
                  <span className="dlab-course-card__monogram dlab-course-card__monogram--concept">
                    Notes
                  </span>
                </div>
                <div className="dlab-course-card__body">
                  <div className="dlab-course-card__title">Notes &amp; Wishlist</div>
                  <div className="dlab-course-card__meta">
                    {quickNotes.data.trim() ? `${quickNotes.data.length} chars` : 'Empty notes'} ·{' '}
                    {sortedWishlist.length} wishlist {sortedWishlist.length === 1 ? 'item' : 'items'}
                  </div>
                  <div className="dlab-course-card__desc">
                    Borderless quick notes and personal wishlist synced to disk
                  </div>
                </div>
              </button>

              <button
                type="button"
                className="dlab-course-card dlab-course-card--concept"
                onClick={() => setPersonalView('habits')}
              >
                <div className="dlab-course-card__preview">
                  <span className="dlab-course-card__kicker">CUSTOM CADENCE</span>
                  <span className="dlab-course-card__corner">{weeklyHabitsPct}% WEEK</span>
                  <span className="dlab-course-card__monogram dlab-course-card__monogram--concept">
                    Habits
                  </span>
                </div>
                <div className="dlab-course-card__body">
                  <div className="dlab-course-card__title">Habits</div>
                  <div className="dlab-course-card__meta">
                    {habitsFile.data.habits.length} tracked · {weeklyHabitsPct}% scheduled completion
                  </div>
                  <div className="dlab-course-card__desc">
                    7-day custom weekday tracking, monthly streak grid, and pulse
                  </div>
                </div>
              </button>

              <button
                type="button"
                className="dlab-course-card dlab-course-card--concept"
                onClick={() => setPersonalView('finances')}
              >
                <div className="dlab-course-card__preview">
                  <span className="dlab-course-card__kicker">LEDGER &amp; FLOW</span>
                  <span className="dlab-course-card__corner">{financesSummary.currency}</span>
                  <span className="dlab-course-card__monogram dlab-course-card__monogram--concept">
                    Finances
                  </span>
                </div>
                <div className="dlab-course-card__body">
                  <div className="dlab-course-card__title">Finances</div>
                  <div className="dlab-course-card__meta">
                    {formattedBalance} · {financesFile.data.transactions.length}{' '}
                    {financesFile.data.transactions.length === 1 ? 'entry' : 'entries'}
                  </div>
                  <div className="dlab-course-card__desc">
                    Running balance trend, 6-month cashflow, and transaction ledger
                  </div>
                </div>
              </button>

              <button
                type="button"
                className="dlab-course-card dlab-course-card--concept"
                onClick={() => setPersonalView('workouts')}
              >
                <div className="dlab-course-card__preview">
                  <span className="dlab-course-card__kicker">STRENGTH &amp; SPLITS</span>
                  <span className="dlab-course-card__corner">
                    {workoutsThisMonthCount} THIS MONTH
                  </span>
                  <span className="dlab-course-card__monogram dlab-course-card__monogram--concept">
                    Workouts
                  </span>
                </div>
                <div className="dlab-course-card__body">
                  <div className="dlab-course-card__title">Workouts</div>
                  <div className="dlab-course-card__meta">
                    {workoutsThisMonthCount}{' '}
                    {workoutsThisMonthCount === 1 ? 'session' : 'sessions'} this month ·{' '}
                    {workoutsFile.data.splits.length}{' '}
                    {workoutsFile.data.splits.length === 1 ? 'split' : 'splits'}
                  </div>
                  <div className="dlab-course-card__desc">
                    Training splits, session log, sets/reps, and monthly volume
                  </div>
                </div>
              </button>

              <button
                type="button"
                className="dlab-course-card dlab-course-card--concept"
                onClick={() => setPersonalView('projects')}
              >
                <div className="dlab-course-card__preview">
                  <span className="dlab-course-card__kicker">BUILDS &amp; IDEAS</span>
                  <span className="dlab-course-card__corner">
                    {projectsSummary.total} TRACKED
                  </span>
                  <span className="dlab-course-card__monogram dlab-course-card__monogram--concept">
                    Projects
                  </span>
                </div>
                <div className="dlab-course-card__body">
                  <div className="dlab-course-card__title">Projects</div>
                  <div className="dlab-course-card__meta">
                    {projectsSummary.active} active · {projectsSummary.done} done
                  </div>
                  <div className="dlab-course-card__desc">
                    Personal builds, milestones, links, and active ideas
                  </div>
                </div>
              </button>
            </div>
          </section>
        )
      }

      return (
        <section className="dlab-module-page">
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
                  {personalView === 'notes' && 'Notes & Wishlist'}
                  {personalView === 'habits' && 'Habits'}
                  {personalView === 'finances' && 'Finances'}
                  {personalView === 'workouts' && 'Workouts'}
                  {personalView === 'projects' && 'Projects'}
                </h1>
                <p className="dlab-page-sub">
                  {personalView === 'notes' &&
                    'Borderless notes and personal wishlist synced to local disk.'}
                  {personalView === 'habits' &&
                    `Week ${weekKey} · ${weeklyHabitsPct}% scheduled completion`}
                  {personalView === 'finances' &&
                    `${financesSummary.currency} ledger · ${financesFile.data.transactions.length} entries synced to disk`}
                  {personalView === 'workouts' &&
                    `${workoutsThisMonthCount} sessions this month · ${workoutsFile.data.splits.length} training splits`}
                  {personalView === 'projects' &&
                    `${projectsSummary.active} active · ${projectsSummary.total} tracked`}
                </p>
              </div>
            </header>
          </div>

          {personalView === 'notes' && (
            <div className="dlab-personal-layout">
              <article className="dlab-surface-card dlab-personal-notes">
                <div className="dlab-surface-card__head">
                  <h2 className="dlab-surface-card__title">Quick Notes</h2>
                  <span className="dlab-mono-label">
                    {quickNotes.data.trim() ? `${quickNotes.data.length} chars` : 'Synced to disk'}
                  </span>
                </div>
                <textarea
                  className="dlab-notes-area dlab-notes-area--tall"
                  placeholder="Write freely — thoughts, reminders, rough fragments. Everything persists directly to quick-notes.md…"
                  value={quickNotes.data}
                  onChange={(e) => quickNotes.update(e.target.value)}
                />
              </article>

              <div className="dlab-personal-side">
                <article className="dlab-surface-card">
                  <div className="dlab-surface-card__head">
                    <h2 className="dlab-surface-card__title">Wishlist</h2>
                    <div className="dlab-card-head-right">
                      <span className="dlab-mono-label">
                        {wishlistPendingTotal > 0
                          ? `${wishlistPendingTotal.toFixed(2)} ${financesSummary.currency} pending`
                          : `${sortedWishlist.length} items`}
                      </span>
                      {(sortedWishlist.length > 0 || wishlistEditMode) && (
                        <button
                          type="button"
                          className={`dlab-edit-toggle${wishlistEditMode ? ' is-active' : ''}`}
                          onClick={() => setWishlistEditMode((v) => !v)}
                          aria-pressed={wishlistEditMode}
                        >
                          {wishlistEditMode ? 'Done' : 'Edit'}
                        </button>
                      )}
                    </div>
                  </div>

                  {wishlistEditMode && sortedWishlist.length > 0 && (
                    <p className="dlab-edit-helper">
                      EDITING WISHLIST · RENAME, PRICE, PRIORITY, OR REMOVE
                    </p>
                  )}

                  <div className="dlab-task-list">
                    {sortedWishlist.length === 0 ? (
                      <p className="dlab-muted-line">No wishlist items recorded.</p>
                    ) : (
                      sortedWishlist.map((item) =>
                        wishlistEditMode ? (
                          <div key={item.id} className="dlab-task-item is-editing">
                            <InlineDraftInput
                              value={item.name}
                              className="dlab-inline-input"
                              ariaLabel={`Rename wishlist item ${item.name}`}
                              placeholder="Item name…"
                              onCommit={(name) => handleUpdateWishlist(item.id, { name })}
                            />
                            <button
                              type="button"
                              className="dlab-pill-toggle"
                              onClick={() =>
                                handleUpdateWishlist(item.id, {
                                  priority: nextPriority(item.priority),
                                })
                              }
                              title="Cycle priority"
                            >
                              {item.priority.toUpperCase()}
                            </button>
                            <InlineDraftInput
                              value={item.price !== null ? item.price.toFixed(2) : ''}
                              allowEmpty={true}
                              className="dlab-inline-input dlab-wl-price-input"
                              ariaLabel={`Price for ${item.name}`}
                              inputMode="decimal"
                              placeholder={financesSummary.currency}
                              validate={(raw) => parseWishlistPrice(raw).valid}
                              onCommit={(raw) => {
                                const parsed = parseWishlistPrice(raw)
                                if (parsed.valid) {
                                  handleUpdateWishlist(item.id, { price: parsed.value })
                                }
                              }}
                            />
                            <button
                              type="button"
                              className="dlab-habit-del-btn"
                              onClick={() => handleDeleteWishlist(item.id)}
                              aria-label={`Delete ${item.name}`}
                              title={`Delete ${item.name}`}
                            >
                              ×
                            </button>
                          </div>
                        ) : (
                          <div
                            key={item.id}
                            className={`dlab-task-item${item.bought ? ' is-done' : ''}`}
                          >
                            <button
                              type="button"
                              className="dlab-task-item__toggle"
                              onClick={() => handleToggleWishlist(item.id)}
                            >
                              <span className="dlab-check" aria-hidden="true">
                                {item.bought ? '✓' : ''}
                              </span>
                              <span className="dlab-wl-name">{item.name}</span>
                            </button>
                            <span className="dlab-wl-prio">{item.priority.toUpperCase()}</span>
                            <span className="dlab-wl-price">
                              {item.price !== null
                                ? `${item.price.toFixed(2)} ${financesSummary.currency}`
                                : '—'}
                            </span>
                          </div>
                        ),
                      )
                    )}
                  </div>

                  <QuietWishlistAdder
                    currency={financesSummary.currency}
                    onAdd={handleAddWishlist}
                  />
                </article>

                <article className="dlab-surface-card dlab-slot-placeholder">
                  <div className="dlab-surface-card__head">
                    <h2 className="dlab-surface-card__title">Personal Log</h2>
                    <span className="dlab-mono-label">OPEN SLOT</span>
                  </div>
                  <p className="dlab-muted-line">
                    Quiet space reserved for future personal records and reflections.
                  </p>
                </article>
              </div>
            </div>
          )}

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
            <FinancesBentoView
              currency={financesSummary.currency}
              balance={financesSummary.balance}
              income={financesSummary.income}
              expense={financesSummary.expense}
              transactions={financesFile.data.transactions}
              onAddFinance={handleAddFinance}
              onUpdateFinance={handleUpdateFinance}
              onDeleteFinance={handleDeleteFinance}
              onChangeCurrency={handleChangeCurrency}
            />
          )}

          {personalView === 'workouts' && (
            <WorkoutsBentoView
              workoutsFile={workoutsFile.data}
              now={now}
              onAddSplit={handleAddSplit}
              onUpdateSplit={handleUpdateSplit}
              onDeleteSplit={handleDeleteSplit}
              onAddSession={handleAddSession}
              onUpdateSession={handleUpdateSession}
              onDeleteSession={handleDeleteSession}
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
    return (
      <section className="dlab-module-page">
        <header className="dlab-page-head">
          <div>
            <h1 className="dlab-page-title">Practice</h1>
          </div>
          <span className="dlab-mono-label">
            Typing · Zetamac · Chess Dojo · Timed Practice · Whiteboard
          </span>
        </header>

        <div className="dlab-cal-viewbar dlab-practice-tabbar" role="tablist" aria-label="Practice lab">
          <button
            type="button"
            role="tab"
            aria-selected={practiceTab === 'typing'}
            className={`dlab-filter-btn${practiceTab === 'typing' ? ' is-active' : ''}`}
            onClick={() => setPracticeTab('typing')}
          >
            Typing Lab
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={practiceTab === 'zetamac'}
            className={`dlab-filter-btn${practiceTab === 'zetamac' ? ' is-active' : ''}`}
            onClick={() => setPracticeTab('zetamac')}
          >
            Zetamac
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={practiceTab === 'chess'}
            className={`dlab-filter-btn${practiceTab === 'chess' ? ' is-active' : ''}`}
            onClick={() => setPracticeTab('chess')}
          >
            Chess Dojo
          </button>
          <span className="dlab-practice-divider" aria-hidden="true" />
          <button
            type="button"
            role="tab"
            aria-selected={practiceTab === 'timed'}
            className={`dlab-filter-btn${practiceTab === 'timed' ? ' is-active' : ''}`}
            onClick={() => setPracticeTab('timed')}
          >
            Timed Practice
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={practiceTab === 'whiteboard'}
            className={`dlab-filter-btn${practiceTab === 'whiteboard' ? ' is-active' : ''}`}
            onClick={() => setPracticeTab('whiteboard')}
          >
            Whiteboard Lab
          </button>
        </div>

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

        {practiceTab === 'chess' && (
          <ChessDojoView
            gamification={gamification}
            dojoFile={chessDojoFile}
            onSessionReward={(msg) =>
              showSyncToast(msg, 'Stats →', () => openStatsSubView('mental'))
            }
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
      </section>
    )
  }

  return (
    <div className="dlab-root">
      {/* ── Top Expanding Dock (64px) ─────────────────────────────────────────────────────── */}
      <div className="dlab-shell">
        <header className="dlab-topbar">
          <button
            type="button"
            className="dlab-brand-btn"
            onClick={() => openSection('home')}
            aria-label="Daily OS home"
            title="Daily OS"
          >
            <BrandEmblem />
            <span className="dlab-brand__name">Daily OS</span>
          </button>

          <div className="dlab-topbar__dock">
            <ExpandableDock
              activeModule={activeModule}
              onSelect={(id) => openSection(id)}
            />
          </div>

          <div className="dlab-topbar__right">
            <TopbarTimerWidget />
            <span className="dlab-clock">
              {clockStr} · {dateShortStr}
            </span>
            {cloudMode && (
              <button
                type="button"
                className="dlab-signout-btn"
                onClick={() => void getSupabaseClient()?.auth.signOut()}
              >
                Sign out
              </button>
            )}
          </div>
        </header>

        <main className="dlab-main">
          {section === 'home' ? (
            <div className="dlab-home">
              <section className="dlab-hero">
                <div className="dlab-hero__copy">
                  <h1 className="dlab-hero-phrase">{phrase}</h1>
                </div>
                <div className="dlab-hero__art" aria-hidden="true">
                  <img
                    src={heroVariant === 'hands' ? heroHandsUrl : heroOrbUrl}
                    alt=""
                    className={`dlab-hero-img${heroVariant === 'orb' ? ' is-orb' : ' is-hands'}`}
                  />
                </div>
                <div className="dlab-hero-art-switch" role="group" aria-label="Quote and artwork">
                  <button
                    type="button"
                    className="dlab-art-toggle"
                    onClick={() => setPhrase((prev) => pickRandomPhrase(prev))}
                    aria-label="Cycle quote"
                    title="New phrase"
                  >
                    ↻
                  </button>
                  <span className="dlab-art-sep" aria-hidden="true">
                    |
                  </span>
                  <button
                    type="button"
                    className={`dlab-art-toggle${heroVariant === 'hands' ? ' is-active' : ''}`}
                    onClick={() => setHeroVariant('hands')}
                  >
                    I
                  </button>
                  <span className="dlab-art-sep" aria-hidden="true">
                    |
                  </span>
                  <button
                    type="button"
                    className={`dlab-art-toggle${heroVariant === 'orb' ? ' is-active' : ''}`}
                    onClick={() => setHeroVariant('orb')}
                  >
                    II
                  </button>
                </div>
              </section>

              <div className="dlab-day-hairline" aria-hidden="true">
                <div
                  className="dlab-day-hairline__fill"
                  style={{ width: `${dayProgressPct.toFixed(2)}%` }}
                />
              </div>

              <nav className="dlab-home-pillars" aria-label="Modules">
                {DOCK_MODULES.map((mod, idx) => (
                  <button
                    key={mod.id}
                    type="button"
                    className="dlab-pillar-link"
                    onClick={() => openSection(mod.id)}
                  >
                    <span className="dlab-pillar-index">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="dlab-pillar-label">{mod.label}</span>
                  </button>
                ))}
              </nav>

              <p className="dlab-home-whisper">1–5 to open · esc to return</p>

              <div className="dlab-home-breath" aria-hidden="true" />
            </div>
          ) : (
            <div className="dlab-module-shell">
              {!(
                (section === 'study' && (studyInSubview || Boolean(activeReaderLessonId))) ||
                (section === 'personal' && personalView !== 'root')
              ) && (
                <button
                  type="button"
                  className="dlab-back-home-btn"
                  onClick={() => openSection('home')}
                >
                  ← Back
                </button>
              )}
              {renderModuleContent()}
            </div>
          )}
        </main>
      </div>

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
