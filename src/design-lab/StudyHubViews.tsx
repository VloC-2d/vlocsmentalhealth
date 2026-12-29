import { useEffect, useMemo, useRef, useState } from 'react'
import { DesktopOnlyCard, useIsMobile } from '../components/ModalPortal'
import { SmoothCollapse, useTabGlide } from '../components/MotionPrimitives'
import { fetchLessonDetail } from '../lib/api'
import { todayISO, uid } from '../lib/dates'
import { useDiskFile } from '../lib/useDiskFile'
import { MathText } from '../learning/renderers/MathText'
import { getGradeTrafficTone } from '../gamification/academicEngine'
import type { UseGamificationReturn } from '../gamification/useGamification'
import type {
  CalendarEvent,
  CurriculumLessonRow,
  CurriculumResponse,
  CurriculumTrack,
  CustomOlympiadsFile,
  LearningErrorEntry,
  LearningProgressFile,
  LessonDetailResponse,
  PauExercisesFile,
  ScheduleFile,
  StudyNotesFile,
  SubjectNotesFile,
  Task,
  TrackId,
} from '../types'
import { LessonReaderView } from './LessonReaderView'
import { OlympiadsView } from './OlympiadsView'
import { StudyNotesView, SubjectClassNotesPanel } from './StudyNotesView'
import { PauExercisesPanel } from './pau/PauExercisesPanel'
import { hasLabTab, pauSubjectToAcademicSlug, resolvePauSubjectKey } from './pau/pauHelpers'
import { DihedralLabView } from './dihedral/DihedralLabView'
import { PhysicsLabView } from './physics-lab/PhysicsLabView'
import studyIoaiImg from './assets/study-ioai.jpg'
import studyClassImg from './assets/study-class.jpg'
import studyIndependentImg from './assets/study-independent.jpg'
import { BASE_ELECTRONICS_UNITS } from './electronics/curriculum'
import { ElectronicsCourseView } from './electronics/ElectronicsCourseView'
import type { ElectronicsCourseFile } from './electronics/types'
import './study-hub.css'

const EMPTY_PAU_EXERCISES: PauExercisesFile = { exercises: [] }
const EMPTY_STUDY_NOTES: StudyNotesFile = { notes: [] }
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

export type StudyView = 'root' | 'ioai' | 'class' | 'notes' | 'independent'
type IoaiViewMode = 'order' | 'track' | 'reviews' | 'errors'
type IndependentSpaceId = 'electronics' | 'reading' | 'languages' | 'custom'

export interface ClassSubjectInfo {
  name: string
  weeklySlots: number
  occurrences: Array<{ day: string; start: string; end: string }>
}

interface StudyHubViewsProps {
  curriculum: CurriculumResponse | null
  readyLessonIds: Set<string>
  completedIds: Set<string>
  activeLessonId: string | null
  nextLesson: CurriculumLessonRow | null
  schedule: ScheduleFile
  calendarEvents: CalendarEvent[]
  progress: LearningProgressFile
  onUpdateProgress: (updater: (prev: LearningProgressFile) => LearningProgressFile) => void
  initialView?: StudyView
  initialLessonId?: string | null
  onLessonChange?: (id: string | null) => void
  onStudyDepthChange?: (inSubview: boolean) => void
  tasks?: Task[]
  gamification?: UseGamificationReturn
  onStatsRouted?: (msg: string, targetTab: 'academic') => void
  onOpenWhiteboard?: () => void
  studyNotesFile?: StudyNotesFile
  onUpdateStudyNotes?: (updater: (prev: StudyNotesFile) => StudyNotesFile) => void
  customOlympiadsFile?: CustomOlympiadsFile
  onUpdateCustomOlympiads?: (updater: (prev: CustomOlympiadsFile) => CustomOlympiadsFile) => void
  classSubjectsList?: string[]
  electronicsCourseFile?: ElectronicsCourseFile
  onUpdateElectronicsCourse?: (updater: (prev: ElectronicsCourseFile) => ElectronicsCourseFile) => void
  resetNonce?: number
}

interface IoaiPhaseDef {
  number: string
  title: string
  summary: string
  ids: readonly string[]
}

const IOAI_DEPENDENCY_ORDER: readonly TrackId[] = [
  'B',
  'A',
  'C',
  'D',
  'E',
  'F',
  'G',
  'J',
  'I',
  'H',
]

const TRACK_FILTER_ORDER: readonly ('ALL' | TrackId)[] = [
  'ALL',
  'B',
  'A',
  'C',
  'D',
  'E',
  'F',
  'G',
  'J',
  'I',
  'H',
]

const TRACK_FALLBACK_TITLES: Record<TrackId, string> = {
  A: 'Math foundations',
  B: 'Python for data',
  C: 'Classical ML',
  D: 'Deep learning',
  E: 'Computer vision',
  F: 'NLP and sequences',
  G: 'Advanced generative and multimodal',
  H: 'Contest skills',
  I: 'Reinforcement learning',
  J: 'Audio',
}

/**
 * Eight sequential dependency phases matching IOAI_PLAN.md (lines 30-38).
 */
const IOAI_PHASES: readonly IoaiPhaseDef[] = [
  {
    number: '01',
    title: 'Tools & First Math',
    summary: 'B1 → A1 → B2 → A2 → A3 → B3–B5 → A4 → B6–B9',
    ids: ['B1', 'A1', 'B2', 'A2', 'A3', 'B3', 'B4', 'B5', 'A4', 'B6', 'B7', 'B8', 'B9'],
  },
  {
    number: '02',
    title: 'Calculus',
    summary: 'A5–A9',
    ids: ['A5', 'A6', 'A7', 'A8', 'A9'],
  },
  {
    number: '03',
    title: 'Probability & Statistics',
    summary: 'A10–A13',
    ids: ['A10', 'A11', 'A12', 'A13'],
  },
  {
    number: '04',
    title: 'Classical ML',
    summary: 'C1–C8 → A14 → C9–C17',
    ids: [
      'C1',
      'C2',
      'C3',
      'C4',
      'C5',
      'C6',
      'C7',
      'C8',
      'A14',
      'C9',
      'C10',
      'C11',
      'C12',
      'C13',
      'C14',
      'C15',
      'C16',
      'C17',
    ],
  },
  {
    number: '05',
    title: 'Deep Learning',
    summary: 'D1–D8',
    ids: ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8'],
  },
  {
    number: '06',
    title: 'Vision & Language',
    summary: 'E1–E4, F1–F6, E5–E7, F7–F11',
    ids: [
      'E1',
      'E2',
      'E3',
      'E4',
      'F1',
      'F2',
      'F3',
      'F4',
      'F5',
      'F6',
      'E5',
      'E6',
      'E7',
      'F7',
      'F8',
      'F9',
      'F10',
      'F11',
    ],
  },
  {
    number: '07',
    title: 'Advanced, Audio & RL',
    summary: 'G1–G3, J1–J2, I1–I7',
    ids: ['G1', 'G2', 'G3', 'J1', 'J2', 'I1', 'I2', 'I3', 'I4', 'I5', 'I6', 'I7'],
  },
  {
    number: '08',
    title: 'Contest Craft',
    summary: 'H1–H3',
    ids: ['H1', 'H2', 'H3'],
  },
]

const NON_SUBJECT_LABELS = new Set([
  'break',
  'free',
  'recess',
  'lunch',
  'none',
  '—',
  '-',
])

const INDEPENDENT_SPACES: ReadonlyArray<{
  id: IndependentSpaceId
  code: string
  title: string
  subtitle: string
  scope: string
  description: string
}> = [
  {
    id: 'reading',
    code: 'RD',
    title: 'Technical Reading',
    subtitle: 'Papers, textbooks & mathematical monographs',
    scope: 'Papers & Books',
    description:
      'Reserved space for foundational ML papers, textbook chapters, and standalone mathematical monographs.',
  },
  {
    id: 'languages',
    code: 'LN',
    title: 'Languages',
    subtitle: 'Vocabulary decks, immersion & speaking logs',
    scope: 'Fluency',
    description:
      'Clean container for language study, active immersion logs, and speaking milestones.',
  },
  {
    id: 'custom',
    code: 'CS',
    title: 'Custom Syllabi',
    subtitle: 'Self-designed tracks & personal research',
    scope: 'Custom Tracks',
    description:
      'Flexible hub for self-designed study tracks, olympiad side quests, and personal research.',
  },
]

function isNonSubject(label: string | null | undefined): boolean {
  if (!label) return true
  const trimmed = label.trim()
  if (!trimmed) return true
  return NON_SUBJECT_LABELS.has(trimmed.toLowerCase())
}

function deriveClassSubjects(schedule: ScheduleFile): ClassSubjectInfo[] {
  const occurrencesMap = new Map<
    string,
    Array<{ day: string; start: string; end: string }>
  >()
  const orderedNames: string[] = []
  const seen = new Set<string>()

  for (const name of Object.keys(schedule.subjects)) {
    if (!isNonSubject(name) && !seen.has(name)) {
      seen.add(name)
      orderedNames.push(name)
      occurrencesMap.set(name, [])
    }
  }

  schedule.grid.forEach((row, slotIdx) => {
    const slot = schedule.slots[slotIdx]
    if (!slot || slot.label) return
    row.forEach((cell, dayIdx) => {
      if (!cell || isNonSubject(cell)) return
      if (!seen.has(cell)) {
        seen.add(cell)
        orderedNames.push(cell)
        occurrencesMap.set(cell, [])
      }
      const dayName = schedule.days[dayIdx] ?? `Day ${dayIdx + 1}`
      occurrencesMap.get(cell)?.push({
        day: dayName,
        start: slot.start,
        end: slot.end,
      })
    })
  })

  return orderedNames.map((name) => {
    const occurrences = occurrencesMap.get(name) ?? []
    return {
      name,
      weeklySlots: occurrences.length,
      occurrences,
    }
  })
}

