// Shapes of the files stored in ~/DailyOS-Data (see server/fsBridge.ts).

export type ColorName =
  | 'sage'
  | 'blue'
  | 'green'
  | 'yellow'
  | 'orange'
  | 'red'
  | 'pink'
  | 'brown'
  | 'gray'

export type TaskPriority = 'low' | 'mid' | 'high'
export type TaskKind = 'task' | 'study'
export type TaskType = 'personal' | 'referee' | 'class' | 'dayoff'

export interface Subtask {
  id: string
  text: string
  done: boolean
}

export interface Task {
  id: string
  title: string
  done: boolean
  /** Local date the task belongs to, YYYY-MM-DD (start day). */
  date: string
  createdAt: string
  /** Category of the task. `subject` only applies to `class`. */
  type?: TaskType
  /** Optional scheduled start hour on `date`, "HH:MM". */
  time?: string
  /** Optional scheduled end hour, "HH:MM" (used to draw time blocks). */
  endTime?: string
  priority?: TaskPriority
  /** Subject / course name (only meaningful when `type === 'class'`). */
  subject?: string
  /** @deprecated legacy IOAI link; unused by the UI. */
  lessonId?: string | null
  /** @deprecated legacy; superseded by `type`. */
  kind?: TaskKind
  /** Optional due date, YYYY-MM-DD (may differ from `date`). */
  deadline?: string
  subtasks?: Subtask[]
  /** Whether completing this task has already synced credits to gamification. */
  gamificationSynced?: boolean
  /** Optional linked exam id in gamification state. */
  linkedExamId?: string
  /** Credits awarded or frozen when synced to gamification. */
  linkedCredits?: number
}
export interface TasksFile {
  tasks: Task[]
}

/** Draft passed to `onAddTask` when creating a task from the UI. */
export interface TaskDraft {
  title: string
  date: string
  time?: string
  endTime?: string
  priority?: TaskPriority
  subject?: string
  type?: TaskType
  deadline?: string
  subtasks?: Subtask[]
}

export interface Habit {
  id: string
  name: string
  /** Optional scheduled day indices (0 = Mon .. 6 = Sun). Defaults to all days when omitted. */
  days?: number[]
}
export interface HabitsFile {
  habits: Habit[]
  /** weekKey (e.g. "2026-W49") → habitId → up to 7 booleans [Mon..Sun] */
  log: Record<string, Record<string, boolean[]>>
}

export interface WorkoutExerciseLog {
  id: string
  name: string
  sets: number
  reps: number
  weightKg: number
}
export interface WorkoutRoutineExercise {
  id: string
  name: string
  note?: string
}
export interface WorkoutSplit {
  id: string
  name: string
  days: number[] // 0=Mon..6=Sun
  exercises: string[]
  routineExercises?: WorkoutRoutineExercise[]
}
export interface WorkoutSession {
  id: string
  date: string // YYYY-MM-DD
  title: string
  splitId?: string
  exercises: WorkoutExerciseLog[]
  note: string
}
export interface WorkoutsFile {
  splits: WorkoutSplit[]
  sessions: WorkoutSession[]
  nextSplitIndex?: number
  checkedExercisesByDate?: Record<string, Record<string, boolean>>
}

export type EventKind = 'event' | 'exam'
export interface CalendarEvent {
  id: string
  title: string
  /** Start date YYYY-MM-DD. */
  date: string
  /** Optional inclusive end date YYYY-MM-DD for multi-day events. */
  endDate?: string
  /** Optional hour, "HH:MM". */
  time?: string
  /** Optional end hour, "HH:MM". */
  endTime?: string
  kind: EventKind
  /** Optional linked exam id in gamification state. */
  linkedExamId?: string
  /** Optional academic subject slug for exam events. */
  subjectSlug?: string
}
export interface VacationPeriod {
  id: string
  name: string
  startDate: string
  endDate: string
}

export interface CalendarFile {
  events: CalendarEvent[]
  vacations?: VacationPeriod[]
}

