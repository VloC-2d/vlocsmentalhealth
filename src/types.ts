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

export interface Task {
  id: string
  title: string
  done: boolean
  /** Local date the task belongs to, YYYY-MM-DD. */
  date: string
  createdAt: string
}
export interface TasksFile {
  tasks: Task[]
}

export interface Habit {
  id: string
  name: string
}
export interface HabitsFile {
  habits: Habit[]
  /** weekKey (e.g. "2026-W49") → habitId → [Mon, Tue, Wed, Thu, Fri] */
  log: Record<string, Record<string, boolean[]>>
}

export type EventKind = 'event' | 'exam'
export interface CalendarEvent {
  id: string
  title: string
  /** Start date YYYY-MM-DD. */
  date: string
  /** Optional inclusive end date YYYY-MM-DD for multi-day events. */
  endDate?: string
  kind: EventKind
}
export interface CalendarFile {
  events: CalendarEvent[]
}

export type TransactionType = 'income' | 'expense'
export interface Transaction {
  id: string
  type: TransactionType
  label: string
  amount: number
  date: string
}
export interface FinancesFile {
  currency: string
  transactions: Transaction[]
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