function getSubjectDotColor(raw: string): string {
  const s = raw.toLowerCase()
  if (/math|matem|calc|algebr|integr|deriv/.test(s)) return 'var(--subj-math-border)'
  if (/phys|f[ií]sic|optic|wave|mec[aá]n/.test(s)) return 'var(--subj-physics-border)'
  if (/chem|qu[ií]mic/.test(s)) return 'var(--subj-chemistry-border)'
  if (/leng|span|castell|literat|sintax/.test(s)) return 'var(--subj-language-border)'
  if (/engl|ingl/.test(s)) return 'var(--subj-english-border)'
  if (/esp[aã]n|spain|historia de esp|history/.test(s)) return 'var(--subj-history-border)'
  if (/filo|phil|kant|plat|aristot/.test(s)) return 'var(--subj-philosophy-border)'
  if (/dibu|draw|di[eé]dr|axonom|tangenc/.test(s)) return 'var(--subj-drawing-border)'
  if (/info|comp|digit|tic|prog/.test(s)) return 'var(--subj-computing-border)'
  return 'var(--subj-general-border)'
}

function formatShortExamDate(isoDate: string): string {
  const parts = isoDate.split('-')
  if (parts.length !== 3) return isoDate
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const monthIdx = Number(parts[1]) - 1
  const day = Number(parts[2])
  if (!Number.isFinite(monthIdx) || monthIdx < 0 || monthIdx > 11 || !Number.isFinite(day)) {
    return isoDate
  }
  return `${months[monthIdx]} ${day}`
}

const STUDY_TABS: ReadonlyArray<{ id: StudyView; label: string }> = [
  { id: 'root', label: 'Overview' },
  { id: 'class', label: 'Class' },
  { id: 'ioai', label: 'Olympiads' },
  { id: 'notes', label: 'Notes' },
  { id: 'independent', label: 'Independent' },
]

const MOBILE_STUDY_TABS: ReadonlyArray<{ id: StudyView; label: string }> = [
  { id: 'notes', label: 'Notes' },
  { id: 'class', label: 'Class' },
  { id: 'ioai', label: 'IOAI' },
]

function StudyHeader({
  activeView,
  subtitle,
  isMobile = false,
  onSelectView,
}: {
  activeView: StudyView
  subtitle: string
  isMobile?: boolean
  onSelectView: (next: StudyView) => void
}) {
  const tabsRef = useRef<HTMLElement>(null)
  const visibleTabs = isMobile ? MOBILE_STUDY_TABS : STUDY_TABS
  const tabGlide = useTabGlide(tabsRef, `${isMobile ? 'm' : 'd'}:${activeView}`)

  return (
    <header className="study-hub__header">
      <div className="study-hub__header-top">
        <div>
          <h1 className="study-hub__title">Study</h1>
          <p className="study-hub__subtitle">{subtitle}</p>
        </div>
      </div>
      <nav
        ref={tabsRef}
        className="study-hub__tabs dos-tab-track"
        role="tablist"
        aria-label="Study sections"
      >
        {visibleTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeView === tab.id}
            data-tab-active={activeView === tab.id ? 'true' : undefined}
            className={`study-hub__tab${activeView === tab.id ? ' is-active' : ''}`}
            onClick={() => onSelectView(tab.id)}
          >
            {tab.label}
          </button>
        ))}
        <span
          className="dos-tab-indicator dos-tab-indicator--underline"
          aria-hidden="true"
          style={{
            transform: `translate3d(${tabGlide.x}px, 0, 0) scaleX(${tabGlide.width})`,
            opacity: tabGlide.ready ? 1 : 0,
          }}
        />
      </nav>
    </header>
  )
}

function categoryLabel(code: CurriculumLessonRow['category']): string {
  switch (code) {
    case 'T':
      return 'Theory'
    case 'P':
      return 'Practice'
    case 'B':
      return 'Theory + Practice'
    case 'M':
      return 'Math'
    case 'H':
      return 'Contest'
  }
}

function matchingExamsForSubject(
  subjectName: string,
  calendarEvents: CalendarEvent[],
): CalendarEvent[] {
  const lowerSubj = subjectName.toLowerCase()
  return calendarEvents.filter(
    (ev) =>
      ev.kind === 'exam' &&
      (ev.title.toLowerCase().includes(lowerSubj) ||
        lowerSubj.includes(ev.title.toLowerCase())),
  )
}

function getWeekdayOrder(day: string): number {
  const normalized = day
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  if (normalized.startsWith('mon') || normalized.startsWith('lun')) return 0
  if (normalized.startsWith('tue') || normalized.startsWith('mar')) return 1
  if (normalized.startsWith('wed') || normalized.startsWith('mie')) return 2
  if (normalized.startsWith('thu') || normalized.startsWith('jue')) return 3
  if (normalized.startsWith('fri') || normalized.startsWith('vie')) return 4
  if (normalized.startsWith('sat') || normalized.startsWith('sab')) return 5
  if (normalized.startsWith('sun') || normalized.startsWith('dom')) return 6
  return 99
}

function sortOccurrencesChronologically(
  occurrences: Array<{ day: string; start: string; end: string }>,
): Array<{ day: string; start: string; end: string }> {
  return [...occurrences].sort((a, b) => {
    const dayDiff = getWeekdayOrder(a.day) - getWeekdayOrder(b.day)
    if (dayDiff !== 0) return dayDiff
    return a.start.localeCompare(b.start)
  })
}

