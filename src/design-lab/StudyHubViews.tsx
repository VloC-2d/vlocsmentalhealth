import { useEffect, useMemo, useRef, useState } from 'react'
import { fetchLessonDetail } from '../lib/api'
import { todayISO, uid } from '../lib/dates'
import { useDiskFile } from '../lib/useDiskFile'
import { MathText } from '../learning/renderers/MathText'
import type { UseGamificationReturn } from '../gamification/useGamification'
import type {
  CalendarEvent,
  CurriculumLessonRow,
  CurriculumResponse,
  CurriculumTrack,
  LearningErrorEntry,
  LearningProgressFile,
  LessonDetailResponse,
  PauExercisesFile,
  ScheduleFile,
  SubjectNotesFile,
  Task,
  TrackId,
} from '../types'
import { LessonReaderView } from './LessonReaderView'
import { PauExercisesPanel } from './pau/PauExercisesPanel'
import { hasLabTab, pauSubjectToAcademicSlug, resolvePauSubjectKey } from './pau/pauHelpers'
import { DihedralLabView } from './dihedral/DihedralLabView'
import { PhysicsLabView } from './physics-lab/PhysicsLabView'

const EMPTY_PAU_EXERCISES: PauExercisesFile = { exercises: [] }

export type StudyView = 'root' | 'ioai' | 'class' | 'independent'
type IoaiViewMode = 'order' | 'track' | 'reviews' | 'errors'
type IndependentSpaceId = 'reading' | 'languages' | 'custom'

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