export type TransactionType = 'income' | 'expense'
export interface Transaction {
  id: string
  type: TransactionType
  label: string
  amount: number
  date: string
}
export interface SavingsVault {
  id: string
  name: string
  accentColor: string
  targetAmount: number
  savedAmount: number
  isPrimary?: boolean
  archived?: boolean
  createdAt: string
}
export interface FinancesFile {
  currency: string
  transactions: Transaction[]
  vaults?: SavingsVault[]
  activeVaultId?: string | null
  openingBalance?: number
}

export type Priority = 'low' | 'mid' | 'high'
export interface WishlistItem {
  id: string
  name: string
  type: string
  price: number | null
  priority: Priority
  description: string
  bought: boolean
  url?: string
}
export interface WishlistFile {
  items: WishlistItem[]
}

export interface ScheduleSlot {
  start: string
  end: string
  label?: string
}
export interface ScheduleFile {
  title: string
  days: string[]
  slots: ScheduleSlot[]
  subjects: Record<string, { color: ColorName }>
  grid: (string | null)[][]
}

export type LessonStudyStatus = 'not_started' | 'in_progress' | 'completed'

export interface LessonProgressEntry {
  status: LessonStudyStatus
  attemptConfirmedAt?: string
  attemptNote?: string
  checkAnswers?: Record<string, string>
  checkPassed?: boolean
  threeSentenceSummary?: string
  completedAt?: string
}

export type SpacedReviewInterval = 1 | 3 | 7 | 14

export interface SpacedReviewItem {
  id: string
  lessonId: string
  cardId: string
  /** Due date in YYYY-MM-DD format. */
  dueDate: string
  intervalDays: SpacedReviewInterval
  doneAt?: string
}

export interface LearningErrorEntry {
  id: string
  lessonId: string
  date: string
  note: string
}

export interface LearningProgressFile {
  currentLesson: { number: number; title: string } | null
  completedLessons: string[]
  currentLessonId?: string | null
  lessons?: Record<string, LessonProgressEntry>
  reviewQueue?: SpacedReviewItem[]
  errorLog?: LearningErrorEntry[]
}

export type TrackId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I' | 'J'

export type LessonCategory = 'T' | 'P' | 'B' | 'M' | 'H'

export type LessonSource = 'S' | 'C' | 'M'

export type LessonLifecycleStatus = 'outline' | 'draft' | 'ready'

export interface DatasetRef {
  id: string
  label: string
  provenance: 'Illustrative' | 'Public'
  sourceUrl: string | null
}

export interface LessonMeta {
  schemaVersion: 1
  id: string
  slug: string
  title: string
  track: TrackId
  trackTitle: string
  studyOrder: number
  category: LessonCategory
  source: LessonSource
  status: LessonLifecycleStatus
  prerequisites: string[]
  estimatedReadingMinutes: number
  estimatedPracticeMinutes: number
  datasets: DatasetRef[]
  objectives: string[]
  syllabusTags: string[]
  hasNotebook: boolean
  visualIds: string[]
}

export interface CurriculumTrack {
  id: TrackId
  title: string
  lessonCount: number
}

export interface CurriculumLessonRow {
  id: string
  title: string
  track: TrackId
  trackTitle: string
  category: LessonCategory
  source: LessonSource
  studyOrder: number
  bookSections?: string
}

export interface CurriculumResponse {
  totalLessons: number
  tracks: CurriculumTrack[]
  lessons: CurriculumLessonRow[]
  studyOrder: string[]
  rawMarkdown: string
}

export interface LessonListItem {
  folder: string
  meta: LessonMeta
}

export type VisualKind =
  | 'coordinate-plot'
  | 'vector-space'
  | 'distribution'
  | 'heatmap-matrix'
  | 'loss-landscape'
  | 'diagram-flow'
  | 'custom'

export interface VisualControlDef {
  param: string
  label: string
  type?: 'slider' | 'toggle'
  min?: number
  max?: number
  step?: number
  default: number | boolean
}