function stripBackticks(text: string): string {
  return text.replace(/`/g, '')
}

/* ── Compact UI Icons for Study Overview Pillar Badges ──────────────────────────────────── */

function IoaiBadgeIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="6" cy="12" r="2.2" />
      <circle cx="18" cy="6" r="2.2" />
      <circle cx="18" cy="18" r="2.2" />
      <line x1="8" y1="11" x2="16" y2="7" />
      <line x1="8" y1="13" x2="16" y2="17" />
    </svg>
  )
}

function ClassBadgeIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
    </svg>
  )
}

function IndependentBadgeIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
    </svg>
  )
}

function IoaiHeroNeuralCurve() {
  return (
    <svg
      className="ioai-hero__bg-art"
      viewBox="0 0 420 180"
      preserveAspectRatio="xMaxYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="heroCurveFade" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="var(--bg-surface)" stopOpacity="1" />
          <stop offset="45%" stopColor="var(--accent)" stopOpacity="0.45" />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.18" />
        </linearGradient>
      </defs>
      <path
        d="M 20 148 C 110 140, 142 54, 232 76 C 308 94, 344 26, 424 38"
        fill="none"
        stroke="url(#heroCurveFade)"
        strokeWidth="1.8"
      />
      <path
        d="M 60 162 C 154 102, 212 138, 286 82 C 338 42, 378 72, 424 62"
        fill="none"
        stroke="var(--border-strong)"
        strokeWidth="1.1"
      />
      <g fill="var(--accent)">
        <circle cx="232" cy="76" r="4" fillOpacity="0.6" />
        <circle cx="232" cy="76" r="9" fill="none" stroke="var(--accent)" strokeOpacity="0.22" strokeWidth="1" />
        <circle cx="328" cy="48" r="3.2" fillOpacity="0.45" />
        <circle cx="286" cy="82" r="2.8" fillOpacity="0.35" />
      </g>
    </svg>
  )
}

function SearchIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <line x1="20" y1="20" x2="16.2" y2="16.2" />
    </svg>
  )
}

/* ── Shared IOAI Controls & Collapsible Accordions ──────────────────────────────────────── */

function IoaiSegmentedBar({
  mode,
  dueCount,
  errorCount,
  searchQuery,
  onSelectMode,
  onChangeSearch,
}: {
  mode: IoaiViewMode
  dueCount: number
  errorCount: number
  searchQuery: string
  onSelectMode: (next: IoaiViewMode) => void
  onChangeSearch: (next: string) => void
}) {
  const segRef = useRef<HTMLDivElement>(null)
  const segGlide = useTabGlide(segRef, mode)
  const [searchOpen, setSearchOpen] = useState(Boolean(searchQuery))
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (searchOpen) {
      inputRef.current?.focus()
    }
  }, [searchOpen])

  const tabs: ReadonlyArray<{ id: IoaiViewMode; label: string }> = [
    { id: 'order', label: 'Order' },
    { id: 'track', label: 'By Track' },
    { id: 'reviews', label: dueCount > 0 ? `Review (${dueCount})` : 'Review' },
    { id: 'errors', label: errorCount > 0 ? `Errors (${errorCount})` : 'Errors' },
  ]

  return (
    <div className="ioai-topbar__controls">
      <div
        ref={segRef}
        className="ioai-segmented"
        role="tablist"
        aria-label="IOAI view mode"
      >
        <span
          className="ioai-segmented__pill"
          aria-hidden="true"
          style={{
            transform: `translate3d(${segGlide.x}px, 0, 0)`,
            width: `${segGlide.width}px`,
            opacity: segGlide.ready ? 1 : 0,
          }}
        />
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={mode === tab.id}
            data-tab-active={mode === tab.id ? 'true' : undefined}
            className={`ioai-segmented__btn${mode === tab.id ? ' is-active' : ''}`}
            onClick={() => onSelectMode(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {(mode === 'order' || mode === 'track') && (
        <div className={`ioai-search${searchOpen ? ' is-open' : ''}`}>
          <button
            type="button"
            className="ioai-search__btn"
            aria-label={searchOpen ? 'Focus search' : 'Search curriculum'}
            onClick={() => setSearchOpen((prev) => (prev && !searchQuery ? false : true))}
          >
            <SearchIcon />
          </button>
          {searchOpen && (
            <input
              ref={inputRef}
              type="search"
              className="ioai-search__input"
              placeholder="Search ID, title, track…"
              value={searchQuery}
              onChange={(e) => onChangeSearch(e.target.value)}
              onBlur={() => {
                if (!searchQuery.trim()) setSearchOpen(false)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  onChangeSearch('')
                  setSearchOpen(false)
                }
              }}
              aria-label="Search IOAI curriculum"
            />
          )}
        </div>
      )}
    </div>
  )
}

function IoaiModuleAccordion({
  title,
  lessons,
  totalCount,
  doneCount,
  readyLessonIds,
  completedIds,
  currentHighlightId,
  defaultOpen,
  forceExpandOutline,
  onSelectLesson,
}: {
  title: string
  lessons: CurriculumLessonRow[]
  totalCount: number
  doneCount: number
  readyLessonIds: Set<string>
  completedIds: Set<string>
  currentHighlightId: string | null
  defaultOpen: boolean
  forceExpandOutline: boolean
  onSelectLesson: (id: string) => void
}) {
  const [open, setOpen] = useState(defaultOpen)
  const [outlineOpen, setOutlineOpen] = useState(false)

  useEffect(() => {
    if (forceExpandOutline) {
      setOpen(true)
    }
  }, [forceExpandOutline])

  const readyOrDone = useMemo(
    () => lessons.filter((l) => readyLessonIds.has(l.id) || completedIds.has(l.id)),
    [lessons, readyLessonIds, completedIds],
  )
  const outlineOnly = useMemo(
    () => lessons.filter((l) => !readyLessonIds.has(l.id) && !completedIds.has(l.id)),
    [lessons, readyLessonIds, completedIds],
  )
  const readyCount = lessons.filter((l) => readyLessonIds.has(l.id)).length
  const showOutline = forceExpandOutline || outlineOpen || readyOrDone.length === 0

  const renderRow = (lesson: CurriculumLessonRow, isOutline: boolean) => {
    const isDone = completedIds.has(lesson.id)
    const isReady = readyLessonIds.has(lesson.id)
    const isCurrent = currentHighlightId === lesson.id
    return (
      <button
        key={lesson.id}
        type="button"
        className={`ioai-row${isDone ? ' is-done' : isReady ? ' is-ready' : ' is-outline'}`}
        onClick={() => onSelectLesson(lesson.id)}
      >
        <span className="ioai-row__left">
          <span className="ioai-row__dot" aria-hidden="true" />
          <span className="ioai-row__id">{lesson.id}</span>
          <span className="ioai-row__title">{stripBackticks(lesson.title)}</span>
        </span>
        <span className="ioai-row__right">
          {isDone ? (
            <span>Done</span>
          ) : isCurrent ? (
            <span>Next</span>
          ) : isOutline ? (
            <span>Outline</span>
          ) : (
            <span>{categoryLabel(lesson.category)}</span>
          )}
          {isReady && (
            <span className="ioai-row__arrow" aria-hidden="true">
              →
            </span>
          )}
        </span>
      </button>
    )
  }

  return (
    <section className="ioai-accordion">
      <button
        type="button"
        className="ioai-accordion__head"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="ioai-accordion__left">
          <h2 className="ioai-accordion__title">{title}</h2>
        </span>
        <span className="ioai-accordion__right">
          {readyCount > 0 && (
            <span className="ioai-accordion__ready">
              <span className="ioai-accordion__dot" aria-hidden="true" />
              {readyCount} ready
            </span>
          )}
          <span>
            {doneCount} / {totalCount}
          </span>
          <span className={`ioai-accordion__chev${open ? ' is-open' : ''}`} aria-hidden="true">
            ▾
          </span>
        </span>
      </button>

      <SmoothCollapse open={open}>
        <div className="ioai-accordion__body">
          {readyOrDone.map((lesson) => renderRow(lesson, false))}

          {outlineOnly.length > 0 && readyOrDone.length > 0 && (
            <>
              <SmoothCollapse open={showOutline}>
                <div>{outlineOnly.map((lesson) => renderRow(lesson, true))}</div>
              </SmoothCollapse>
              {!forceExpandOutline && (
                <button
                  type="button"
                  className="ioai-outline-toggle"
                  aria-expanded={outlineOpen}
                  onClick={() => setOutlineOpen((v) => !v)}
                >
                  <span>
                    {outlineOpen
                      ? 'Hide upcoming outline lessons'
                      : `Show ${outlineOnly.length} upcoming outline ${outlineOnly.length === 1 ? 'lesson' : 'lessons'}`}
                  </span>
                  <span
                    className={`ioai-outline-toggle__chev${outlineOpen ? ' is-open' : ''}`}
                    aria-hidden="true"
                  >
                    ▾
                  </span>
                </button>
              )}
            </>
          )}

          {readyOrDone.length === 0 && outlineOnly.map((lesson) => renderRow(lesson, true))}
        </div>
      </SmoothCollapse>
    </section>
  )
}

function ClassSubjectDetail({
  subject,
  calendarEvents,
  subjectNotes,
  onUpdateSubjectNotes,
  studyNotesFile,
  onUpdateStudyNotes,
  allSubjects,
  pauFile,
  gamification,
  onStatsRouted,
  onOpenWhiteboard,
  initialSubTab = 'pau',
}: {
  subject: ClassSubjectInfo
  calendarEvents: CalendarEvent[]
  subjectNotes: SubjectNotesFile
  onUpdateSubjectNotes: (updater: (prev: SubjectNotesFile) => SubjectNotesFile) => void
  studyNotesFile?: StudyNotesFile
  onUpdateStudyNotes?: (updater: (prev: StudyNotesFile) => StudyNotesFile) => void
  allSubjects: string[]
  pauFile: ReturnType<typeof useDiskFile<PauExercisesFile>>
  gamification?: UseGamificationReturn
  onStatsRouted?: (msg: string, targetTab: 'academic') => void
  onOpenWhiteboard?: () => void
  initialSubTab?: 'lab' | 'pau' | 'notes'
}) {
  const isMobile = useIsMobile()
  const subjectKey = resolvePauSubjectKey(subject.name)
  const academicSlug = subjectKey ? pauSubjectToAcademicSlug(subjectKey) : ''
  const showLabTab = Boolean(subjectKey && hasLabTab(subjectKey))
  const resolvedInitialTab =
    initialSubTab === 'lab' && !showLabTab ? 'pau' : initialSubTab

  const [subTab, setSubTab] = useState<'lab' | 'pau' | 'notes'>(resolvedInitialTab)
  const [labPresetRequest, setLabPresetRequest] = useState<{
    module: string
    params: Record<string, number | string | boolean>
    nonce: number
    sourceTitle?: string
  } | null>(null)
  const presetNonceRef = useRef(0)
  const subTabsRef = useRef<HTMLDivElement>(null)
  const subTabGlide = useTabGlide(subTabsRef, `${subject.name}:${showLabTab && !isMobile}:${subTab}`)

  useEffect(() => {
    setSubTab(initialSubTab === 'lab' && !showLabTab ? 'pau' : initialSubTab)
    setLabPresetRequest(null)
  }, [subject.name, initialSubTab, showLabTab])

  const upcomingExams = useMemo(() => {
    const allExams = gamification?.state.exams ?? []
    if (!academicSlug) return []
    return allExams
      .filter((e) => !e.settledAt && e.subjectSlug === academicSlug)
      .sort((a, b) => a.examDate.localeCompare(b.examDate))
  }, [gamification?.state.exams, academicSlug])

  const matchingExams = useMemo(
    () => matchingExamsForSubject(subject.name, calendarEvents),
    [subject.name, calendarEvents],
  )

  const sortedOccurrences = useMemo(
    () => sortOccurrencesChronologically(subject.occurrences),
    [subject.occurrences],
  )

  const notesText = subjectNotes.notes[subject.name] ?? ''

  const handleNotesChange = (value: string): void => {
    onUpdateSubjectNotes((prev) => {
      const nextNotes = { ...prev.notes }
      if (value.trim()) {
        nextNotes[subject.name] = value
      } else {
        delete nextNotes[subject.name]
      }
      return { ...prev, notes: nextNotes }
    })
  }

  const handleOpenInLab = (preset: {
    module: string
    params: Record<string, number | string | boolean>
    sourceTitle?: string
  }): void => {
    presetNonceRef.current += 1
    setLabPresetRequest({
      module: preset.module,
      params: preset.params,
      nonce: presetNonceRef.current,
      sourceTitle: preset.sourceTitle,
    })
    setSubTab('lab')
  }

  return (
    <div className="dlab-class-workspace">
      <div
        ref={subTabsRef}
        className="study-subtabs dos-tab-track"
        role="tablist"
        aria-label={`${subject.name} workspace tabs`}
      >
        {showLabTab && !isMobile && (
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'lab'}
            data-tab-active={subTab === 'lab' ? 'true' : undefined}
            className={`study-subtab${subTab === 'lab' ? ' is-active' : ''}`}
            onClick={() => setSubTab('lab')}
          >
            {subjectKey === 'drawing' ? 'Lab 3D' : 'Lab'}
          </button>
        )}
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'pau'}
          data-tab-active={subTab === 'pau' ? 'true' : undefined}
          className={`study-subtab${subTab === 'pau' ? ' is-active' : ''}`}
          onClick={() => setSubTab('pau')}
        >
          PAU Exercises
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'notes'}
          data-tab-active={subTab === 'notes' ? 'true' : undefined}
          className={`study-subtab${subTab === 'notes' ? ' is-active' : ''}`}
          onClick={() => setSubTab('notes')}
        >
          Notes &amp; Schedule
        </button>
        <span
          className="dos-tab-indicator dos-tab-indicator--underline"
          aria-hidden="true"
          style={{
            transform: `translate3d(${subTabGlide.x}px, 0, 0) scaleX(${subTabGlide.width})`,
            opacity: subTabGlide.ready ? 1 : 0,
          }}
        />
      </div>

      {subTab === 'lab' && showLabTab && isMobile && (
        <DesktopOnlyCard
          title={subjectKey === 'drawing' ? 'Dihedral Studio (Lab 3D)' : 'Physics Lab'}
          onBack={() => setSubTab('pau')}
        />
      )}

      {subTab === 'lab' && showLabTab && !isMobile && subjectKey === 'physics' && (
        <PhysicsLabView
          presetRequest={labPresetRequest}
          onClearPresetBanner={() => setLabPresetRequest(null)}
        />
      )}

      {subTab === 'lab' && showLabTab && !isMobile && subjectKey === 'drawing' && (
        <DihedralLabView
          presetRequest={labPresetRequest}
          onClearPresetBanner={() => setLabPresetRequest(null)}
          onOpenWhiteboard={onOpenWhiteboard}
        />
      )}

      {subTab === 'pau' &&
        (subjectKey && gamification ? (
          <PauExercisesPanel
            subjectKey={subjectKey}
            subjectDisplayName={subject.name}
            pauFile={pauFile}
            upcomingExams={upcomingExams}
            gamification={gamification}
            onOpenInLab={showLabTab && !isMobile ? handleOpenInLab : undefined}
            onStatsRouted={onStatsRouted}
          />
        ) : subjectKey ? (
          <div className="pau-empty-card">
            <p className="pau-empty-card__title">Loading academic exam data…</p>
          </div>
        ) : (
          <div className="pau-empty-card">
            <p className="pau-empty-card__title">No PAU bank mapped for {subject.name}</p>
            <p className="pau-empty-card__sub">
              Switch to Notes &amp; Schedule to view weekly timetable slots and subject notes.
            </p>
          </div>
        ))}

      {subTab === 'notes' && (
        <div className="study-subject-notes-grid">
          <article className="study-notes-card">
            <section className="study-notes-card__section">
              <div className="study-notes-card__head">
                <h2 className="study-notes-card__title">Weekly Schedule</h2>
                <span className="study-notes-card__meta">
                  {sortedOccurrences.length} {sortedOccurrences.length === 1 ? 'slot' : 'slots'}
                </span>
              </div>
              {sortedOccurrences.length === 0 ? (
                <p className="study-notes-empty">No weekly slots assigned yet.</p>
              ) : (
                <div className="study-schedule-list">
                  {sortedOccurrences.map((occ, idx) => (
                    <div key={`${occ.day}-${occ.start}-${idx}`} className="study-schedule-row">
                      <span className="study-schedule-row__day">{occ.day}</span>
                      <span className="study-schedule-row__time">
                        {occ.start}–{occ.end}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="study-notes-card__section">
              <div className="study-notes-card__head">
                <h2 className="study-notes-card__title">Upcoming Exams</h2>
                <span className="study-notes-card__meta">
                  {matchingExams.length > 0 ? `${matchingExams.length} logged` : 'Calendar'}
                </span>
              </div>
              {matchingExams.length === 0 ? (
                <p className="study-notes-empty">
                  No exams logged for {subject.name}. Add exam dates in Planning → Calendar.
                </p>
              ) : (
                <div className="study-schedule-list">
                  {matchingExams.map((ev) => (
                    <div key={ev.id} className="study-schedule-row">
                      <span className="study-schedule-row__day">{ev.title}</span>
                      <span className="study-schedule-row__time">
                        {formatShortExamDate(ev.date)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </article>

          <article className="study-notes-card study-notes-card--editor">
            <div className="study-notes-card__head">
              <h2 className="study-notes-card__title">
                {studyNotesFile && onUpdateStudyNotes ? 'Subject Notes' : 'Quick Notes'}
              </h2>
              <span className="study-notes-card__meta">
                {studyNotesFile && onUpdateStudyNotes
                  ? 'Synced with Notes'
                  : notesText.trim()
                    ? `${notesText.length} chars saved`
                    : 'Auto-saved'}
              </span>
            </div>
            {studyNotesFile && onUpdateStudyNotes ? (
              <SubjectClassNotesPanel
                subjectName={subject.name}
                notesFile={studyNotesFile}
                onUpdateNotes={onUpdateStudyNotes}
                subjects={allSubjects}
              />
            ) : (
              <textarea
                className="study-notes-textarea"
                placeholder={`Write quick notes for ${subject.name} — formulas, syllabus outlines, reminders…`}
                value={notesText}
                onChange={(e) => handleNotesChange(e.target.value)}
              />
            )}
          </article>
        </div>
      )}
    </div>
  )
}

function IndependentSpacesGrid({
  electronicsCourse,
  onOpenElectronics,
}: {
  electronicsCourse: ElectronicsCourseFile
  onOpenElectronics: () => void
}) {
  const world1Lessons = useMemo(() => {
    const allUnits = [...BASE_ELECTRONICS_UNITS, ...(electronicsCourse.importedUnits ?? [])]
    return allUnits.filter((u) => u.world === 1).flatMap((u) => u.lessons)
  }, [electronicsCourse.importedUnits])
  const completedSet = useMemo(
    () => new Set(electronicsCourse.completedLessonIds ?? []),
    [electronicsCourse.completedLessonIds],
  )
  const w1Done = world1Lessons.filter((l) => completedSet.has(l.id)).length
  const w1Total = Math.max(12, world1Lessons.length)
  const streakCount = electronicsCourse.streak?.count ?? 0

  return (
    <div className="study-independent-grid">
      <button
        type="button"
        className="study-independent-card study-independent-card--clickable"
        onClick={onOpenElectronics}
        style={{ textAlign: 'left', cursor: 'pointer', font: 'inherit', color: 'inherit' }}
      >
        <div className="study-independent-card__head">
          <h2 className="study-independent-card__title">Electronics</h2>
          <span className="study-pillar-card__badge">Interactive course</span>
        </div>
        <p className="study-independent-card__desc">
          Learn circuits from scratch with live breadboard widgets, color-code challenges,
          glossaries, and real bench practices.
        </p>
        <div className="study-independent-card__meta">
          <span style={{ fontVariantNumeric: 'tabular-nums' }}>
            {w1Done} / {w1Total} lessons
          </span>
          <span style={{ fontVariantNumeric: 'tabular-nums' }}>⚡ {streakCount}d streak</span>
        </div>
      </button>

      {INDEPENDENT_SPACES.map((space) => (
        <article key={space.id} className="study-independent-card">
          <div className="study-independent-card__head">
            <h2 className="study-independent-card__title">{space.title}</h2>
            <span className="study-pillar-card__badge">{space.scope}</span>
          </div>
          <p className="study-independent-card__desc">{space.description}</p>
          <div className="study-independent-card__meta">
            <span>{space.subtitle}</span>
            <span>Ready</span>
          </div>
        </article>
      ))}
    </div>
  )
}

/* ── Main StudyHubViews Component ───────────────────────────────────────────────────────── */

export function StudyHubViews({
  curriculum,
  readyLessonIds,
  completedIds,
  activeLessonId,
  nextLesson,
  schedule,
  calendarEvents,
  progress,
  onUpdateProgress,
  initialView = 'root',
  initialLessonId = null,
  onLessonChange,
  onStudyDepthChange,
  tasks = [],
  gamification,
  onStatsRouted,
  onOpenWhiteboard,
  studyNotesFile,
  onUpdateStudyNotes,
  customOlympiadsFile,
  onUpdateCustomOlympiads,
  classSubjectsList,
  electronicsCourseFile,
  onUpdateElectronicsCourse,
  resetNonce,
}: StudyHubViewsProps) {
  const isMobile = useIsMobile()
  const [view, setView] = useState<StudyView>(() => {
    if (initialLessonId) return 'ioai'
    if (initialView && initialView !== 'root') return initialView
    return isMobile ? 'notes' : 'root'
  })
  const [openLessonId, setOpenLessonId] = useState<string | null>(initialLessonId)
  const [ioaiViewMode, setIoaiViewMode] = useState<IoaiViewMode>('order')
  const [selectedTrack, setSelectedTrack] = useState<'ALL' | TrackId>('ALL')
  const [ioaiSearch, setIoaiSearch] = useState('')
  const [selectedClassSubject, setSelectedClassSubject] = useState<string | null>(null)
  const [selectedClassSubTab, setSelectedClassSubTab] = useState<'lab' | 'pau' | 'notes'>('pau')
  const [selectedIndependentSpace, setSelectedIndependentSpace] =
    useState<IndependentSpaceId | null>(null)
  const [notesResetNonce, setNotesResetNonce] = useState(0)
  const [olympiadsResetNonce, setOlympiadsResetNonce] = useState(0)
  const prevResetNonceRef = useRef<number | undefined>(resetNonce)

  // Per-subject notes (dual local file / cloud document).
  const subjectNotesFile = useDiskFile<SubjectNotesFile>('subject-notes', 'json', { notes: {} })
  // PAU Canarias exercises bank stored in study/pau-exercises.json.
  const pauFile = useDiskFile<PauExercisesFile>('pau-exercises', 'json', EMPTY_PAU_EXERCISES)

  // Review Queue lazy cache + reveal toggles
  const [reviewCache, setReviewCache] = useState<Record<string, LessonDetailResponse>>({})
  const [revealedHints, setRevealedHints] = useState<Record<string, boolean>>({})
  const [revealedAnswers, setRevealedAnswers] = useState<Record<string, boolean>>({})

  // Error Log Quiet Progressive Disclosure + Edit mode
  const [errorFormOpen, setErrorFormOpen] = useState(false)
  const [errorEditMode, setErrorEditMode] = useState(false)
  const [errorLessonDraft, setErrorLessonDraft] = useState('B1')
  const [errorNoteDraft, setErrorNoteDraft] = useState('')
  const [errorDraftError, setErrorDraftError] = useState('')
  const errorInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (initialLessonId) {
      setView('ioai')
      setOpenLessonId(initialLessonId)
    } else if (initialView && initialView !== 'root') {
      setView(isMobile && initialView === 'independent' ? 'notes' : initialView)
      setOpenLessonId(null)
    } else {
      setView(isMobile ? 'notes' : 'root')
      setOpenLessonId(null)
    }
  }, [initialLessonId, initialView, isMobile])

  useEffect(() => {
    if (isMobile && !openLessonId && !initialLessonId && (view === 'root' || view === 'independent')) {
      setView('notes')
    }
  }, [isMobile, openLessonId, initialLessonId, view])

  useEffect(() => {
    if (resetNonce === prevResetNonceRef.current) return
    prevResetNonceRef.current = resetNonce
    if (resetNonce && resetNonce > 0) {
      setOpenLessonId(null)
      onLessonChange?.(null)
      setSelectedClassSubject(null)
      setSelectedIndependentSpace(null)
      setView(isMobile ? 'notes' : 'root')
      setNotesResetNonce((n) => n + 1)
      setOlympiadsResetNonce((n) => n + 1)
    }
  }, [resetNonce, onLessonChange, isMobile])

  useEffect(() => {
    if (errorFormOpen) {
      errorInputRef.current?.focus()
    }
  }, [errorFormOpen])

  const isInSubview = Boolean(openLessonId) || view !== 'root'

  useEffect(() => {
    onStudyDepthChange?.(isInSubview)
  }, [isInSubview, onStudyDepthChange])

  useEffect(() => {
    return () => {
      onStudyDepthChange?.(false)
    }
  }, [onStudyDepthChange])

  const classSubjects = useMemo(() => deriveClassSubjects(schedule), [schedule])

  const resolvedClassSubjectsList = useMemo(() => {
    if (classSubjectsList && classSubjectsList.length > 0) return classSubjectsList
    return classSubjects.map((s) => s.name)
  }, [classSubjectsList, classSubjects])

  const academicSubjectsBySlug = useMemo(() => {
    const map = new Map<string, NonNullable<UseGamificationReturn['state']['subjects']>[number]>()
    for (const s of gamification?.state.subjects ?? []) {
      map.set(s.slug, s)
    }
    return map
  }, [gamification?.state.subjects])

  const tracksMap = useMemo(() => {
    const m = new Map<TrackId, CurriculumTrack>()
    for (const t of curriculum?.tracks ?? []) {
      m.set(t.id, t)
    }
    return m
  }, [curriculum])

  const lessonById = useMemo(() => {
    const map = new Map<string, CurriculumLessonRow>()
    for (const l of curriculum?.lessons ?? []) {
      map.set(l.id, l)
    }
    return map
  }, [curriculum])

  const sortedByStudyOrder = useMemo(() => {
    const lessons = [...(curriculum?.lessons ?? [])]
    lessons.sort((a, b) => a.studyOrder - b.studyOrder || a.id.localeCompare(b.id))
    return lessons
  }, [curriculum])

  const studyOrder = useMemo(
    () => curriculum?.studyOrder ?? sortedByStudyOrder.map((l) => l.id),
    [curriculum, sortedByStudyOrder],
  )

  const readyLessons = useMemo(
    () => sortedByStudyOrder.filter((l) => readyLessonIds.has(l.id)),
    [sortedByStudyOrder, readyLessonIds],
  )

  const resolveLessonId = (rawId: string): string => {
    if (lessonById.has(rawId)) return rawId
    const upper = rawId.toUpperCase()
    if (lessonById.has(upper)) return upper
    return rawId
  }

  const openLesson = (rawId: string): void => {
    const resolved = resolveLessonId(rawId)
    const row = lessonById.get(resolved)
    setView('ioai')
    setOpenLessonId(resolved)
    onUpdateProgress((prev) => ({
      ...prev,
      currentLessonId: resolved,
      ...(row
        ? { currentLesson: { number: row.studyOrder, title: `${row.id} · ${row.title}` } }
        : {}),
    }))
    onLessonChange?.(resolved)
  }

  const closeLesson = (): void => {
    setOpenLessonId(null)
    setView('ioai')
    onLessonChange?.(null)
  }

  const totalLessons = curriculum?.totalLessons ?? 81
  const completedCount = completedIds.size
  const readyCount = readyLessonIds.size
  const ioaiPct = totalLessons > 0 ? Math.round((completedCount / totalLessons) * 100) : 0
  const currentHighlightId = nextLesson?.id ?? activeLessonId

  const today = todayISO()
  const tasksOpenToday = tasks.filter((t) => t.date === today && !t.done).length
  const tasksOverdue = tasks.filter(
    (t) => !t.done && Boolean(t.deadline) && (t.deadline as string) < today,
  ).length
  const reviewQueue = progress.reviewQueue ?? []
  const dueTodayItems = useMemo(
    () => reviewQueue.filter((item) => !item.doneAt && item.dueDate <= today),
    [reviewQueue, today],
  )
  const upcomingReviewItems = useMemo(
    () =>
      reviewQueue
        .filter((item) => !item.doneAt && item.dueDate > today)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [reviewQueue, today],
  )
  const reviewedCount = useMemo(
    () => reviewQueue.filter((item) => Boolean(item.doneAt)).length,
    [reviewQueue],
  )

  // Lazily load lesson details for reviewQueue cards when Review Queue tab is active
  useEffect(() => {
    if (view !== 'ioai' || ioaiViewMode !== 'reviews' || reviewQueue.length === 0) return
    const neededIds = Array.from(
      new Set(reviewQueue.filter((r) => !r.doneAt).map((r) => r.lessonId)),
    ).filter((id) => !reviewCache[id] && readyLessonIds.has(id))

    if (neededIds.length === 0) return
    let cancelled = false
    Promise.allSettled(neededIds.map((id) => fetchLessonDetail(id))).then((results) => {
      if (cancelled) return
      setReviewCache((prev) => {
        const next = { ...prev }
        results.forEach((res, idx) => {
          const id = neededIds[idx]
          if (res.status === 'fulfilled' && id) {
            next[id] = res.value
          }
        })
        return next
      })
    })
    return () => {
      cancelled = true
    }
  }, [view, ioaiViewMode, reviewQueue, reviewCache, readyLessonIds])

  const handleMarkReviewed = (reviewItemId: string): void => {
    const doneAt = new Date().toISOString()
    onUpdateProgress((prev) => ({
      ...prev,
      reviewQueue: (prev.reviewQueue ?? []).map((item) =>
        item.id === reviewItemId ? { ...item, doneAt } : item,
      ),
    }))
  }

  const handleAddError = (): void => {
    const trimmed = errorNoteDraft.trim()
    if (!trimmed) {
      setErrorDraftError('Enter a mistake note.')
      errorInputRef.current?.focus()
      return
    }
    const entry: LearningErrorEntry = {
      id: uid(),
      lessonId: errorLessonDraft || activeLessonId || 'B1',
      date: todayISO(),
      note: trimmed,
    }
    onUpdateProgress((prev) => ({
      ...prev,
      errorLog: [entry, ...(prev.errorLog ?? [])],
    }))
    setErrorNoteDraft('')
    setErrorDraftError('')
    setErrorFormOpen(false)
  }

  const handleRemoveError = (id: string): void => {
    onUpdateProgress((prev) => ({
      ...prev,
      errorLog: (prev.errorLog ?? []).filter((e) => e.id !== id),
    }))
  }

  const normalizedQuery = ioaiSearch.trim().toLowerCase()

  const matchesSearch = (lesson: CurriculumLessonRow): boolean => {
    if (!normalizedQuery) return true
    return (
      lesson.id.toLowerCase().includes(normalizedQuery) ||
      lesson.title.toLowerCase().includes(normalizedQuery) ||
      lesson.track.toLowerCase() === normalizedQuery ||
      `track ${lesson.track}`.toLowerCase().includes(normalizedQuery) ||
      lesson.trackTitle.toLowerCase().includes(normalizedQuery) ||
      categoryLabel(lesson.category).toLowerCase().includes(normalizedQuery)
    )
  }

  const phasedLessons = useMemo(() => {
    const assigned = new Set<string>()
    const groups = IOAI_PHASES.map((phase) => {
      const items = phase.ids
        .map((id) => {
          assigned.add(id)
          return lessonById.get(id)
        })
        .filter((l): l is CurriculumLessonRow => Boolean(l))
        .sort((a, b) => a.studyOrder - b.studyOrder)
        .filter(matchesSearch)
      return { phase, lessons: items }
    }).filter((g) => g.lessons.length > 0)

    const unassigned = sortedByStudyOrder
      .filter((l) => !assigned.has(l.id))
      .filter(matchesSearch)
    if (unassigned.length > 0) {
      groups.push({
        phase: {
          number: '09',
          title: 'Additional Topics',
          summary: 'Extra',
          ids: unassigned.map((l) => l.id),
        },
        lessons: unassigned,
      })
    }
    return groups
  }, [lessonById, sortedByStudyOrder, normalizedQuery])

  const trackGroups = useMemo(() => {
    const visibleTracks =
      selectedTrack === 'ALL' ? IOAI_DEPENDENCY_ORDER : [selectedTrack]
    return visibleTracks
      .map((trackId) => {
        const meta = tracksMap.get(trackId)
        const allTrackLessons = (curriculum?.lessons ?? []).filter((l) => l.track === trackId)
        const filtered = allTrackLessons.filter(matchesSearch)
        const done = allTrackLessons.filter((l) => completedIds.has(l.id)).length
        const ready = allTrackLessons.filter((l) => readyLessonIds.has(l.id)).length
        return {
          trackId,
          title: meta?.title ?? TRACK_FALLBACK_TITLES[trackId],
          total: meta?.lessonCount ?? allTrackLessons.length,
          done,
          ready,
          lessons: filtered,
        }
      })
      .filter((g) => g.lessons.length > 0)
  }, [
    selectedTrack,
    tracksMap,
    curriculum,
    completedIds,
    readyLessonIds,
    normalizedQuery,
  ])

  /* ── Integrated Monochrome Lesson Reader (1-Click Open) ───────────────────────────────── */

  if (openLessonId) {
    const resolvedId = resolveLessonId(openLessonId)
    return (
      <LessonReaderView
        lessonId={resolvedId}
        isPublished={readyLessonIds.has(resolvedId)}
        curriculumRow={lessonById.get(resolvedId) ?? null}
        studyOrder={studyOrder}
        lessonById={lessonById}
        readyLessonIds={readyLessonIds}
        progress={progress}
        onUpdateProgress={onUpdateProgress}
        onBack={closeLesson}
        onOpenLesson={openLesson}
      />
    )
  }

  const handleSelectStudyTab = (next: StudyView): void => {
    setOpenLessonId(null)
    onLessonChange?.(null)
    setSelectedClassSubject(null)
    setSelectedIndependentSpace(null)
    if (next === 'notes') {
      setNotesResetNonce((n) => n + 1)
    }
    if (next === 'ioai') {
      setOlympiadsResetNonce((n) => n + 1)
    }
    setView(next)
  }

  const openClassSubject = (name: string, subTab: 'lab' | 'pau' | 'notes' = 'pau'): void => {
    setSelectedClassSubject(name)
    setSelectedClassSubTab(subTab)
    setView('class')
  }

  const studyHeaderSubtitle =
    `${readyCount} ready · ${completedCount} / ${totalLessons} completed · ${classSubjects.length} class subjects` +
    (tasksOpenToday > 0 ? ` · ${tasksOpenToday} tasks today` : '') +
    (tasksOverdue > 0 ? ` · ${tasksOverdue} overdue` : '')

  /* ── Drill View: Olympiads (IOAI + Custom Tracks) ───────────────────────────────────────── */

  if (view === 'ioai' && customOlympiadsFile && onUpdateCustomOlympiads) {
    return (
      <section className="dlab-module-page study-hub dos-view-enter" key={view}>
        <StudyHeader
          activeView="ioai"
          subtitle={studyHeaderSubtitle}
          isMobile={isMobile}
          onSelectView={handleSelectStudyTab}
        />
        <OlympiadsView
          curriculum={curriculum}
          readyLessonIds={readyLessonIds}
          completedIds={completedIds}
          nextLesson={nextLesson}
          progress={progress}
          onOpenLesson={openLesson}
          onUpdateProgress={onUpdateProgress}
          customOlympiadsFile={customOlympiadsFile}
          onUpdateCustomOlympiads={onUpdateCustomOlympiads}
          resetNonce={olympiadsResetNonce}
        />
      </section>
    )
  }

  /* ── Drill View: Notes (Study Notes Vault) ──────────────────────────────────────────────── */

  if (view === 'notes') {
    const activeNotes = studyNotesFile ?? EMPTY_STUDY_NOTES
    const handleNotesUpdate = onUpdateStudyNotes ?? (() => {})
    return (
      <section className="dlab-module-page study-hub dos-view-enter" key={view}>
        <StudyHeader
          activeView="notes"
          subtitle={studyHeaderSubtitle}
          isMobile={isMobile}
          onSelectView={handleSelectStudyTab}
        />
        <StudyNotesView
          notesFile={activeNotes}
          onUpdateNotes={handleNotesUpdate}
          subjects={resolvedClassSubjectsList}
          resetNonce={notesResetNonce}
        />
      </section>
    )
  }

  /* ── Drill View: IOAI (fallback when customOlympiadsFile not passed) ────────────────────── */

  if (view === 'ioai') {
    const errorLog = progress.errorLog ?? []
    const heroLesson = nextLesson ?? readyLessons[0] ?? sortedByStudyOrder[0] ?? null

    return (
      <section className="dlab-module-page study-hub dos-view-enter" key={view}>
        <StudyHeader
          activeView="ioai"
          subtitle={studyHeaderSubtitle}
          isMobile={isMobile}
          onSelectView={handleSelectStudyTab}
        />

        <div className="ioai-shell">
          <div className="ioai-topbar">
            <span className="ioai-topbar__stats">
              {completedCount} / {totalLessons} completed · {readyCount} ready
            </span>

            <IoaiSegmentedBar
              mode={ioaiViewMode}
              dueCount={dueTodayItems.length}
              errorCount={errorLog.length}
              searchQuery={ioaiSearch}
              onSelectMode={setIoaiViewMode}
              onChangeSearch={setIoaiSearch}
            />
          </div>

          {heroLesson && !normalizedQuery && (ioaiViewMode === 'order' || ioaiViewMode === 'track') && (
            <article className="ioai-hero">
              <IoaiHeroNeuralCurve />
              <div className="ioai-hero__content">
                <div className="ioai-hero__eyebrow">
                  <span className="ioai-hero__tag">Next up</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Track {heroLesson.track} · Step {heroLesson.studyOrder}
                  </span>
                </div>
                <h2 className="ioai-hero__title">{stripBackticks(heroLesson.title)}</h2>
                <div className="ioai-hero__meta">
                  <span>{categoryLabel(heroLesson.category)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{ioaiPct}% curriculum progress</span>
                </div>
                <div className="ioai-hero__progress" aria-label={`${ioaiPct}% complete`}>
                  <div className="ioai-hero__progress-fill" style={{ width: `${ioaiPct}%` }} />
                </div>
              </div>
              <div className="ioai-hero__action">
                <button
                  type="button"
                  className="study-primary-btn"
                  onClick={() => openLesson(heroLesson.id)}
                >
                  Open lesson →
                </button>
              </div>
            </article>
          )}

          {ioaiViewMode === 'track' && (
            <div className="ioai-track-pills" role="tablist" aria-label="Filter track">
              {TRACK_FILTER_ORDER.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={selectedTrack === t}
                  className={`ioai-track-pill${selectedTrack === t ? ' is-active' : ''}`}
                  onClick={() => setSelectedTrack(t)}
                >
                  {t === 'ALL' ? 'All' : `Track ${t}`}
                </button>
              ))}
            </div>
          )}

          {ioaiViewMode === 'order' &&
            (phasedLessons.length === 0 ? (
              <p className="dlab-empty">No lessons match "{ioaiSearch}".</p>
            ) : (
              <div className="ioai-accordions">
                {phasedLessons.map(({ phase, lessons }, idx) => {
                  const phaseDone = lessons.filter((l) => completedIds.has(l.id)).length
                  const hasReadyOrCurrent = lessons.some(
                    (l) => readyLessonIds.has(l.id) || currentHighlightId === l.id,
                  )
                  return (
                    <IoaiModuleAccordion
                      key={phase.number}
                      title={phase.title}
                      lessons={lessons}
                      totalCount={lessons.length}
                      doneCount={phaseDone}
                      readyLessonIds={readyLessonIds}
                      completedIds={completedIds}
                      currentHighlightId={currentHighlightId}
                      defaultOpen={hasReadyOrCurrent || idx === 0}
                      forceExpandOutline={Boolean(normalizedQuery)}
                      onSelectLesson={openLesson}
                    />
                  )
                })}
              </div>
            ))}

          {ioaiViewMode === 'track' &&
            (trackGroups.length === 0 ? (
              <p className="dlab-empty">No lessons match "{ioaiSearch}".</p>
            ) : (
              <div className="ioai-accordions">
                {trackGroups.map((group, idx) => {
                  const hasReadyOrCurrent = group.lessons.some(
                    (l) => readyLessonIds.has(l.id) || currentHighlightId === l.id,
                  )
                  return (
                    <IoaiModuleAccordion
                      key={group.trackId}
                      title={`Track ${group.trackId} · ${group.title}`}
                      lessons={group.lessons}
                      totalCount={group.total}
                      doneCount={group.done}
                      readyLessonIds={readyLessonIds}
                      completedIds={completedIds}
                      currentHighlightId={currentHighlightId}
                      defaultOpen={hasReadyOrCurrent || selectedTrack !== 'ALL' || idx === 0}
                      forceExpandOutline={Boolean(normalizedQuery)}
                      onSelectLesson={openLesson}
                    />
                  )
                })}
              </div>
            ))}

          {ioaiViewMode === 'reviews' && (
            <div className="dlab-phase-stack">
              <article className="dlab-surface-card">
                <div className="dlab-surface-card__head">
                  <h2 className="dlab-surface-card__title">Spaced Review Queue</h2>
                  <span className="dlab-mono-label">
                    {dueTodayItems.length} due · {upcomingReviewItems.length} upcoming ·{' '}
                    {reviewedCount} reviewed
                  </span>
                </div>

                {dueTodayItems.length === 0 ? (
                  <p className="dlab-muted-line">
                    {upcomingReviewItems.length === 0
                      ? 'No spaced reviews scheduled yet. Complete a lesson in Mastery Check to schedule +1d / +3d / +7d / +14d reviews.'
                      : 'No spaced reviews due today. Check upcoming scheduled cards below.'}
                  </p>
                ) : (
                  <div className="dlab-review-list">
                    {dueTodayItems.map((item) => {
                      const detail = reviewCache[item.lessonId]
                      const card = detail?.review?.cards.find((c) => c.id === item.cardId)
                      const hintOpen = Boolean(revealedHints[item.id])
                      const ansOpen = Boolean(revealedAnswers[item.id])

                      return (
                        <div key={item.id} className="dlab-review-card">
                          <div className="dlab-review-card__head">
                            <span className="dlab-mono-label">
                              {item.lessonId} · {item.cardId} · +{item.intervalDays}d · Due{' '}
                              {item.dueDate}
                            </span>
                            <div className="dlab-review-card__head-right">
                              {card && (
                                <span className="dlab-lesson-row__tag">{card.type}</span>
                              )}
                              <button
                                type="button"
                                className="dlab-lesson-row__open-btn"
                                onClick={() => openLesson(item.lessonId)}
                              >
                                Open {item.lessonId} →
                              </button>
                            </div>
                          </div>

                          {card ? (
                            <>
                              <div className="dlab-review-card__prompt">
                                <MathText text={card.prompt} />
                              </div>

                              {hintOpen && card.hint && (
                                <div className="dlab-review-card__reveal">
                                  <span className="dlab-mono-label">Hint: </span>
                                  <MathText text={card.hint} />
                                </div>
                              )}

                              {ansOpen && (
                                <div className="dlab-review-card__reveal is-answer">
                                  <span className="dlab-mono-label">Answer: </span>
                                  <MathText text={card.answer} />
                                </div>
                              )}

                              <div className="dlab-review-card__actions">
                                {card.hint && (
                                  <button
                                    type="button"
                                    className="dlab-dark-btn"
                                    onClick={() =>
                                      setRevealedHints((p) => ({
                                        ...p,
                                        [item.id]: !p[item.id],
                                      }))
                                    }
                                  >
                                    {hintOpen ? 'Hide hint' : 'Show hint'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="dlab-dark-btn"
                                  onClick={() =>
                                    setRevealedAnswers((p) => ({
                                      ...p,
                                      [item.id]: !p[item.id],
                                    }))
                                  }
                                >
                                  {ansOpen ? 'Hide answer' : 'Reveal answer'}
                                </button>
                                <button
                                  type="button"
                                  className="dlab-white-btn"
                                  onClick={() => handleMarkReviewed(item.id)}
                                >
                                  Mark reviewed
                                </button>
                              </div>
                            </>
                          ) : (
                            <p className="dlab-mono-label">Loading card…</p>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}

                {upcomingReviewItems.length > 0 && (
                  <div className="dlab-review-upcoming">
                    <span className="dlab-mono-label">
                      UPCOMING SCHEDULED ({upcomingReviewItems.length})
                    </span>
                    <div className="dlab-slot-list">
                      {upcomingReviewItems.slice(0, 12).map((item) => (
                        <div key={item.id} className="dlab-slot-row">
                          <span className="dlab-slot-row__time">
                            {item.dueDate} · +{item.intervalDays}d
                          </span>
                          <span className="dlab-slot-row__name">
                            {item.lessonId} · {item.cardId}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </article>
            </div>
          )}

          {ioaiViewMode === 'errors' && (
            <article className="dlab-surface-card">
              <div className="dlab-surface-card__head">
                <h2 className="dlab-surface-card__title">Error Log</h2>
                <div className="dlab-card-head-right">
                  <span className="dlab-mono-label">
                    {errorLog.length} {errorLog.length === 1 ? 'entry' : 'entries'}
                  </span>
                  {(errorLog.length > 0 || errorEditMode) && (
                    <button
                      type="button"
                      className={`dlab-edit-toggle${errorEditMode ? ' is-active' : ''}`}
                      onClick={() => setErrorEditMode((v) => !v)}
                      aria-pressed={errorEditMode}
                    >
                      {errorEditMode ? 'Done' : 'Edit'}
                    </button>
                  )}
                </div>
              </div>

              {errorLog.length === 0 ? (
                <p className="dlab-muted-line" style={{ marginBottom: 10 }}>
                  No mistakes logged yet. Record recurring bugs, math traps, or conceptual misses
                  here.
                </p>
              ) : (
                <div className="dlab-error-list">
                  {errorLog.map((err) => (
                    <div key={err.id} className="dlab-error-row">
                      <span className="dlab-slot-row__time">{err.date}</span>
                      <button
                        type="button"
                        className="dlab-lesson-row__open-btn"
                        onClick={() => openLesson(err.lessonId)}
                      >
                        {err.lessonId}
                      </button>
                      <span className="dlab-error-row__note">{err.note}</span>
                      {errorEditMode && (
                        <button
                          type="button"
                          className="dlab-habit-del-btn"
                          onClick={() => handleRemoveError(err.id)}
                          aria-label={`Delete mistake ${err.note}`}
                          title="Delete entry"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {!errorFormOpen ? (
                <button
                  type="button"
                  className="dlab-inline-trigger"
                  onClick={() => {
                    setErrorLessonDraft(activeLessonId ?? nextLesson?.id ?? 'B1')
                    setErrorDraftError('')
                    setErrorFormOpen(true)
                  }}
                >
                  + Log mistake
                </button>
              ) : (
                <form
                  className="dlab-inline-composer"
                  onSubmit={(e) => {
                    e.preventDefault()
                    handleAddError()
                  }}
                >
                  <div className="dlab-inline-form dlab-inline-form--wrap">
                    <select
                      aria-label="Lesson ID"
                      className="dlab-select dlab-error-select"
                      value={errorLessonDraft}
                      onChange={(e) => setErrorLessonDraft(e.target.value)}
                    >
                      {sortedByStudyOrder.map((row) => (
                        <option key={row.id} value={row.id}>
                          {row.id}
                        </option>
                      ))}
                    </select>
                    <input
                      ref={errorInputRef}
                      type="text"
                      className="dlab-inline-input"
                      placeholder="One-line summary of the mistake or trap…"
                      value={errorNoteDraft}
                      onChange={(e) => {
                        setErrorNoteDraft(e.target.value)
                        if (errorDraftError) setErrorDraftError('')
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          setErrorFormOpen(false)
                          setErrorNoteDraft('')
                          setErrorDraftError('')
                        }
                      }}
                    />
                    <button type="submit" className="dlab-white-btn dlab-inline-submit">
                      Add
                    </button>
                    <button
                      type="button"
                      className="dlab-inline-cancel"
                      onClick={() => {
                        setErrorFormOpen(false)
                        setErrorNoteDraft('')
                        setErrorDraftError('')
                      }}
                      aria-label="Cancel mistake entry"
                    >
                      ×
                    </button>
                  </div>
                  {errorDraftError && <p className="dlab-inline-error">{errorDraftError}</p>}
                </form>
              )}
            </article>
          )}
        </div>
      </section>
    )
  }

  /* ── Drill View: Class (3-Column Surface Cards + Subject Drill-Down) ────────────────────── */

  if (view === 'class') {
    if (selectedClassSubject !== null) {
      const subj = classSubjects.find((s) => s.name === selectedClassSubject) ?? {
        name: selectedClassSubject,
        weeklySlots: 0,
        occurrences: [],
      }
      const dotColor = getSubjectDotColor(subj.name)
      const subjectKey = resolvePauSubjectKey(subj.name)
      const academicSlug = subjectKey ? pauSubjectToAcademicSlug(subjectKey) : ''
      const academicSubject = academicSlug
        ? academicSubjectsBySlug.get(academicSlug)
        : undefined
      const currentGrade = academicSubject?.currentGrade
      const gradeTone =
        typeof currentGrade === 'number'
          ? getGradeTrafficTone(currentGrade, Boolean(academicSubject?.isBoss))
          : null

      return (
        <section className="dlab-module-page study-hub dos-view-enter" key={view}>
          <StudyHeader
            activeView="class"
            subtitle={studyHeaderSubtitle}
            isMobile={isMobile}
            onSelectView={handleSelectStudyTab}
          />
          <div className="dlab-study-drill">
            <div className="study-detail-head">
              <div>
                <button
                  type="button"
                  className="study-back-link"
                  onClick={() => setSelectedClassSubject(null)}
                >
                  ← Class
                </button>
                <h2 className="study-detail-title">
                  <span
                    className="study-detail-dot"
                    style={{ background: dotColor }}
                    aria-hidden="true"
                  />
                  {subj.name}
                </h2>
                <p className="study-hub__subtitle">
                  {schedule.title} · {subj.weeklySlots} h/wk
                </p>
              </div>
              {typeof currentGrade === 'number' && gradeTone && (
                <span
                  className={`study-grade-pill study-detail-grade is-${gradeTone}`}
                  aria-label={`Current grade ${currentGrade.toFixed(1)}`}
                >
                  {currentGrade.toFixed(1)}
                </span>
              )}
            </div>

            <ClassSubjectDetail
              subject={subj}
              calendarEvents={calendarEvents}
              subjectNotes={subjectNotesFile.data}
              onUpdateSubjectNotes={subjectNotesFile.update}
              studyNotesFile={studyNotesFile}
              onUpdateStudyNotes={onUpdateStudyNotes}
              allSubjects={resolvedClassSubjectsList}
              pauFile={pauFile}
              gamification={gamification}
              onStatsRouted={onStatsRouted}
              onOpenWhiteboard={onOpenWhiteboard}
              initialSubTab={selectedClassSubTab}
            />
          </div>
        </section>
      )
    }

    return (
      <section className="dlab-module-page study-hub dos-view-enter" key={view}>
        <StudyHeader
          activeView="class"
          subtitle={studyHeaderSubtitle}
          isMobile={isMobile}
          onSelectView={handleSelectStudyTab}
        />

        <div className="study-class-grid dos-stagger-grid">
          {classSubjects.map((subj) => {
            const dotColor = getSubjectDotColor(subj.name)
            const subjectKey = resolvePauSubjectKey(subj.name)
            const academicSlug = subjectKey ? pauSubjectToAcademicSlug(subjectKey) : ''
            const academicSubject = academicSlug
              ? academicSubjectsBySlug.get(academicSlug)
              : undefined
            const grade = academicSubject?.currentGrade
            const isBoss = Boolean(academicSubject?.isBoss)
            const showFocusTag =
              isBoss || (typeof grade === 'number' && grade < 7.5)
            const gradeTone =
              typeof grade === 'number'
                ? getGradeTrafficTone(grade, isBoss)
                : null

            const upcomingAcademicExam = academicSlug
              ? (gamification?.state.exams ?? [])
                  .filter(
                    (e) =>
                      !e.settledAt &&
                      e.subjectSlug === academicSlug &&
                      e.examDate >= today,
                  )
                  .sort((a, b) => a.examDate.localeCompare(b.examDate))[0]
              : undefined

            const upcomingCalExam = matchingExamsForSubject(
              subj.name,
              calendarEvents,
            )
              .filter((ev) => ev.date >= today)
              .sort((a, b) => a.date.localeCompare(b.date))[0]

            const firstOcc = subj.occurrences[0]
            const subtitle = upcomingAcademicExam
              ? `Next exam: ${upcomingAcademicExam.title} · ${formatShortExamDate(upcomingAcademicExam.examDate)}`
              : upcomingCalExam
                ? `Next exam: ${upcomingCalExam.title} · ${formatShortExamDate(upcomingCalExam.date)}`
                : firstOcc
                  ? `Next class: ${firstOcc.day.slice(0, 3)} ${firstOcc.start} · ${subj.weeklySlots} ${subj.weeklySlots === 1 ? 'slot' : 'slots'}/wk`
                  : `${subj.weeklySlots} ${subj.weeklySlots === 1 ? 'slot' : 'slots'}/wk`

            const hasLab = Boolean(subjectKey && hasLabTab(subjectKey))
            const labChipLabel = subjectKey === 'drawing' ? 'Lab 3D' : 'Lab'

            return (
              <article key={subj.name} className="study-class-card">
                <button
                  type="button"
                  className="study-class-card__main"
                  onClick={() => openClassSubject(subj.name, 'pau')}
                >
                  <div className="study-class-card__head">
                    <div className="study-class-card__identity">
                      <span
                        className="study-class-card__dot"
                        style={{ background: dotColor }}
                        aria-hidden="true"
                      />
                      <h2 className="study-class-card__name">{subj.name}</h2>
                    </div>
                    <div className="study-class-card__badges">
                      {showFocusTag && (
                        <span className="study-focus-tag">Focus</span>
                      )}
                      {typeof grade === 'number' && gradeTone && (
                        <span className={`study-grade-pill is-${gradeTone}`}>
                          {grade.toFixed(1)}
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="study-class-card__subtitle">{subtitle}</p>
                </button>

                <div className="study-class-card__chips">
                  {hasLab && !isMobile && (
                    <button
                      type="button"
                      className="study-jump-chip"
                      onClick={() => openClassSubject(subj.name, 'lab')}
                    >
                      {labChipLabel}
                    </button>
                  )}
                  <button
                    type="button"
                    className="study-jump-chip"
                    onClick={() => openClassSubject(subj.name, 'pau')}
                  >
                    PAU
                  </button>
                  <button
                    type="button"
                    className="study-jump-chip"
                    onClick={() => openClassSubject(subj.name, 'notes')}
                  >
                    Notes
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      </section>
    )
  }

  /* ── Drill View: Independent (3 Self-Study Spaces) ──────────────────────────────────────── */

  if (view === 'independent') {
    if (selectedIndependentSpace === 'electronics') {
      return (
        <section className="dlab-module-page study-hub dos-view-enter" key={view}>
          <ElectronicsCourseView
            courseFile={electronicsCourseFile ?? EMPTY_ELECTRONICS_COURSE}
            onUpdateCourse={onUpdateElectronicsCourse ?? (() => {})}
            onBack={() => setSelectedIndependentSpace(null)}
          />
        </section>
      )
    }
    return (
      <section className="dlab-module-page study-hub dos-view-enter" key={view}>
        <StudyHeader
          activeView="independent"
          subtitle={studyHeaderSubtitle}
          isMobile={isMobile}
          onSelectView={(nextView) => {
            setSelectedIndependentSpace(null)
            handleSelectStudyTab(nextView)
          }}
        />
        <IndependentSpacesGrid
          electronicsCourse={electronicsCourseFile ?? EMPTY_ELECTRONICS_COURSE}
          onOpenElectronics={() => setSelectedIndependentSpace('electronics')}
        />
      </section>
    )
  }

  /* ── Top-Level Study Hub: Single-Row Next Up Strip + 3 Atmospheric Pillar Cards ─────────── */

  const continueLesson = nextLesson ?? readyLessons[0] ?? null
  const continueTargetId = continueLesson?.id ?? 'B1'
  const continueTitle = continueLesson
    ? `${continueLesson.id} · ${stripBackticks(continueLesson.title)}`
    : 'Start curriculum'
  const extraReadyCount = Math.max(0, readyCount - (continueLesson && readyLessonIds.has(continueLesson.id) ? 1 : 0))
  const allNotes = (studyNotesFile ?? EMPTY_STUDY_NOTES).notes
  const totalNotes = allNotes.length
  const pendingNotesCount = allNotes.filter((n) => n.status === 'pending').length

  return (
    <section className="dlab-module-page study-hub dos-view-enter" key={view}>
      <StudyHeader
        activeView="root"
        subtitle={studyHeaderSubtitle}
        isMobile={isMobile}
        onSelectView={handleSelectStudyTab}
      />

      <div className="study-next-strip">
        <div className="study-next-strip__left">
          <span className="study-next-strip__label">Next up</span>
          <span className="study-next-strip__title">{continueTitle}</span>
          {extraReadyCount > 0 && (
            <button
              type="button"
              className="study-next-strip__more"
              onClick={() => setView('ioai')}
            >
              +{extraReadyCount} ready
            </button>
          )}
        </div>
        <button
          type="button"
          className="study-primary-btn"
          onClick={() => openLesson(continueTargetId)}
        >
          Continue →
        </button>
      </div>

      <div className="study-overview-grid dos-stagger-grid">
        <button
          type="button"
          className="study-pillar-card"
          onClick={() => setView('ioai')}
        >
          <div className="study-pillar-card__preview">
            <img
              className="study-pillar-card__img"
              src={studyIoaiImg}
              alt=""
              loading="lazy"
            />
            <div className="study-pillar-card__scrim" aria-hidden="true" />
            <div className="study-pillar-card__fade" aria-hidden="true" />
            <div className="study-pillar-card__overlay-top">
              <span className="study-pillar-card__icon-badge" aria-hidden="true">
                <IoaiBadgeIcon />
              </span>
              {readyCount > 0 && (
                <span className="study-pillar-card__status-pill">{readyCount} ready</span>
              )}
            </div>
          </div>
          <div className="study-pillar-card__body">
            <h2 className="study-pillar-card__title">Olympiads</h2>
            <p className="study-pillar-card__meta">
              {completedCount} / {totalLessons} lessons completed ({ioaiPct}%)
            </p>
            <div className="study-pillar-card__footer">
              <div className="study-progress-track" aria-hidden="true">
                <div className="study-progress-fill" style={{ width: `${ioaiPct}%` }} />
              </div>
              <span className="study-pillar-card__arrow" aria-hidden="true">
                →
              </span>
            </div>
          </div>
        </button>

        <button
          type="button"
          className="study-pillar-card"
          onClick={() => {
            setSelectedClassSubject(null)
            setView('class')
          }}
        >
          <div className="study-pillar-card__preview">
            <img
              className="study-pillar-card__img"
              src={studyClassImg}
              alt=""
              loading="lazy"
            />
            <div className="study-pillar-card__scrim" aria-hidden="true" />
            <div className="study-pillar-card__fade" aria-hidden="true" />
            <div className="study-pillar-card__overlay-top">
              <span className="study-pillar-card__icon-badge" aria-hidden="true">
                <ClassBadgeIcon />
              </span>
              <span className="study-pillar-card__status-pill">
                {classSubjects.length} {classSubjects.length === 1 ? 'subject' : 'subjects'}
              </span>
            </div>
          </div>
          <div className="study-pillar-card__body">
            <h2 className="study-pillar-card__title">Class</h2>
            <p className="study-pillar-card__meta">
              Grades, PAU banks, labs, and notes
            </p>
            <div className="study-pillar-card__footer">
              <div className="study-progress-track" aria-hidden="true">
                <div
                  className="study-progress-fill"
                  style={{ width: classSubjects.length > 0 ? '100%' : '0%' }}
                />
              </div>
              <span className="study-pillar-card__arrow" aria-hidden="true">
                →
              </span>
            </div>
          </div>
        </button>

        <button
          type="button"
          className="study-pillar-card"
          onClick={() => setView('independent')}
        >
          <div className="study-pillar-card__preview">
            <img
              className="study-pillar-card__img"
              src={studyIndependentImg}
              alt=""
              loading="lazy"
            />
            <div className="study-pillar-card__scrim" aria-hidden="true" />
            <div className="study-pillar-card__fade" aria-hidden="true" />
            <div className="study-pillar-card__overlay-top">
              <span className="study-pillar-card__icon-badge" aria-hidden="true">
                <IndependentBadgeIcon />
              </span>
              <span className="study-pillar-card__status-pill">
                {INDEPENDENT_SPACES.length + 1} spaces
              </span>
            </div>
          </div>
          <div className="study-pillar-card__body">
            <h2 className="study-pillar-card__title">Independent</h2>
            <p className="study-pillar-card__meta">
              Electronics, reading &amp; custom tracks
            </p>
            <div className="study-pillar-card__footer">
              <div className="study-progress-track" aria-hidden="true">
                <div className="study-progress-fill" style={{ width: '0%' }} />
              </div>
              <span className="study-pillar-card__arrow" aria-hidden="true">
                →
              </span>
            </div>
          </div>
        </button>
      </div>

      <div className="study-next-strip study-notes-strip">
        <div className="study-next-strip__left">
          <span className="study-next-strip__label">Notes</span>
          <span className="study-next-strip__title">
            {totalNotes} {totalNotes === 1 ? 'note' : 'notes'}
          </span>
          {pendingNotesCount > 0 && (
            <span className="study-notes-strip__pill">{pendingNotesCount} pending</span>
          )}
        </div>
        <button
          type="button"
          className="study-secondary-btn"
          onClick={() => setView('notes')}
        >
          Open Notes →
        </button>
      </div>
    </section>
  )
}
