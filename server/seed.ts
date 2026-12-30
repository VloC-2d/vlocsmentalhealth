// Initial content written to ~/DailyOS-Data on first run.
// Files are only created if they do not exist yet — existing data is never overwritten.

import { createInitialGamificationState } from '../src/gamification/seed.ts'

const schedule = {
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
  // grid[slotIndex][dayIndex]  (Monday → Friday)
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

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`

/** Relative path inside the data dir → initial file content. */
export const SEED_FILES: Record<string, string> = {
  'dashboard/schedule.json': json(schedule),
  'dashboard/tasks.json': json({ tasks: [] }),
  'dashboard/habits.json': json({ habits: [], log: {} }),
  'dashboard/calendar.json': json({ events: [] }),
  'dashboard/finances.json': json({ currency: 'EUR', transactions: [] }),
  'dashboard/wishlist.json': json({ items: [] }),
  'dashboard/quick-notes.md': '',
  'learning/progress.json': json({ currentLesson: null, completedLessons: [] }),
  'personal/workouts.json': json({ splits: [], sessions: [] }),
  'personal/gym-catalog.json': json({
    schema_version: '3.0',
    ejercicios: {},
    rutinas: {},
  }),
  'personal/gym-state.json': json({
    rutina_activa_id: 'navidad-provisional-2026',
    dias_disponibles_semana: 5,
    semana_mesociclo: 1,
    fecha_inicio_mesociclo: null,
    cursor_rotacion: 0,
    checked_by_date: {},
    alt_overrides: {},
  }),
  'personal/gym-sessions.json': json([]),
  'personal/subject-notes.json': json({ notes: {} }),
  'personal/projects.json': json({ projects: [] }),
  'practice/typing.json': json({
    keyStats: {},
    sessions: [],
    bestWpm: 0,
    currentStep: 0,
    totalCharsTyped: 0,
    streak: { lastDate: null, count: 0 },
  }),
  'practice/olympiad-drills.json': json({ drills: [] }),
  'practice/whiteboard.json': json({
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
  }),
  'gamification/state.json': json(createInitialGamificationState()),
  'study/pau-exercises.json': json({ exercises: [] }),
  'study/dihedral-scenes.json': json({
    activeSceneId: 'demo-plano-punto',
    customScenes: [],
    drawingsByScene: {},
  }),
  'study/notes.json': json({ notes: [] }),
  'study/custom-olympiads.json': json({ olympiads: [] }),
  'study/electronics-course.json': json({
    completedLessonIds: [],
    completedBenchIds: [],
    streak: { count: 0, lastDate: null },
    ownedItemIds: [],
    customBoxItems: [],
    journalEntries: [],
    importedUnits: [],
    safetyCheckedByBench: {},
  }),
}

export const SEED_DIRS = [
  'dashboard',
  'learning/lessons',
  'notes',
  'assets',
  'personal',
  'personal/gym-media',
  'practice',
  'gamification',
  'study',
]