export interface VisualAxes {
  xLabel?: string
  yLabel?: string
  xDomain: [number, number]
  yDomain: [number, number]
  showGrid?: boolean
  showBasisGrid?: boolean
}

export interface VisualSpec {
  id: string
  title: string
  caption: string
  datasetRef: string
  kind: VisualKind
  controls?: VisualControlDef[]
  axes?: VisualAxes
  config?: Record<string, unknown>
  series?: Array<Record<string, unknown>>
  markers?: Array<Record<string, unknown>>
  vectors?: Array<Record<string, unknown>>
  projectionTarget?: Record<string, unknown>
  showAngleArc?: boolean
  matrix?: number[][]
  surface?: Record<string, unknown>
  trajectory?: Array<Record<string, unknown>>
  nodes?: Array<{
    id: string
    label: string
    sublabel?: string
    group?: string
    tone?: 'default' | 'accent' | 'warn'
  }>
  edges?: Array<{
    from: string
    to: string
    label?: string
    style?: 'solid' | 'dashed'
  }>
  component?: string
  props?: Record<string, unknown>
}

export interface VisualsFile {
  schemaVersion: 1
  visuals: VisualSpec[]
}

export type ReviewCardType =
  | 'conceptual'
  | 'calculation'
  | 'code-trace'
  | 'plot-reading'
  | 'trap'

export interface ReviewCard {
  id: string
  type: ReviewCardType
  prompt: string
  answer: string
  hint?: string
}

export interface ReviewFile {
  schemaVersion: 1
  lessonId: string
  intervalsDays: number[]
  explainInThreeSentencesPrompt: string
  cards: ReviewCard[]
}

export interface LessonDetailResponse {
  folder: string
  meta: LessonMeta
  lessonMarkdown: string
  visuals: VisualsFile | null
  solutionsMarkdown: string | null
  review: ReviewFile | null
  hasOutline: boolean
  hasNotebook: boolean
}

/** Per-subject notes, stored as markdown keyed by subject name (`personal/subject-notes.json`). */
export interface SubjectNotesFile {
  notes: Record<string, string>
}

export interface TypingKeyStat {
  typed: number
  correct: number
}

export interface TypingSessionRecord {
  id: string
  /** ISO timestamp of when the session finished. */
  at: string
  wpm: number
  cps: number
  /** 0..1 */
  accuracy: number
  /** 0..1 (lower variation = higher consistency). */
  consistency: number
  durationMs: number
  charsTyped: number
  /** Lesson step index the session ran on. */
  step: number
}

export interface TypingProgressFile {
  /** Cumulative per-character stats keyed by the typed character. */
  keyStats: Record<string, TypingKeyStat>
  sessions: TypingSessionRecord[]
  bestWpm: number
  currentStep: number
  totalCharsTyped: number
  /** Daily practice streak. */
  streak: { lastDate: string | null; count: number }
}

export type ProjectStatus = 'idea' | 'active' | 'paused' | 'done'
export type ProjectCategory = 'personal' | 'ioai' | 'web' | 'hardware' | 'other'

export interface ProjectMilestone {
  id: string
  title: string
  done: boolean
}

export interface ProjectItem {
  id: string
  title: string
  category: ProjectCategory
  status: ProjectStatus
  summary: string
  url: string
  milestones: ProjectMilestone[]
  createdAt: string
  updatedAt: string
}

/** Personal projects catalog stored in `personal/projects.json`. */
export interface ProjectsFile {
  projects: ProjectItem[]
}

export type OlympiadDrillArea =
  | 'ioai'
  | 'algorithms'
  | 'math'
  | 'physics'
  | 'drawing'
  | 'philosophy'
  | 'history'
  | 'spanish'
  | 'english'
  | 'cs'
export type OlympiadDrillStatus = 'planned' | 'practicing' | 'solved'

export interface OlympiadDrillItem {
  id: string
  title: string
  area: OlympiadDrillArea
  status: OlympiadDrillStatus
  minutesSpent: number
  difficulty: 'easy' | 'medium' | 'hard'
  notes: string
  date: string
  examId?: string | null
  examTitle?: string | null
}