function subjectMonogram(name: string): string {
  const clean = name
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (clean.length === 0) return 'CL'
  if (clean.length === 1) return clean[0]!.slice(0, 2).toUpperCase()
  return `${clean[0]![0] ?? ''}${clean[1]![0] ?? ''}`.toUpperCase()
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

function formatStep(step: number): string {
  return `#${String(step).padStart(2, '0')}`
}

function stripBackticks(text: string): string {
  return text.replace(/`/g, '')
}

/* ── Shared Sub-Views ───────────────────────────────────────────────────────────────────── */

function LessonRow({
  lesson,
  isReady,
  isDone,
  isCurrent,
  onSelectLesson,
}: {
  lesson: CurriculumLessonRow
  isReady: boolean
  isDone: boolean
  isCurrent: boolean
  onSelectLesson: (id: string) => void
}) {
  return (
    <div
      className={`dlab-lesson-row${isCurrent ? ' is-current' : ''}${isDone ? ' is-done' : ''}`}
    >
      <button
        type="button"
        className="dlab-lesson-row__main"
        onClick={() => onSelectLesson(lesson.id)}
      >
        <span className="dlab-lesson-row__step">{formatStep(lesson.studyOrder)}</span>
        <span className="dlab-lesson-row__track-code">
          Track {lesson.track} · {lesson.id}
        </span>
        <span className="dlab-lesson-row__title">{stripBackticks(lesson.title)}</span>
      </button>
      <div className="dlab-lesson-row__meta">
        <span className="dlab-lesson-row__tag">{categoryLabel(lesson.category)}</span>
        {isDone ? (
          <span className="dlab-lesson-row__status">Done</span>
        ) : isCurrent ? (
          <span className="dlab-lesson-row__status">Next</span>
        ) : !isReady ? (
          <span className="dlab-lesson-row__status">Outline</span>
        ) : null}
        {isReady && <span className="dlab-ready-pill">READY</span>}
        <button
          type="button"
          className={`dlab-lesson-row__open-btn${isReady ? ' is-ready' : ''}`}
          onClick={() => onSelectLesson(lesson.id)}
        >
          Open →
        </button>
      </div>
    </div>
  )
}

function ClassSubjectDetail({
  subject,
  scheduleTitle,
  calendarEvents,
  subjectNotes,
  onUpdateSubjectNotes,
  pauFile,
  gamification,
  onStatsRouted,
  onOpenWhiteboard,
}: {
  subject: ClassSubjectInfo
  scheduleTitle: string
  calendarEvents: CalendarEvent[]
  subjectNotes: SubjectNotesFile
  onUpdateSubjectNotes: (updater: (prev: SubjectNotesFile) => SubjectNotesFile) => void
  pauFile: ReturnType<typeof useDiskFile<PauExercisesFile>>
  gamification?: UseGamificationReturn
  onStatsRouted?: (msg: string, targetTab: 'academic') => void
  onOpenWhiteboard?: () => void
}) {
  const subjectKey = resolvePauSubjectKey(subject.name)
  const academicSlug = subjectKey ? pauSubjectToAcademicSlug(subjectKey) : ''
  const showLabTab = Boolean(subjectKey && hasLabTab(subjectKey))

  const [subTab, setSubTab] = useState<'lab' | 'pau' | 'notes'>('pau')
  const [labPresetRequest, setLabPresetRequest] = useState<{
    module: string
    params: Record<string, number | string | boolean>
    nonce: number
    sourceTitle?: string
  } | null>(null)
  const presetNonceRef = useRef(0)

  useEffect(() => {
    setSubTab('pau')
    setLabPresetRequest(null)
  }, [subject.name])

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
      <div className="dlab-class-subtabs" role="tablist" aria-label={`${subject.name} workspace tabs`}>
        {showLabTab && (
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'lab'}
            className={`dlab-class-subtab${subTab === 'lab' ? ' is-active' : ''}`}
            onClick={() => setSubTab('lab')}
          >
            Lab
          </button>
        )}
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'pau'}
          className={`dlab-class-subtab${subTab === 'pau' ? ' is-active' : ''}`}
          onClick={() => setSubTab('pau')}
        >
          PAU Exercises
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'notes'}
          className={`dlab-class-subtab${subTab === 'notes' ? ' is-active' : ''}`}
          onClick={() => setSubTab('notes')}
        >
          Notes &amp; Schedule
        </button>
      </div>

      {subTab === 'lab' && showLabTab && subjectKey === 'physics' && (
        <PhysicsLabView
          presetRequest={labPresetRequest}
          onClearPresetBanner={() => setLabPresetRequest(null)}
        />
      )}

      {subTab === 'lab' && showLabTab && subjectKey === 'drawing' && (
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
            onOpenInLab={showLabTab ? handleOpenInLab : undefined}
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
        <div className="dlab-class-drill-grid">
          <article className="dlab-surface-card">
            <div className="dlab-surface-card__head">
              <h2 className="dlab-surface-card__title">Weekly Schedule</h2>
              <span className="dlab-mono-label">{subject.weeklySlots} slots / wk</span>
            </div>
            <p className="dlab-muted-line" style={{ marginBottom: 12 }}>
              Synced from {scheduleTitle}
            </p>
            {subject.occurrences.length === 0 ? (
              <p className="dlab-muted-line">No weekly slots assigned in schedule.json.</p>
            ) : (
              <div className="dlab-slot-list">
                {subject.occurrences.map((occ, idx) => (
                  <div key={`${occ.day}-${occ.start}-${idx}`} className="dlab-slot-row">
                    <span className="dlab-slot-row__time">
                      {occ.start}–{occ.end}
                    </span>
                    <span className="dlab-slot-row__name">{occ.day}</span>
                  </div>
                ))}
              </div>
            )}
          </article>

          <article className="dlab-surface-card">
            <div className="dlab-surface-card__head">
              <h2 className="dlab-surface-card__title">Subject Notes</h2>
              <span className="dlab-mono-label">
                {notesText.trim() ? `${notesText.length} chars · saved` : 'Synced notes'}
              </span>
            </div>
            <textarea
              className="dlab-notes-area dlab-notes-area--subject"
              placeholder={`Write notes for ${subject.name} — syllabus outlines, key formulas, class notes…`}
              value={notesText}
              onChange={(e) => handleNotesChange(e.target.value)}
            />
          </article>

          <article className="dlab-surface-card dlab-slot-placeholder">
            <div className="dlab-surface-card__head">
              <h2 className="dlab-surface-card__title">Exams &amp; Milestones</h2>
              <span className="dlab-mono-label">
                {matchingExams.length > 0 ? `${matchingExams.length} logged` : 'CALENDAR SYNC'}
              </span>
            </div>
            {matchingExams.length === 0 ? (
              <p className="dlab-muted-line">
                No exams logged for {subject.name}. Add exam dates in Planning → Calendar.
              </p>
            ) : (
              <div className="dlab-slot-list">
                {matchingExams.map((ev) => (
                  <div key={ev.id} className="dlab-slot-row">
                    <span className="dlab-slot-row__time">{ev.date}</span>
                    <span className="dlab-slot-row__name">{ev.title}</span>
                  </div>
                ))}
              </div>
            )}
          </article>
        </div>
      )}
    </div>
  )
}

function IndependentSpacesGrid() {
  return (
    <div className="dlab-practice-grid">
      {INDEPENDENT_SPACES.map((space) => (
        <article key={space.id} className="dlab-surface-card dlab-slot-placeholder">
          <div className="dlab-surface-card__head">
            <h2 className="dlab-surface-card__title">{space.title}</h2>
            <span className="dlab-mono-label">OPEN SLOT</span>
          </div>
          <p className="dlab-muted-line">{space.description}</p>
          <div className="dlab-ext-meta">
            <span>Scope: {space.scope}</span>
            <span>Status: Ready</span>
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
}: StudyHubViewsProps) {
  const [view, setView] = useState<StudyView>(() => (initialLessonId ? 'ioai' : initialView))
  const [openLessonId, setOpenLessonId] = useState<string | null>(initialLessonId)
  const [ioaiViewMode, setIoaiViewMode] = useState<IoaiViewMode>('order')
  const [selectedTrack, setSelectedTrack] = useState<'ALL' | TrackId>('ALL')
  const [ioaiSearch, setIoaiSearch] = useState('')
  const [selectedClassSubject, setSelectedClassSubject] = useState<string | null>(null)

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
    } else if (initialView === 'ioai') {
      setView('ioai')
      setOpenLessonId(null)
    } else {
      setView('root')
      setOpenLessonId(null)
    }
  }, [initialLessonId, initialView])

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

  const maxWeeklySlots = useMemo(
    () => Math.max(1, ...classSubjects.map((s) => s.weeklySlots)),
    [classSubjects],
  )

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

  /* ── Drill View: IOAI (Learning Order | By Track | Review Queue | Error Log) ────────────── */

  if (view === 'ioai') {
    const errorLog = progress.errorLog ?? []
    const ioaiTitle =
      ioaiViewMode === 'order'
        ? 'IOAI · Learning Order'
        : ioaiViewMode === 'track'
          ? 'IOAI · By Track'
          : ioaiViewMode === 'reviews'
            ? 'IOAI · Review Queue'
            : 'IOAI · Error Log'

    return (
      <section className="dlab-module-page">
        <div className="dlab-study-drill">
          <div className="dlab-study-drill__top">
            <div>
              <button
                type="button"
                className="dlab-back-btn"
                onClick={() => setView('root')}
              >
                ← Back to Study
              </button>
              <h1 className="dlab-page-title">{ioaiTitle}</h1>
              <p className="dlab-page-sub dlab-page-sub--mono">
                {readyCount} ready · {completedCount} / {totalLessons} completed ({ioaiPct}%) ·{' '}
                {dueTodayItems.length} due
                {tasksOpenToday > 0 ? ` · ${tasksOpenToday} tasks today` : ''}
              </p>
            </div>

            <div className="dlab-head-controls">
              <div className="dlab-order-toggle" role="tablist" aria-label="IOAI view mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={ioaiViewMode === 'order'}
                  className={`dlab-filter-btn${ioaiViewMode === 'order' ? ' is-active' : ''}`}
                  onClick={() => setIoaiViewMode('order')}
                >
                  Learning Order
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={ioaiViewMode === 'track'}
                  className={`dlab-filter-btn${ioaiViewMode === 'track' ? ' is-active' : ''}`}
                  onClick={() => setIoaiViewMode('track')}
                >
                  By Track
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={ioaiViewMode === 'reviews'}
                  className={`dlab-filter-btn${ioaiViewMode === 'reviews' ? ' is-active' : ''}`}
                  onClick={() => setIoaiViewMode('reviews')}
                >
                  Review Queue{dueTodayItems.length > 0 ? ` (${dueTodayItems.length})` : ''}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={ioaiViewMode === 'errors'}
                  className={`dlab-filter-btn${ioaiViewMode === 'errors' ? ' is-active' : ''}`}
                  onClick={() => setIoaiViewMode('errors')}
                >
                  Error Log{errorLog.length > 0 ? ` (${errorLog.length})` : ''}
                </button>
              </div>
            </div>
          </div>

          <div className="dlab-progress-track" aria-label={`${ioaiPct}% complete`}>
            <div className="dlab-progress-fill" style={{ width: `${ioaiPct}%` }} />
          </div>

          {(ioaiViewMode === 'order' || ioaiViewMode === 'track') && (
            <div className="dlab-study-toolbar">
              <input
                type="search"
                className="dlab-search-input"
                placeholder="Search lessons by ID (e.g. B1), title, track, or category…"
                value={ioaiSearch}
                onChange={(e) => setIoaiSearch(e.target.value)}
                aria-label="Search IOAI curriculum"
              />
              {ioaiViewMode === 'track' && (
                <div className="dlab-track-pills" role="tablist" aria-label="Filter track">
                  {TRACK_FILTER_ORDER.map((t) => (
                    <button
                      key={t}
                      type="button"
                      role="tab"
                      aria-selected={selectedTrack === t}
                      className={`dlab-filter-btn${selectedTrack === t ? ' is-active' : ''}`}
                      onClick={() => setSelectedTrack(t)}
                    >
                      {t === 'ALL' ? 'All' : t}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {ioaiViewMode === 'order' &&
            (phasedLessons.length === 0 ? (
              <p className="dlab-empty">No lessons match "{ioaiSearch}".</p>
            ) : (
              <div className="dlab-phase-stack">
                {phasedLessons.map(({ phase, lessons }) => {
                  const phaseReady = lessons.filter((l) => readyLessonIds.has(l.id)).length
                  const phaseDone = lessons.filter((l) => completedIds.has(l.id)).length
                  return (
                    <section key={phase.number} className="dlab-phase-section">
                      <header className="dlab-phase-head">
                        <div className="dlab-phase-head__left">
                          <span className="dlab-phase-num">{phase.number}</span>
                          <h2 className="dlab-phase-title">{phase.title}</h2>
                        </div>
                        <div className="dlab-phase-head__right">
                          {phaseReady > 0 && (
                            <span className="dlab-ready-pill">{phaseReady} READY</span>
                          )}
                          <span className="dlab-mono-label">
                            {phaseDone} / {lessons.length}
                          </span>
                        </div>
                      </header>

                      <div className="dlab-lesson-list">
                        {lessons.map((lesson) => (
                          <LessonRow
                            key={lesson.id}
                            lesson={lesson}
                            isReady={readyLessonIds.has(lesson.id)}
                            isDone={completedIds.has(lesson.id)}
                            isCurrent={currentHighlightId === lesson.id}
                            onSelectLesson={openLesson}
                          />
                        ))}
                      </div>
                    </section>
                  )
                })}
              </div>
            ))}

          {ioaiViewMode === 'track' &&
            (trackGroups.length === 0 ? (
              <p className="dlab-empty">No lessons match "{ioaiSearch}".</p>
            ) : (
              <div className="dlab-phase-stack">
                {trackGroups.map((group) => (
                  <section key={group.trackId} className="dlab-phase-section">
                    <header className="dlab-phase-head">
                      <div className="dlab-phase-head__left">
                        <span className="dlab-phase-num">{group.trackId}</span>
                        <h2 className="dlab-phase-title">
                          Track {group.trackId} · {group.title}
                        </h2>
                      </div>
                      <div className="dlab-phase-head__right">
                        {group.ready > 0 && (
                          <span className="dlab-ready-pill">{group.ready} READY</span>
                        )}
                        <span className="dlab-mono-label">
                          {group.done} / {group.total}
                        </span>
                      </div>
                    </header>

                    <div className="dlab-lesson-list">
                      {group.lessons.map((lesson) => (
                        <LessonRow
                          key={lesson.id}
                          lesson={lesson}
                          isReady={readyLessonIds.has(lesson.id)}
                          isDone={completedIds.has(lesson.id)}
                          isCurrent={currentHighlightId === lesson.id}
                          onSelectLesson={openLesson}
                        />
                      ))}
                    </div>
                  </section>
                ))}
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
                      ? 'No spaced reviews scheduled yet. Complete a lesson in 04 · Mastery Check to schedule +1d / +3d / +7d / +14d reviews.'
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

  /* ── Drill View: Class (9 Real Timetable Subjects + Subject Drill-Down) ─────────────────── */

  if (view === 'class') {
    if (selectedClassSubject !== null) {
      const subj = classSubjects.find((s) => s.name === selectedClassSubject) ?? {
        name: selectedClassSubject,
        weeklySlots: 0,
        occurrences: [],
      }

      return (
        <section className="dlab-module-page">
          <div className="dlab-study-drill">
            <div className="dlab-study-drill__top">
              <div>
                <button
                  type="button"
                  className="dlab-back-btn"
                  onClick={() => setSelectedClassSubject(null)}
                >
                  ← Back to Class
                </button>
                <h1 className="dlab-page-title">{subj.name}</h1>
                <p className="dlab-page-sub dlab-page-sub--mono">
                  {schedule.title} · {subj.weeklySlots}{' '}
                  {subj.weeklySlots === 1 ? 'slot' : 'slots'} / wk
                </p>
              </div>
              <span className="dlab-mono-label">CLASS SUBJECT</span>
            </div>

            <ClassSubjectDetail
              subject={subj}
              scheduleTitle={schedule.title}
              calendarEvents={calendarEvents}
              subjectNotes={subjectNotesFile.data}
              onUpdateSubjectNotes={subjectNotesFile.update}
              pauFile={pauFile}
              gamification={gamification}
              onStatsRouted={onStatsRouted}
              onOpenWhiteboard={onOpenWhiteboard}
            />
          </div>
        </section>
      )
    }

    return (
      <section className="dlab-module-page">
        <div className="dlab-study-drill">
          <div className="dlab-study-drill__top">
            <div>
              <button
                type="button"
                className="dlab-back-btn"
                onClick={() => setView('root')}
              >
                ← Back to Study
              </button>
              <h1 className="dlab-page-title">Class</h1>
              <p className="dlab-page-sub dlab-page-sub--mono">
                {schedule.title} · {classSubjects.length} subjects
              </p>
            </div>
            <span className="dlab-mono-label">TIMETABLE SYNCED</span>
          </div>

          <div className="dlab-course-grid">
            {classSubjects.map((subj) => {
              const firstOcc = subj.occurrences[0]
              const slotPct = Math.round((subj.weeklySlots / maxWeeklySlots) * 100)
              const examsCount = matchingExamsForSubject(subj.name, calendarEvents).length
              return (
                <button
                  key={subj.name}
                  type="button"
                  className="dlab-course-card"
                  onClick={() => setSelectedClassSubject(subj.name)}
                >
                  <div className="dlab-course-card__preview">
                    <span className="dlab-course-card__kicker">CLASS</span>
                    <span className="dlab-course-card__corner">{subj.weeklySlots} slots/wk</span>
                    <span className="dlab-course-card__monogram">
                      {subjectMonogram(subj.name)}
                    </span>
                  </div>
                  <div className="dlab-course-card__body">
                    <div className="dlab-course-card__title">{subj.name}</div>
                    <div className="dlab-course-card__sub">
                      {firstOcc
                        ? `${firstOcc.day.slice(0, 3)} ${firstOcc.start} · ${subj.weeklySlots} slots/wk`
                        : `${subj.weeklySlots} slots/wk`}
                      {examsCount > 0 ? ` · ${examsCount} exam` : ''}
                    </div>
                    <div className="dlab-progress-track" aria-hidden="true">
                      <div className="dlab-progress-fill" style={{ width: `${slotPct}%` }} />
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      </section>
    )
  }

  /* ── Drill View: Independent (3 Self-Study Spaces) ──────────────────────────────────────── */

  if (view === 'independent') {
    return (
      <section className="dlab-module-page">
        <div className="dlab-study-drill">
          <div className="dlab-study-drill__top">
            <div>
              <button
                type="button"
                className="dlab-back-btn"
                onClick={() => setView('root')}
              >
                ← Back to Study
              </button>
              <h1 className="dlab-page-title">Independent</h1>
              <p className="dlab-page-sub dlab-page-sub--mono">
                3 spaces · Technical reading, languages, and custom self-study tracks
              </p>
            </div>
            <span className="dlab-mono-label">SELF-STUDY HUB</span>
          </div>

          <IndependentSpacesGrid />
        </div>
      </section>
    )
  }

  /* ── Top-Level Study Hub: Continue Strip + 3 General-Concept Cards ──────────────────────── */

  const continueTargetId = nextLesson?.id ?? readyLessons[0]?.id ?? 'B1'

  return (
    <section className="dlab-module-page">
      <header className="dlab-page-head">
        <div>
          <h1 className="dlab-page-title">Study</h1>
          <p className="dlab-page-sub dlab-page-sub--mono">
            {readyCount} ready · {completedCount} / {totalLessons} completed · {classSubjects.length}{' '}
            class subjects
            {tasksOpenToday > 0 ? ` · ${tasksOpenToday} tasks today` : ''}
            {tasksOverdue > 0 ? ` · ${tasksOverdue} overdue` : ''}
          </p>
        </div>
      </header>

      <div className="dlab-study-workspace">
        {/* Compact Continue Studying Strip */}
        <div className="dlab-continue-strip">
          <div className="dlab-continue-strip__left">
            <span className="dlab-mono-label">CONTINUE STUDYING</span>
            <div className="dlab-continue-pills">
              {readyLessons.map((lesson) => (
                <button
                  key={lesson.id}
                  type="button"
                  className="dlab-ready-action-pill"
                  onClick={() => openLesson(lesson.id)}
                >
                  <span className="dlab-ready-action-pill__id">{lesson.id}</span>
                  <span className="dlab-ready-action-pill__title">
                    {stripBackticks(lesson.title)}
                  </span>
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            className="dlab-white-btn"
            onClick={() => openLesson(continueTargetId)}
          >
            Continue →
          </button>
        </div>

        {/* 3-Column Grid of ONLY 3 General Concept Cards */}
        <div className="dlab-course-grid">
          <button
            type="button"
            className="dlab-course-card dlab-course-card--concept"
            onClick={() => setView('ioai')}
          >
            <div className="dlab-course-card__preview">
              <span className="dlab-course-card__kicker">COMPETITIVE AI</span>
              {readyCount > 0 && <span className="dlab-ready-pill">{readyCount} READY</span>}
              <span className="dlab-course-card__monogram dlab-course-card__monogram--concept">
                IOAI
              </span>
            </div>
            <div className="dlab-course-card__body">
              <div className="dlab-course-card__title">IOAI</div>
              <div className="dlab-course-card__meta">
                {readyCount} ready · {completedCount} / {totalLessons} completed
              </div>
              <div className="dlab-course-card__desc">
                81-lesson competitive AI curriculum in dependency order
              </div>
              <div className="dlab-progress-track" aria-hidden="true">
                <div className="dlab-progress-fill" style={{ width: `${ioaiPct}%` }} />
              </div>
            </div>
          </button>

          <button
            type="button"
            className="dlab-course-card dlab-course-card--concept"
            onClick={() => {
              setSelectedClassSubject(null)
              setView('class')
            }}
          >
            <div className="dlab-course-card__preview">
              <span className="dlab-course-card__kicker">SCHOOL TIMETABLE</span>
              <span className="dlab-course-card__corner">{classSubjects.length} SUBJECTS</span>
              <span className="dlab-course-card__monogram dlab-course-card__monogram--concept">
                Class
              </span>
            </div>
            <div className="dlab-course-card__body">
              <div className="dlab-course-card__title">Class</div>
              <div className="dlab-course-card__meta">{classSubjects.length} subjects</div>
              <div className="dlab-course-card__desc">
                Weekly timetable subjects, notes, and upcoming exams
              </div>
              <div className="dlab-progress-track" aria-hidden="true">
                <div className="dlab-progress-fill" style={{ width: '0%' }} />
              </div>
            </div>
          </button>

          <button
            type="button"
            className="dlab-course-card dlab-course-card--concept"
            onClick={() => setView('independent')}
          >
            <div className="dlab-course-card__preview">
              <span className="dlab-course-card__kicker">SELF-STUDY</span>
              <span className="dlab-course-card__corner">3 SPACES</span>
              <span className="dlab-course-card__monogram dlab-course-card__monogram--concept">
                Independent
              </span>
            </div>
            <div className="dlab-course-card__body">
              <div className="dlab-course-card__title">Independent</div>
              <div className="dlab-course-card__meta">3 spaces</div>
              <div className="dlab-course-card__desc">
                Technical reading, languages, and custom self-study tracks
              </div>
              <div className="dlab-progress-track" aria-hidden="true">
                <div className="dlab-progress-fill" style={{ width: '0%' }} />
              </div>
            </div>
          </button>
        </div>
      </div>
    </section>
  )
}
