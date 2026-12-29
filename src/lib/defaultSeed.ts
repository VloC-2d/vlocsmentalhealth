import { createInitialGamificationState } from '../gamification/seed'
import type {
  CalendarFile,
  CustomOlympiadsFile,
  DihedralScenesFile,
  ElectronicsCourseFile,
  FinancesFile,
  HabitsFile,
  LearningProgressFile,
  OlympiadDrillsFile,
  PauExercisesFile,
  ProjectsFile,
  ScheduleFile,
  StudyNotesFile,
  SubjectNotesFile,
  TasksFile,
  TypingProgressFile,
  WhiteboardFile,
  WishlistFile,
  WorkoutsFile,
} from '../types'
import type { FileKey } from './api'

const DEFAULT_SCHEDULE: ScheduleFile = {
  title: '2ºB Bach',
  days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
  slots: [
    { start: '08:30', end: '09:25' },
    { start: '09:25', end: '10:20' },
    { start: '10:20', end: '11:15' },
    { start: '11:15', end: '11:45', label: 'Break' },
    { start: '11:45', end: '12:40' },
    { start: '12:40', end: '13:35' },
    { start: '13:35', end: '14:30' },
  ],
  subjects: {
    'Dibujo Técnico': { color: 'brown' },
    'Informática y Digitalización': { color: 'orange' },
    'Inglés': { color: 'blue' },
    'Filosofía': { color: 'yellow' },
    'Lengua': { color: 'green' },
    'Física': { color: 'red' },
    'Historia de España': { color: 'pink' },
    'Matemáticas II': { color: 'sage' },
    'Tutoría': { color: 'gray' },
  },
  // grid[slotIndex][dayIndex]  (Monday -> Friday)
  grid: [
    ['Dibujo Técnico', 'Historia de España', 'Filosofía', 'Historia de España', 'Dibujo Técnico'],
    ['Informática y Digitalización', 'Dibujo Técnico', 'Informática y Digitalización', 'Física', 'Lengua'],
    ['Inglés', 'Matemáticas II', 'Historia de España', 'Matemáticas II', 'Historia de España'],
    [null, null, null, null, null],
    ['Filosofía', 'Inglés', 'Lengua', 'Filosofía', 'Matemáticas II'],
    ['Lengua', 'Física', 'Matemáticas II', 'Inglés', 'Inglés'],
    ['Física', 'Lengua', 'Física', 'Dibujo Técnico', 'Tutoría'],
  ],
}

function createInitialValue(key: FileKey): unknown {
  switch (key) {
    case 'schedule':
      return structuredClone(DEFAULT_SCHEDULE)
    case 'tasks':
      return { tasks: [] } satisfies TasksFile
    case 'habits':
      return { habits: [], log: {} } satisfies HabitsFile
    case 'calendar':
      return { events: [] } satisfies CalendarFile
    case 'finances':
      return { currency: 'EUR', transactions: [] } satisfies FinancesFile
    case 'wishlist':
      return { items: [] } satisfies WishlistFile
    case 'quick-notes':
      return ''
    case 'learning-progress':
      return {
        currentLesson: null,
        currentLessonId: null,
        completedLessons: [],
        lessons: {},
        reviewQueue: [],
        errorLog: [],
      } satisfies LearningProgressFile
    case 'workouts':
      return { splits: [], sessions: [] } satisfies WorkoutsFile
    case 'subject-notes':
      return { notes: {} } satisfies SubjectNotesFile
    case 'projects':
      return { projects: [] } satisfies ProjectsFile
    case 'typing':
      return {
        keyStats: {},
        sessions: [],
        bestWpm: 0,
        currentStep: 0,
        totalCharsTyped: 0,
        streak: { lastDate: null, count: 0 },
      } satisfies TypingProgressFile
    case 'olympiad-drills':
      return { drills: [] } satisfies OlympiadDrillsFile
    case 'whiteboard':
      return {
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
      } satisfies WhiteboardFile
    case 'gamification':
      return createInitialGamificationState()
    case 'pau-exercises':
      return { exercises: [] } satisfies PauExercisesFile
    case 'dihedral-scenes':
      return {
        activeSceneId: 'demo-plano-punto',
        customScenes: [],
        drawingsByScene: {},
      } satisfies DihedralScenesFile
    case 'study-notes':
      return { notes: [] } satisfies StudyNotesFile
    case 'custom-olympiads':
      return { olympiads: [] } satisfies CustomOlympiadsFile
    case 'electronics-course':
      return {
        completedLessonIds: [],
        completedBenchIds: [],
        streak: { count: 0, lastDate: null },
        ownedItemIds: [],
        customBoxItems: [],
        journalEntries: [],
        importedUnits: [],
        safetyCheckedByBench: {},
      } satisfies ElectronicsCourseFile
  }
}

/** Returns a fresh clean initial document for the given storage key. */
export function getInitialDocument<T>(key: FileKey): T {
  return createInitialValue(key) as T
}