/** Olympiad practice drills log stored in `practice/olympiad-drills.json`. */
export interface OlympiadDrillsFile {
  drills: OlympiadDrillItem[]
}

export type WhiteboardTool = 'pen' | 'line' | 'vector' | 'circle' | 'rect' | 'eraser'
export type WhiteboardGridMode = 'blank' | 'square' | 'isometric'
export type WhiteboardTemplate = 'clean' | 'cartesian' | 'inclined-plane' | 'dihedral'

export interface WhiteboardStroke {
  id: string
  tool: Exclude<WhiteboardTool, 'eraser'>
  color: string
  width: number
  points: Array<{ x: number; y: number }>
}

export interface WhiteboardBoard {
  id: string
  name: string
  gridMode: WhiteboardGridMode
  template: WhiteboardTemplate
  snapToGrid: boolean
  strokes: WhiteboardStroke[]
  updatedAt: string
}

/** Virtual whiteboard workspace stored in `practice/whiteboard.json`. */
export interface WhiteboardFile {
  activeBoardId: string
  boards: WhiteboardBoard[]
  recentColors?: string[]
}

export type PauSubjectKey =
  | 'physics'
  | 'drawing'
  | 'math'
  | 'philosophy'
  | 'history'
  | 'spanish'
  | 'english'
  | 'cs'

export type PauExerciseStatus = 'pending' | 'clean' | 'doubts' | 'failed'

export interface PauExercisePart {
  label: string
  points: number
  textLatex: string
}

export interface PauLabPreset {
  module: string
  params: Record<string, number | string | boolean>
}

export interface PauExercise {
  id: string
  subject: PauSubjectKey
  block: string
  year?: string
  linkedExamId?: string | null
  statementLatex: string
  parts: PauExercisePart[]
  solutionLatex: string
  rubricNotes?: string
  labPreset?: PauLabPreset | null
  status: PauExerciseStatus
  mistakeNote?: string
  elapsedSeconds?: number
  completedAt?: string | null
  creditedExamId?: string | null
  creditedMinutes?: number
  createdAt: string
}

/** PAU exercises bank stored in `study/pau-exercises.json`. */
export interface PauExercisesFile {
  exercises: PauExercise[]
}

export type { DihedralScene, DihedralScenesFile } from './design-lab/dihedral/types'

export type { ElectronicsCourseFile } from './design-lab/electronics/types'

export type StudyNoteStatus = 'pending' | 'completed' | 'archived'
export type StudyNoteOutputType = 'content' | 'ideas' | 'resources'
export type StudyNoteIdeaType = 'thesis' | 'synthesis' | 'explanation'

export interface StudyNoteSketchStroke {
  color: string
  width: number
  points: Array<{ x: number; y: number }>
}

export interface StudyNote {
  id: string
  title: string
  status: StudyNoteStatus
  outputType: StudyNoteOutputType
  ideaType?: StudyNoteIdeaType | null
  subject?: string | null
  folder?: string | null
  resourceUrl?: string | null
  markdown: string
  sketchStrokes?: StudyNoteSketchStroke[]
  createdAt: string
  updatedAt: string
}

/** Study notes vault stored in `study/notes.json`. */
export interface StudyNotesFile {
  notes: StudyNote[]
}

export type CustomOlympiadLessonStatus = 'outline' | 'draft' | 'ready' | 'completed'

export interface CustomOlympiadLesson {
  id: string
  code: string
  title: string
  module: string
  status: CustomOlympiadLessonStatus
  summary?: string
  notes?: string
  nextReviewAt?: string | null
  errorLog?: string[]
}

export interface CustomOlympiad {
  id: string
  name: string
  accentColor: string
  description: string
  modules: string[]
  lessons: CustomOlympiadLesson[]
  createdAt: string
}

/** Custom olympiads workspace stored in `study/custom-olympiads.json`. */
export interface CustomOlympiadsFile {
  olympiads: CustomOlympiad[]
}
