import { useEffect, useMemo, useRef, useState } from 'react'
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

function StudyHeader({
  activeView,
  subtitle,
  onSelectView,
}: {
  activeView: StudyView
  subtitle: string
  onSelectView: (next: StudyView) => void
}) {
  return (
    <header className="study-hub__header">
      <div className="study-hub__header-top">
        <div>
          <h1 className="study-hub__title">Study</h1>
          <p className="study-hub__subtitle">{subtitle}</p>
        </div>
      </div>
      <nav className="study-hub__tabs" role="tablist" aria-label="Study sections">
        {STUDY_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeView === tab.id}
            className={`study-hub__tab${activeView === tab.id ? ' is-active' : ''}`}
            onClick={() => onSelectView(tab.id)}
          >
            {tab.label}
          </button>
        ))}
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
  scheduleTitle: string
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
      <div className="study-subtabs" role="tablist" aria-label={`${subject.name} workspace tabs`}>
        {showLabTab && (
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'lab'}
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
          className={`study-subtab${subTab === 'pau' ? ' is-active' : ''}`}
          onClick={() => setSubTab('pau')}
        >
          PAU Exercises
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'notes'}
          className={`study-subtab${subTab === 'notes' ? ' is-active' : ''}`}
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
                {onUpdateStudyNotes ? 'STUDY NOTES SYNC' : notesText.trim() ? `${notesText.length} chars · saved` : 'Synced notes'}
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
                className="dlab-notes-area dlab-notes-area--subject"
                placeholder={`Write notes for ${subject.name} — syllabus outlines, key formulas, class notes…`}
                value={notesText}
                onChange={(e) => handleNotesChange(e.target.value)}
              />
            )}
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
}: StudyHubViewsProps) {
  const [view, setView] = useState<StudyView>(() => (initialLessonId ? 'ioai' : initialView))
  const [openLessonId, setOpenLessonId] = useState<string | null>(initialLessonId)
  const [ioaiViewMode, setIoaiViewMode] = useState<IoaiViewMode>('order')
  const [selectedTrack, setSelectedTrack] = useState<'ALL' | TrackId>('ALL')
  const [ioaiSearch, setIoaiSearch] = useState('')
  const [selectedClassSubject, setSelectedClassSubject] = useState<string | null>(null)
  const [selectedClassSubTab, setSelectedClassSubTab] = useState<'lab' | 'pau' | 'notes'>('pau')
  const [selectedIndependentSpace, setSelectedIndependentSpace] =
    useState<IndependentSpaceId | null>(null)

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
      setView(initialView)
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
    if (next !== 'class') {
      setSelectedClassSubject(null)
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

  const resolvedClassSubjectsList = useMemo(() => {
    if (classSubjectsList && classSubjectsList.length > 0) return classSubjectsList
    return classSubjects.map((s) => s.name)
  }, [classSubjectsList, classSubjects])

  /* ── Drill View: Olympiads (IOAI + Custom Tracks) ───────────────────────────────────────── */

  if (view === 'ioai' && customOlympiadsFile && onUpdateCustomOlympiads) {
    return (
      <section className="dlab-module-page study-hub">
        <StudyHeader
          activeView="ioai"
          subtitle={studyHeaderSubtitle}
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
        />
      </section>
    )
  }

  /* ── Drill View: Notes (Study Notes Vault) ──────────────────────────────────────────────── */

  if (view === 'notes') {
    const activeNotes = studyNotesFile ?? EMPTY_STUDY_NOTES
    const handleNotesUpdate = onUpdateStudyNotes ?? (() => {})
    return (
      <section className="dlab-module-page study-hub">
        <StudyHeader
          activeView="notes"
          subtitle={studyHeaderSubtitle}
          onSelectView={handleSelectStudyTab}
        />
        <StudyNotesView
          notesFile={activeNotes}
          onUpdateNotes={handleNotesUpdate}
          subjects={resolvedClassSubjectsList}
        />
      </section>
    )
  }

  /* ── Drill View: IOAI (fallback when customOlympiadsFile not passed) ────────────────────── */

  if (view === 'ioai') {
    const errorLog = progress.errorLog ?? []

    return (
      <section className="dlab-module-page study-hub">
        <StudyHeader
          activeView="ioai"
          subtitle={studyHeaderSubtitle}
          onSelectView={handleSelectStudyTab}
        />
        <div className="dlab-study-drill">
          <div className="dlab-study-drill__top">
            <div>
              <p className="study-hub__subtitle">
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

      return (
        <section className="dlab-module-page study-hub">
          <StudyHeader
            activeView="class"
            subtitle={studyHeaderSubtitle}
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
                  ← Back to Class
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
                  {schedule.title} · {subj.weeklySlots}{' '}
                  {subj.weeklySlots === 1 ? 'slot' : 'slots'} / wk
                </p>
              </div>
            </div>

            <ClassSubjectDetail
              subject={subj}
              scheduleTitle={schedule.title}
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
      <section className="dlab-module-page study-hub">
        <StudyHeader
          activeView="class"
          subtitle={studyHeaderSubtitle}
          onSelectView={handleSelectStudyTab}
        />

        <div className="study-class-grid">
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
                  {hasLab && (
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
        <section className="dlab-module-page study-hub">
          <ElectronicsCourseView
            courseFile={electronicsCourseFile ?? EMPTY_ELECTRONICS_COURSE}
            onUpdateCourse={onUpdateElectronicsCourse ?? (() => {})}
            onBack={() => setSelectedIndependentSpace(null)}
          />
        </section>
      )
    }
    return (
      <section className="dlab-module-page study-hub">
        <StudyHeader
          activeView="independent"
          subtitle={studyHeaderSubtitle}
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

  /* ── Top-Level Study Hub: Continue Strip + 3 Pillar Cards ───────────────────────────────── */

  const continueTargetId = nextLesson?.id ?? readyLessons[0]?.id ?? 'B1'

  return (
    <section className="dlab-module-page study-hub">
      <StudyHeader
        activeView="root"
        subtitle={studyHeaderSubtitle}
        onSelectView={handleSelectStudyTab}
      />

      <div className="study-overview-continue">
        <div className="study-overview-continue__left">
          <span className="study-overview-continue__label">Continue Studying</span>
          <div className="study-overview-continue__pills">
            {readyLessons.map((lesson) => (
              <button
                key={lesson.id}
                type="button"
                className="study-ready-chip"
                onClick={() => openLesson(lesson.id)}
              >
                <span className="study-ready-chip__id">{lesson.id}</span>
                <span className="study-ready-chip__title">
                  {stripBackticks(lesson.title)}
                </span>
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          className="study-primary-btn"
          onClick={() => openLesson(continueTargetId)}
        >
          Continue →
        </button>
      </div>

      <div className="study-overview-grid">
        <button
          type="button"
          className="study-pillar-card"
          onClick={() => setView('ioai')}
        >
          <div className="study-pillar-card__top">
            <span className="study-pillar-card__eyebrow">Competitive AI</span>
            {readyCount > 0 && (
              <span className="study-pillar-card__badge">{readyCount} ready</span>
            )}
          </div>
          <div>
            <h2 className="study-pillar-card__title">Olympiads</h2>
            <p className="study-pillar-card__meta">
              {completedCount} / {totalLessons} completed ({ioaiPct}%)
            </p>
            <p className="study-pillar-card__desc">
              IOAI curriculum and custom olympiad preparation tracks
            </p>
          </div>
          <div className="study-progress-track" aria-hidden="true">
            <div className="study-progress-fill" style={{ width: `${ioaiPct}%` }} />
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
          <div className="study-pillar-card__top">
            <span className="study-pillar-card__eyebrow">School Timetable</span>
            <span className="study-pillar-card__badge">{classSubjects.length} subjects</span>
          </div>
          <div>
            <h2 className="study-pillar-card__title">Class</h2>
            <p className="study-pillar-card__meta">{schedule.title}</p>
            <p className="study-pillar-card__desc">
              Subjects, grades, PAU banks, interactive labs, and notes
            </p>
          </div>
          <div className="study-progress-track" aria-hidden="true">
            <div
              className="study-progress-fill"
              style={{ width: classSubjects.length > 0 ? '100%' : '0%' }}
            />
          </div>
        </button>

        <button
          type="button"
          className="study-pillar-card"
          onClick={() => setView('notes')}
        >
          <div className="study-pillar-card__top">
            <span className="study-pillar-card__eyebrow">Knowledge Vault</span>
            <span className="study-pillar-card__badge">
              {(studyNotesFile ?? EMPTY_STUDY_NOTES).notes.filter((n) => n.status === 'pending').length} pending
            </span>
          </div>
          <div>
            <h2 className="study-pillar-card__title">Notes</h2>
            <p className="study-pillar-card__meta">
              {(studyNotesFile ?? EMPTY_STUDY_NOTES).notes.length} total notes
            </p>
            <p className="study-pillar-card__desc">
              Inbox capture, subject-synced notes, Markdown math, and sketches
            </p>
          </div>
          <div className="study-progress-track" aria-hidden="true">
            <div
              className="study-progress-fill"
              style={{
                width:
                  (studyNotesFile ?? EMPTY_STUDY_NOTES).notes.length > 0 ? '100%' : '0%',
              }}
            />
          </div>
        </button>

        <button
          type="button"
          className="study-pillar-card"
          onClick={() => setView('independent')}
        >
          <div className="study-pillar-card__top">
            <span className="study-pillar-card__eyebrow">Self-Study</span>
            <span className="study-pillar-card__badge">3 spaces</span>
          </div>
          <div>
            <h2 className="study-pillar-card__title">Independent</h2>
            <p className="study-pillar-card__meta">Reading, languages &amp; custom</p>
            <p className="study-pillar-card__desc">
              Technical reading, language immersion, and self-designed tracks
            </p>
          </div>
          <div className="study-progress-track" aria-hidden="true">
            <div className="study-progress-fill" style={{ width: '0%' }} />
          </div>
        </button>
      </div>
    </section>
  )
}
