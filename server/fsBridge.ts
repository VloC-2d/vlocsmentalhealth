import { randomUUID, timingSafeEqual } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Connect, Plugin } from 'vite'
import {
  calculateSocialLeakBurn,
  createEmptyCheckin,
  getPreviousClosedSundayWeekKey,
  runWeeklyQuotaClose,
  toLocalIsoDate,
} from '../src/gamification/engine.ts'
import { IOAI_DIFFICULTY_CREDITS } from '../src/gamification/knowledgeEngine.ts'
import { computeEffectiveWeeklyQuota } from '../src/gamification/planningBridge.ts'
import { syncChessProfiles } from '../src/gamification/chessSyncShared.ts'
import { createInitialGamificationState } from '../src/gamification/seed.ts'
import type {
  GamificationState,
  IoaiDeliverable,
  IoaiDifficulty,
} from '../src/gamification/types.ts'
import type {
  CalendarFile,
  CurriculumLessonRow,
  CurriculumResponse,
  CurriculumTrack,
  LessonCategory,
  LessonDetailResponse,
  LessonLifecycleStatus,
  LessonListItem,
  LessonMeta,
  LessonSource,
  ReviewFile,
  TrackId,
  VisualsFile,
} from '../src/types.ts'
import { SEED_DIRS, SEED_FILES } from './seed.ts'

/**
 * Local filesystem bridge for Daily OS.
 *
 * All user data lives as real files in an independent folder on the Mac
 * (default: ~/DailyOS-Data, override with DAILYOS_DATA_DIR) — never in localStorage.
 *
 * Endpoints (dev + preview server only, bound to 127.0.0.1):
 *   GET  /api/meta                        → { dataDir, hasBanner }
 *   GET  /api/files/:key                  → file content (JSON or text)
 *   PUT  /api/files/:key                  → atomically overwrite file content
 *   GET  /api/banner                      → first ~/DailyOS-Data/assets/banner.* image (404 if none)
 *   GET  /api/learning/curriculum         → parsed CURRICULUM.md (tracks, lessons, studyOrder, rawMarkdown)
 *   GET  /api/learning/lessons            → valid lessons under learning/lessons/* sorted by studyOrder
 *   GET  /api/learning/lessons/:id        → full lesson bundle (meta, markdown, visuals, solutions, review)
 *   GET  /api/learning/lessons/:id/notebook → attachment download of exercises.ipynb
 *
 * Only whitelisted keys and validated lesson IDs can be accessed, preventing path traversal.
 */

export const DATA_DIR = path.resolve(
  process.env.DAILYOS_DATA_DIR ?? path.join(os.homedir(), 'DailyOS-Data'),
)

type FileKind = 'json' | 'text'

const FILES: Record<string, { rel: string; kind: FileKind }> = {
  schedule: { rel: 'dashboard/schedule.json', kind: 'json' },
  tasks: { rel: 'dashboard/tasks.json', kind: 'json' },
  habits: { rel: 'dashboard/habits.json', kind: 'json' },
  calendar: { rel: 'dashboard/calendar.json', kind: 'json' },
  finances: { rel: 'dashboard/finances.json', kind: 'json' },
  wishlist: { rel: 'dashboard/wishlist.json', kind: 'json' },
  'quick-notes': { rel: 'dashboard/quick-notes.md', kind: 'text' },
  'learning-progress': { rel: 'learning/progress.json', kind: 'json' },
  workouts: { rel: 'personal/workouts.json', kind: 'json' },
  'gym-catalog': { rel: 'personal/gym-catalog.json', kind: 'json' },
  'gym-state': { rel: 'personal/gym-state.json', kind: 'json' },
  'gym-sessions': { rel: 'personal/gym-sessions.json', kind: 'json' },
  'subject-notes': { rel: 'personal/subject-notes.json', kind: 'json' },
  projects: { rel: 'personal/projects.json', kind: 'json' },
  typing: { rel: 'practice/typing.json', kind: 'json' },
  'olympiad-drills': { rel: 'practice/olympiad-drills.json', kind: 'json' },
  whiteboard: { rel: 'practice/whiteboard.json', kind: 'json' },
  gamification: { rel: 'gamification/state.json', kind: 'json' },
  'pau-exercises': { rel: 'study/pau-exercises.json', kind: 'json' },
  'dihedral-scenes': { rel: 'study/dihedral-scenes.json', kind: 'json' },
  'study-notes': { rel: 'study/notes.json', kind: 'json' },
  'custom-olympiads': { rel: 'study/custom-olympiads.json', kind: 'json' },
  'electronics-course': { rel: 'study/electronics-course.json', kind: 'json' },
}

const MAX_BODY_BYTES = 2 * 1024 * 1024
const MAX_GYM_MEDIA_BYTES = 5 * 1024 * 1024
const GYM_EXERCISE_SLUG_RE = /^[a-z0-9-]+$/
const GYM_MEDIA_FILENAME_RE = /^[a-z0-9-]+-\d+\.(jpg|png|webp|avif)$/
const GYM_MEDIA_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
}
const GYM_MEDIA_EXT_TO_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
}
const BANNER_RE = /^banner\.(png|jpe?g|gif|webp|avif|svg)$/i
const LESSON_ID_RE = /^[A-J][0-9]+$/
const TRACK_HEADING_RE = /^##\s+Track\s+([A-J])\s+[—–-]\s+(.+?)\s*\((\d+)\)\s*$/
const STUDY_ORDER_HEADING_RE = /^##\s+Study order\b/i
const TABLE_SEPARATOR_RE = /^:?-{2,}:?$/

const TRACK_IDS = new Set<string>(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'])
const CATEGORIES = new Set<string>(['T', 'P', 'B', 'M', 'H'])
const SOURCES = new Set<string>(['S', 'C', 'M'])
const LIFECYCLE_STATUSES = new Set<string>(['outline', 'draft', 'ready'])

const IMAGE_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
}

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p)
    return true
  } catch {
    return false
  }
}

/** Write via temp file + rename so a crash never leaves a half-written file. */
async function atomicWrite(target: string, content: string): Promise<void> {
  await fs.mkdir(path.dirname(target), { recursive: true })
  const tmp = `${target}.tmp-${process.pid}-${Date.now()}`
  await fs.writeFile(tmp, content, 'utf8')
  await fs.rename(tmp, target)
}

export async function ensureDataDir(): Promise<void> {
  for (const dir of SEED_DIRS) {
    await fs.mkdir(path.join(DATA_DIR, dir), { recursive: true })
  }
  for (const [rel, content] of Object.entries(SEED_FILES)) {
    const target = path.join(DATA_DIR, rel)
    if (!(await exists(target))) await atomicWrite(target, content)
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Request body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

async function handleFile(req: IncomingMessage, res: ServerResponse, key: string): Promise<void> {
  const entry = FILES[key]
  if (!entry) return sendJson(res, 404, { error: `Unknown file key: ${key}` })
  const target = path.join(DATA_DIR, entry.rel)

  if (req.method === 'GET') {
    if (!(await exists(target))) {
      const seed = SEED_FILES[entry.rel] ?? (entry.kind === 'json' ? '{}\n' : '')
      await atomicWrite(target, seed)
    }
    const raw = await fs.readFile(target, 'utf8')
    res.statusCode = 200
    res.setHeader('Cache-Control', 'no-store')
    if (entry.kind === 'json') {
      // Validate so a hand-edited broken file surfaces as a clear error.
      try {
        JSON.parse(raw)
      } catch {
        return sendJson(res, 422, { error: `${entry.rel} contains invalid JSON` })
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
    } else {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8')
    }
    res.end(raw)
    return
  }

  if (req.method === 'PUT') {
    const body = await readBody(req)
    let content = body
    if (entry.kind === 'json') {
      let parsed: unknown
      try {
        parsed = JSON.parse(body)
      } catch {
        return sendJson(res, 400, { error: 'Body is not valid JSON' })
      }
      content = `${JSON.stringify(parsed, null, 2)}\n`
    }
    await atomicWrite(target, content)
    return sendJson(res, 200, { ok: true, savedAt: Date.now() })
  }

  sendJson(res, 405, { error: 'Method not allowed' })
}

async function findBannerFile(): Promise<string | null> {
  const assetsDir = path.join(DATA_DIR, 'assets')
  try {
    const names = await fs.readdir(assetsDir)
    return names.sort().find((n) => BANNER_RE.test(n)) ?? null
  } catch {
    return null
  }
}

async function handleBanner(res: ServerResponse): Promise<void> {
  const name = await findBannerFile()
  if (!name) return sendJson(res, 404, { error: 'No banner image found' })
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  const data = await fs.readFile(path.join(DATA_DIR, 'assets', name))
  res.statusCode = 200
  res.setHeader('Content-Type', IMAGE_TYPES[ext] ?? 'application/octet-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.end(data)
}

function readBinaryBody(req: IncomingMessage, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > maxBytes) {
        reject(Object.assign(new Error('Image exceeds 5 MB limit'), { statusCode: 413 }))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

async function handleGymMediaUpload(
  req: IncomingMessage,
  res: ServerResponse,
  exerciseId: string,
): Promise<void> {
  if (!GYM_EXERCISE_SLUG_RE.test(exerciseId)) {
    return sendJson(res, 400, { error: 'Invalid exercise slug' })
  }
  const rawContentType = req.headers['content-type'] ?? ''
  const mime = rawContentType.split(';')[0]?.trim().toLowerCase() ?? ''
  const ext = GYM_MEDIA_MIME_TO_EXT[mime]
  if (!ext) {
    return sendJson(res, 415, {
      error: 'Unsupported Content-Type. Use image/jpeg, image/png, image/webp, or image/avif.',
    })
  }

  let buffer: Buffer
  try {
    buffer = await readBinaryBody(req, MAX_GYM_MEDIA_BYTES)
  } catch (err) {
    const status =
      err && typeof err === 'object' && 'statusCode' in err ? Number(err.statusCode) : 400
    const message = err instanceof Error ? err.message : 'Failed to read upload body'
    return sendJson(res, status, { error: message })
  }

  if (buffer.length === 0) {
    return sendJson(res, 400, { error: 'Empty image payload' })
  }

  const mediaDir = path.join(DATA_DIR, 'personal', 'gym-media')
  await fs.mkdir(mediaDir, { recursive: true })
  const filename = `${exerciseId}-${Date.now()}.${ext}`
  const target = safeResolveWithin(mediaDir, filename)
  if (!target) {
    return sendJson(res, 400, { error: 'Invalid target filename' })
  }

  const tmp = `${target}.tmp-${process.pid}-${Date.now()}`
  await fs.writeFile(tmp, buffer)
  await fs.rename(tmp, target)

  return sendJson(res, 201, { url: `/api/gym-media/${filename}` })
}

async function handleGymMediaRead(res: ServerResponse, filename: string): Promise<void> {
  if (!GYM_MEDIA_FILENAME_RE.test(filename)) {
    return sendJson(res, 400, { error: 'Invalid media filename' })
  }
  const mediaDir = path.join(DATA_DIR, 'personal', 'gym-media')
  const target = safeResolveWithin(mediaDir, filename)
  if (!target || !(await exists(target))) {
    return sendJson(res, 404, { error: 'Media file not found' })
  }
  const ext = filename.split('.').pop()?.toLowerCase() ?? ''
  const data = await fs.readFile(target)
  res.statusCode = 200
  res.setHeader('Content-Type', GYM_MEDIA_EXT_TO_MIME[ext] ?? 'application/octet-stream')
  res.setHeader('Cache-Control', 'public, max-age=86400')
  res.end(data)
}

/** Resolve child segments strictly inside rootDir to prevent path traversal. */
function safeResolveWithin(rootDir: string, ...segments: string[]): string | null {
  const resolvedRoot = path.resolve(rootDir)
  const resolvedTarget = path.resolve(resolvedRoot, ...segments)
  if (!resolvedTarget.startsWith(resolvedRoot + path.sep)) return null
  return resolvedTarget
}

function isValidLessonMeta(value: unknown): value is LessonMeta {
  if (value === null || typeof value !== 'object') return false
  const obj = value as Record<string, unknown>
  return (
    obj.schemaVersion === 1 &&
    typeof obj.id === 'string' &&
    LESSON_ID_RE.test(obj.id) &&
    typeof obj.slug === 'string' &&
    obj.slug.length > 0 &&
    typeof obj.title === 'string' &&
    obj.title.length > 0 &&
    typeof obj.track === 'string' &&
    TRACK_IDS.has(obj.track) &&
    typeof obj.trackTitle === 'string' &&
    typeof obj.studyOrder === 'number' &&
    Number.isFinite(obj.studyOrder) &&
    typeof obj.category === 'string' &&
    CATEGORIES.has(obj.category) &&
    typeof obj.source === 'string' &&
    SOURCES.has(obj.source) &&
    typeof obj.status === 'string' &&
    LIFECYCLE_STATUSES.has(obj.status as LessonLifecycleStatus) &&
    Array.isArray(obj.prerequisites) &&
    typeof obj.estimatedReadingMinutes === 'number' &&
    typeof obj.estimatedPracticeMinutes === 'number' &&
    Array.isArray(obj.datasets) &&
    Array.isArray(obj.objectives) &&
    Array.isArray(obj.syllabusTags) &&
    typeof obj.hasNotebook === 'boolean' &&
    Array.isArray(obj.visualIds)
  )
}

function expandStudyOrderTokens(studyOrderText: string, validIds: Set<string>): string[] {
  // Expand arrow-ellipsis ranges like "I1 → … → I7" or "I1 -> ... -> I7".
  let normalized = studyOrderText.replace(
    /\b([A-J])(\d+)\s*(?:→|->)\s*(?:…|\.\.\.)\s*(?:→|->)\s*\1(\d+)\b/g,
    (_match, track: string, startStr: string, endStr: string) => {
      const start = Number.parseInt(startStr, 10)
      const end = Number.parseInt(endStr, 10)
      if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return ''
      const ids: string[] = []
      for (let i = start; i <= end; i++) ids.push(`${track}${i}`)
      return ids.join(' ')
    },
  )

  // Expand dash ranges like "H1–H3", "A5–A9", "A10–A13".
  normalized = normalized.replace(
    /\b([A-J])(\d+)\s*[–—-]\s*(?:\1)?(\d+)\b/g,
    (_match, track: string, startStr: string, endStr: string) => {
      const start = Number.parseInt(startStr, 10)
      const end = Number.parseInt(endStr, 10)
      if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return ''
      const ids: string[] = []
      for (let i = start; i <= end; i++) ids.push(`${track}${i}`)
      return ids.join(' ')
    },
  )

  // Strip parenthetical wrappers such as "(A14)".
  normalized = normalized.replace(/\(([A-J][0-9]+)\)/g, '$1')

  const seen = new Set<string>()
  const order: string[] = []
  const tokenRe = /\b([A-J][0-9]+)\b/g
  let tokenMatch: RegExpExecArray | null
  while ((tokenMatch = tokenRe.exec(normalized)) !== null) {
    const id = tokenMatch[1]
    if (id && validIds.has(id) && !seen.has(id)) {
      seen.add(id)
      order.push(id)
    }
  }
  return order
}

/** Parse ~/DailyOS-Data/learning/CURRICULUM.md into tracks, lesson rows, and dependency study order. */
export function parseCurriculumMarkdown(rawMarkdown: string): CurriculumResponse {
  const lines = rawMarkdown.split(/\r?\n/)
  const tracks: CurriculumTrack[] = []
  const lessons: CurriculumLessonRow[] = []
  const studyOrderLines: string[] = []

  let currentTrack: CurriculumTrack | null = null
  let tableHeaders: string[] | null = null
  let inStudyOrder = false

  for (const rawLine of lines) {
    const line = rawLine.trim()
    const trackMatch = TRACK_HEADING_RE.exec(line)
    if (trackMatch) {
      const id = trackMatch[1] as TrackId
      const title = trackMatch[2]!.trim()
      currentTrack = { id, title, lessonCount: 0 }
      tracks.push(currentTrack)
      tableHeaders = null
      inStudyOrder = false
      continue
    }

    if (STUDY_ORDER_HEADING_RE.test(line)) {
      currentTrack = null
      tableHeaders = null
      inStudyOrder = true
      continue
    }

    if (line.startsWith('## ')) {
      currentTrack = null
      tableHeaders = null
      inStudyOrder = false
      continue
    }

    if (inStudyOrder) {
      if (line.length > 0) studyOrderLines.push(line)
      continue
    }

    if (currentTrack && line.startsWith('|') && line.endsWith('|')) {
      const cells = line
        .slice(1, -1)
        .split('|')
        .map((cell) => cell.trim())
      if (cells.length < 3) continue
      if (cells.every((cell) => TABLE_SEPARATOR_RE.test(cell))) continue

      const firstCell = cells[0] ?? ''
      if (firstCell.toLowerCase() === 'id') {
        tableHeaders = cells.map((cell) => cell.toLowerCase())
        continue
      }

      if (!LESSON_ID_RE.test(firstCell)) continue

      const title = cells[1] ?? ''
      const bookIdx = tableHeaders ? tableHeaders.indexOf('book sections') : -1
      const catIdx = tableHeaders ? tableHeaders.indexOf('cat') : -1
      const srcIdx = tableHeaders ? tableHeaders.indexOf('src') : -1

      let bookSections: string | undefined
      let catRaw: string | undefined
      let srcRaw: string | undefined

      if (bookIdx !== -1) {
        bookSections = cells[bookIdx] || undefined
        catRaw = catIdx !== -1 ? cells[catIdx] : cells[3]
        srcRaw = srcIdx !== -1 ? cells[srcIdx] : 'S'
      } else {
        catRaw = catIdx !== -1 ? cells[catIdx] : cells[2]
        srcRaw = srcIdx !== -1 ? cells[srcIdx] : cells.length >= 4 ? cells[3] : 'S'
      }

      const category: LessonCategory = CATEGORIES.has(catRaw ?? '')
        ? (catRaw as LessonCategory)
        : 'P'
      const source: LessonSource = SOURCES.has(srcRaw ?? '') ? (srcRaw as LessonSource) : 'S'

      const row: CurriculumLessonRow = {
        id: firstCell,
        title,
        track: currentTrack.id,
        trackTitle: currentTrack.title,
        category,
        source,
        studyOrder: 0,
      }
      if (bookSections) row.bookSections = bookSections

      lessons.push(row)
      currentTrack.lessonCount += 1
    }
  }

  const validIds = new Set(lessons.map((lesson) => lesson.id))
  const studyOrder = expandStudyOrderTokens(studyOrderLines.join('\n'), validIds)
  const orderMap = new Map<string, number>()
  studyOrder.forEach((id, index) => {
    orderMap.set(id, index + 1)
  })

  let fallbackOrder = studyOrder.length + 1
  for (const lesson of lessons) {
    const assigned = orderMap.get(lesson.id)
    if (assigned !== undefined) {
      lesson.studyOrder = assigned
    } else {
      lesson.studyOrder = fallbackOrder++
      studyOrder.push(lesson.id)
    }
  }

  return {
    totalLessons: lessons.length,
    tracks,
    lessons,
    studyOrder,
    rawMarkdown,
  }
}

async function handleCurriculum(res: ServerResponse): Promise<void> {
  const curriculumPath = safeResolveWithin(DATA_DIR, 'learning', 'CURRICULUM.md')
  if (!curriculumPath || !(await exists(curriculumPath))) {
    return sendJson(res, 404, { error: 'CURRICULUM.md not found' })
  }
  const rawMarkdown = await fs.readFile(curriculumPath, 'utf8')
  const parsed = parseCurriculumMarkdown(rawMarkdown)
  sendJson(res, 200, parsed)
}

function getLessonsRoot(): string {
  return path.resolve(DATA_DIR, 'learning', 'lessons')
}

async function resolveLessonFolder(
  id: string,
): Promise<{ folder: string; dir: string } | null> {
  const lessonsRoot = getLessonsRoot()
  if (!(await exists(lessonsRoot))) return null
  const entries = await fs.readdir(lessonsRoot, { withFileTypes: true })
  const matches = entries
    .filter((entry) => entry.isDirectory() && entry.name.startsWith(`${id}-`))
    .map((entry) => entry.name)
    .sort()

  const folder = matches[0]
  if (!folder) return null
  const dir = safeResolveWithin(lessonsRoot, folder)
  if (!dir) return null
  return { folder, dir }
}

async function handleLessonsList(res: ServerResponse): Promise<void> {
  const lessonsRoot = getLessonsRoot()
  if (!(await exists(lessonsRoot))) {
    return sendJson(res, 200, { lessons: [] })
  }

  const entries = await fs.readdir(lessonsRoot, { withFileTypes: true })
  const items: LessonListItem[] = []

  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const lessonDir = safeResolveWithin(lessonsRoot, entry.name)
    if (!lessonDir) continue
    const metaPath = safeResolveWithin(lessonDir, 'meta.json')
    if (!metaPath || !(await exists(metaPath))) {
      console.warn(`[daily-os] skipping lesson folder "${entry.name}": missing meta.json`)
      continue
    }

    try {
      const rawMeta = await fs.readFile(metaPath, 'utf8')
      const parsed: unknown = JSON.parse(rawMeta)
      if (!isValidLessonMeta(parsed)) {
        console.warn(`[daily-os] skipping lesson folder "${entry.name}": invalid meta.json schema`)
        continue
      }
      items.push({ folder: entry.name, meta: parsed })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      console.warn(`[daily-os] skipping lesson folder "${entry.name}": ${message}`)
    }
  }

  items.sort(
    (a, b) => a.meta.studyOrder - b.meta.studyOrder || a.meta.id.localeCompare(b.meta.id),
  )

  sendJson(res, 200, { lessons: items })
}

async function readOptionalJson<T>(filePath: string | null, label: string): Promise<T | null> {
  if (!filePath || !(await exists(filePath))) return null
  const raw = await fs.readFile(filePath, 'utf8')
  try {
    return JSON.parse(raw) as T
  } catch {
    throw new Error(`Invalid JSON in ${label}`)
  }
}

async function handleLessonDetail(res: ServerResponse, rawId: string): Promise<void> {
  if (!LESSON_ID_RE.test(rawId)) {
    return sendJson(res, 400, { error: `Invalid lesson id: ${rawId}` })
  }

  const resolved = await resolveLessonFolder(rawId)
  if (!resolved) {
    return sendJson(res, 404, { error: `Lesson ${rawId} not found` })
  }

  const metaPath = safeResolveWithin(resolved.dir, 'meta.json')
  if (!metaPath || !(await exists(metaPath))) {
    return sendJson(res, 404, { error: `meta.json missing for lesson ${rawId}` })
  }

  let metaParsed: unknown
  try {
    metaParsed = JSON.parse(await fs.readFile(metaPath, 'utf8'))
  } catch {
    return sendJson(res, 422, { error: `${resolved.folder}/meta.json contains invalid JSON` })
  }

  if (!isValidLessonMeta(metaParsed) || metaParsed.id !== rawId) {
    return sendJson(res, 422, { error: `${resolved.folder}/meta.json failed schema validation` })
  }

  const lessonMdPath = safeResolveWithin(resolved.dir, 'lesson.md')
  const visualsPath = safeResolveWithin(resolved.dir, 'visuals.json')
  const solutionsPath = safeResolveWithin(resolved.dir, 'solutions.md')
  const reviewPath = safeResolveWithin(resolved.dir, 'review.json')
  const outlinePath = safeResolveWithin(resolved.dir, 'outline.md')
  const notebookPath = safeResolveWithin(resolved.dir, 'exercises.ipynb')

  const lessonMarkdown =
    lessonMdPath && (await exists(lessonMdPath)) ? await fs.readFile(lessonMdPath, 'utf8') : ''

  let visuals: VisualsFile | null = null
  let review: ReviewFile | null = null
  try {
    visuals = await readOptionalJson<VisualsFile>(visualsPath, `${resolved.folder}/visuals.json`)
    review = await readOptionalJson<ReviewFile>(reviewPath, `${resolved.folder}/review.json`)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return sendJson(res, 422, { error: message })
  }

  const solutionsMarkdown =
    solutionsPath && (await exists(solutionsPath)) ? await fs.readFile(solutionsPath, 'utf8') : null
  const hasOutline = outlinePath !== null && (await exists(outlinePath))
  const hasNotebook = notebookPath !== null && (await exists(notebookPath))

  const payload: LessonDetailResponse = {
    folder: resolved.folder,
    meta: metaParsed,
    lessonMarkdown,
    visuals,
    solutionsMarkdown,
    review,
    hasOutline,
    hasNotebook,
  }
  sendJson(res, 200, payload)
}

async function handleLessonNotebook(res: ServerResponse, rawId: string): Promise<void> {
  if (!LESSON_ID_RE.test(rawId)) {
    return sendJson(res, 400, { error: `Invalid lesson id: ${rawId}` })
  }

  const resolved = await resolveLessonFolder(rawId)
  if (!resolved) {
    return sendJson(res, 404, { error: `Lesson ${rawId} not found` })
  }

  const notebookPath = safeResolveWithin(resolved.dir, 'exercises.ipynb')
  if (!notebookPath || !(await exists(notebookPath))) {
    return sendJson(res, 404, { error: `Notebook not found for lesson ${rawId}` })
  }

  const content = await fs.readFile(notebookPath)
  res.statusCode = 200
  res.setHeader('Content-Type', 'application/x-ipynb+json; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="${resolved.folder}-exercises.ipynb"`)
  res.setHeader('Cache-Control', 'no-store')
  res.end(content)
}

function verifyOptionalBearer(req: IncomingMessage, secret: string | undefined): boolean {
  if (!secret || secret.trim().length === 0) return true
  const auth = req.headers.authorization
  if (!auth || !auth.startsWith('Bearer ')) return false
  const provided = Buffer.from(auth.slice(7).trim(), 'utf8')
  const expected = Buffer.from(secret.trim(), 'utf8')
  if (provided.length !== expected.length) return false
  return timingSafeEqual(provided, expected)
}

async function readGamificationStateFile(): Promise<{ target: string; state: GamificationState }> {
  const target = path.join(DATA_DIR, FILES.gamification!.rel)
  if (!(await exists(target))) {
    const initial = createInitialGamificationState()
    await atomicWrite(target, `${JSON.stringify(initial, null, 2)}\n`)
    return { target, state: initial }
  }
  const raw = await fs.readFile(target, 'utf8')
  return { target, state: JSON.parse(raw) as GamificationState }
}

async function handleLocalSocialLeak(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!verifyOptionalBearer(req, process.env.DAILYOS_SHORTCUT_TOKEN)) {
    return sendJson(res, 401, { error: 'Unauthorized' })
  }

  let body: { minutes?: unknown; date?: unknown }
  try {
    const raw = await readBody(req)
    body = raw.trim() ? (JSON.parse(raw) as { minutes?: unknown; date?: unknown }) : {}
  } catch {
    return sendJson(res, 400, { error: 'Body is not valid JSON' })
  }

  const minutes = Number(body.minutes)
  if (!Number.isFinite(minutes) || minutes < 0) {
    return sendJson(res, 400, { error: 'Invalid minutes value' })
  }

  const cleanMinutes = Math.round(minutes)
  const date =
    typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
      ? body.date
      : toLocalIsoDate(new Date())

  const { target, state } = await readGamificationStateFile()
  const nowIso = new Date().toISOString()
  const existing = state.checkins[date] ?? createEmptyCheckin(date, state.profile, nowIso)
  const newBurn = calculateSocialLeakBurn(cleanMinutes)
  const deltaBurned = newBurn - existing.socialBurnedCredits

  const nextCheckin = {
    ...existing,
    socialMinutes: cleanMinutes,
    socialBurnedCredits: newBurn,
    updatedAt: nowIso,
  }

  const nextCreditsBalance = state.profile.creditsBalance - deltaBurned
  const nextLedger =
    deltaBurned !== 0
      ? [
          {
            id: `led-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
            createdAt: nowIso,
            date,
            amount: -deltaBurned,
            kind: 'social_leak' as const,
            label: `Social leak (${cleanMinutes} min)`,
            meta: { minutes: cleanMinutes, totalBurnedToday: newBurn, deltaBurned },
          },
          ...state.ledger,
        ]
      : state.ledger

  const nextState: GamificationState = {
    ...state,
    profile: {
      ...state.profile,
      creditsBalance: nextCreditsBalance,
      updatedAt: nowIso,
    },
    checkins: {
      ...state.checkins,
      [date]: nextCheckin,
    },
    ledger: nextLedger,
  }

  await atomicWrite(target, `${JSON.stringify(nextState, null, 2)}\n`)
  return sendJson(res, 200, {
    ok: true,
    date,
    minutes: cleanMinutes,
    totalBurnedToday: newBurn,
    deltaBurned,
    creditsBalance: nextCreditsBalance,
  })
}

const VALID_IOAI_DIFFICULTIES = new Set<string>(['standard', 'hard', 'olympiad'])

async function handleLocalIoaiDeliverable(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const tokenSecret = process.env.DAILYOS_IOAI_TOKEN || process.env.DAILYOS_SHORTCUT_TOKEN
  if (!verifyOptionalBearer(req, tokenSecret)) {
    return sendJson(res, 401, { error: 'Unauthorized' })
  }

  let body: {
    title?: unknown
    metricObtained?: unknown
    difficulty?: unknown
    nodeId?: unknown
    linkUrl?: unknown
    durationMinutes?: unknown
    externalId?: unknown
    notes?: unknown
    date?: unknown
  }
  try {
    const raw = await readBody(req)
    body = raw.trim() ? (JSON.parse(raw) as typeof body) : {}
  } catch {
    return sendJson(res, 400, { error: 'Body is not valid JSON' })
  }

  const title = typeof body.title === 'string' ? body.title.trim() : ''
  if (!title) {
    return sendJson(res, 400, { error: 'title is required' })
  }

  const metricObtained =
    typeof body.metricObtained === 'string' ? body.metricObtained.trim() : ''
  if (!metricObtained) {
    return sendJson(res, 400, { error: 'metricObtained is required' })
  }

  const rawDifficulty =
    body.difficulty === undefined || body.difficulty === null
      ? 'standard'
      : String(body.difficulty).trim()
  if (!VALID_IOAI_DIFFICULTIES.has(rawDifficulty)) {
    return sendJson(res, 400, { error: 'difficulty must be standard, hard, or olympiad' })
  }
  const difficulty = rawDifficulty as IoaiDifficulty

  let durationMinutes = 0
  if (body.durationMinutes !== undefined && body.durationMinutes !== null) {
    const parsedDuration = Number(body.durationMinutes)
    if (!Number.isFinite(parsedDuration) || parsedDuration < 0) {
      return sendJson(res, 400, { error: 'durationMinutes must be a non-negative number' })
    }
    durationMinutes = Math.round(parsedDuration)
  }

  const date =
    typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
      ? body.date
      : toLocalIsoDate(new Date())

  const externalId =
    typeof body.externalId === 'string' && body.externalId.trim().length > 0
      ? body.externalId.trim()
      : null

  const nodeId =
    typeof body.nodeId === 'string' && body.nodeId.trim().length > 0
      ? body.nodeId.trim()
      : null

  const linkUrl = typeof body.linkUrl === 'string' ? body.linkUrl.trim() : ''
  const notes = typeof body.notes === 'string' ? body.notes.trim() : ''

  const { target, state } = await readGamificationStateFile()
  const existingDeliverables = Array.isArray(state.ioaiDeliverables) ? state.ioaiDeliverables : []

  if (externalId !== null) {
    const existing = existingDeliverables.find((d) => d.externalId === externalId)
    if (existing) {
      return sendJson(res, 200, {
        ok: true,
        id: existing.id,
        creditsAwarded: existing.creditsAwarded,
        creditsBalance: state.profile.creditsBalance,
        deduplicated: true,
      })
    }
  }

  const nowIso = new Date().toISOString()
  const creditsAwarded = IOAI_DIFFICULTY_CREDITS[difficulty]
  const deliverableId = `ioai-del-${randomUUID()}`

  const deliverable: IoaiDeliverable = {
    id: deliverableId,
    externalId,
    date,
    createdAt: nowIso,
    title,
    nodeId,
    metricObtained,
    linkUrl,
    durationMinutes,
    difficulty,
    creditsAwarded,
    notes,
  }

  const nextCreditsBalance = state.profile.creditsBalance + creditsAwarded
  const ledgerEntry = {
    id: `led-ioai-${randomUUID()}`,
    createdAt: nowIso,
    date,
    amount: creditsAwarded,
    kind: 'ioai_deliverable' as const,
    label: `IOAI deliverable (${difficulty}): ${title}`,
    meta: {
      deliverableId,
      externalId,
      nodeId,
      difficulty,
      metricObtained,
    },
  }

  const nextState: GamificationState = {
    ...state,
    profile: {
      ...state.profile,
      creditsBalance: nextCreditsBalance,
      updatedAt: nowIso,
    },
    ioaiDeliverables: [deliverable, ...existingDeliverables],
    ledger: [ledgerEntry, ...state.ledger],
  }

  await atomicWrite(target, `${JSON.stringify(nextState, null, 2)}\n`)
  return sendJson(res, 200, {
    ok: true,
    id: deliverableId,
    creditsAwarded,
    creditsBalance: nextCreditsBalance,
  })
}

async function handleLocalWeeklyClose(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!verifyOptionalBearer(req, process.env.CRON_SECRET)) {
    return sendJson(res, 401, { error: 'Unauthorized' })
  }

  let requestedWeekKey: string | undefined
  if (req.method === 'POST') {
    try {
      const raw = await readBody(req)
      if (raw.trim()) {
        const parsed = JSON.parse(raw) as { weekKey?: unknown }
        if (typeof parsed.weekKey === 'string' && /^\d{4}-W\d{2}$/.test(parsed.weekKey)) {
          requestedWeekKey = parsed.weekKey
        }
      }
    } catch {
      return sendJson(res, 400, { error: 'Body is not valid JSON' })
    }
  }

  const now = new Date()
  const weekKey = requestedWeekKey ?? getPreviousClosedSundayWeekKey(now)
  const { target, state } = await readGamificationStateFile()
  let calendarDoc: Partial<CalendarFile> | null = null
  const calendarTarget = path.join(DATA_DIR, FILES.calendar!.rel)
  if (await exists(calendarTarget)) {
    try {
      const rawCalendar = await fs.readFile(calendarTarget, 'utf8')
      calendarDoc = JSON.parse(rawCalendar) as Partial<CalendarFile>
    } catch {
      calendarDoc = null
    }
  }
  const effectiveQuota = computeEffectiveWeeklyQuota(
    state.profile.weeklyQuota,
    weekKey,
    calendarDoc?.vacations,
  )
  const result = runWeeklyQuotaClose(
    state,
    weekKey,
    now.toISOString(),
    effectiveQuota.isReduced ? { effectiveQuotaOverride: effectiveQuota.quota } : undefined,
  )

  if (!result.skipped) {
    await atomicWrite(target, `${JSON.stringify(result.state, null, 2)}\n`)
  }

  return sendJson(res, 200, {
    ok: true,
    weekKey,
    skipped: result.skipped,
    cycle: result.cycle,
    creditsBalance: result.state.profile.creditsBalance,
    isDebtor: result.state.profile.isDebtor,
  })
}

async function handleLocalChessSync(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let body: {
    chessComUsername?: unknown
    lichessUsername?: unknown
    todayIso?: unknown
    previousLichessPuzzleGames?: unknown
    previousSyncedDate?: unknown
  }
  try {
    const raw = await readBody(req)
    body = raw.trim() ? (JSON.parse(raw) as typeof body) : {}
  } catch {
    return sendJson(res, 400, { error: 'Body is not valid JSON' })
  }

  const chessComUsername =
    typeof body.chessComUsername === 'string' ? body.chessComUsername.trim() : undefined
  const lichessUsername =
    typeof body.lichessUsername === 'string' ? body.lichessUsername.trim() : undefined
  const todayIso =
    typeof body.todayIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.todayIso)
      ? body.todayIso
      : undefined
  const previousLichessPuzzleGames =
    typeof body.previousLichessPuzzleGames === 'number' &&
    Number.isFinite(body.previousLichessPuzzleGames)
      ? body.previousLichessPuzzleGames
      : undefined
  const previousSyncedDate =
    typeof body.previousSyncedDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.previousSyncedDate)
      ? body.previousSyncedDate
      : undefined

  const snapshot = await syncChessProfiles({
    chessComUsername,
    lichessUsername,
    todayIso,
    previousLichessPuzzleGames,
    previousSyncedDate,
  })
  return sendJson(res, 200, snapshot)
}

function createMiddleware(): Connect.NextHandleFunction {
  return (req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (!url.pathname.startsWith('/api/')) return next()

    const run = async (): Promise<void> => {
      if (url.pathname === '/api/meta' && req.method === 'GET') {
        const banner = await findBannerFile()
        return sendJson(res, 200, { dataDir: DATA_DIR, hasBanner: banner !== null })
      }
      if (url.pathname === '/api/banner' && req.method === 'GET') {
        return handleBanner(res)
      }
      const gymMediaMatch = /^\/api\/gym-media\/([^/]+)$/.exec(url.pathname)
      if (gymMediaMatch?.[1]) {
        let decodedSegment: string
        try {
          decodedSegment = decodeURIComponent(gymMediaMatch[1])
        } catch {
          return sendJson(res, 400, { error: 'Invalid media path encoding' })
        }
        if (req.method === 'POST') {
          return handleGymMediaUpload(req, res, decodedSegment)
        }
        if (req.method === 'GET') {
          return handleGymMediaRead(res, decodedSegment)
        }
        return sendJson(res, 405, { error: 'Method not allowed' })
      }
      if (url.pathname === '/api/gamification/social-leak') {
        if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' })
        return handleLocalSocialLeak(req, res)
      }
      if (url.pathname === '/api/gamification/ioai-deliverable') {
        if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' })
        return handleLocalIoaiDeliverable(req, res)
      }
      if (url.pathname === '/api/gamification/weekly-close') {
        if (req.method !== 'POST' && req.method !== 'GET') {
          return sendJson(res, 405, { error: 'Method not allowed' })
        }
        return handleLocalWeeklyClose(req, res)
      }
      if (url.pathname === '/api/gamification/chess-sync') {
        if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' })
        return handleLocalChessSync(req, res)
      }
      if (url.pathname === '/api/learning/curriculum') {
        if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' })
        return handleCurriculum(res)
      }
      if (url.pathname === '/api/learning/lessons') {
        if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' })
        return handleLessonsList(res)
      }
      const notebookMatch = /^\/api\/learning\/lessons\/([^/]+)\/notebook$/.exec(url.pathname)
      if (notebookMatch?.[1]) {
        if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' })
        let decodedId: string
        try {
          decodedId = decodeURIComponent(notebookMatch[1])
        } catch {
          return sendJson(res, 400, { error: 'Invalid lesson id encoding' })
        }
        return handleLessonNotebook(res, decodedId)
      }
      const lessonMatch = /^\/api\/learning\/lessons\/([^/]+)$/.exec(url.pathname)
      if (lessonMatch?.[1]) {
        if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' })
        let decodedId: string
        try {
          decodedId = decodeURIComponent(lessonMatch[1])
        } catch {
          return sendJson(res, 400, { error: 'Invalid lesson id encoding' })
        }
        return handleLessonDetail(res, decodedId)
      }
      const match = /^\/api\/files\/([a-z-]+)$/.exec(url.pathname)
      if (match?.[1]) return handleFile(req, res, match[1])
      sendJson(res, 404, { error: 'Not found' })
    }

    run().catch((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err)
      console.error(`[daily-os] ${req.method} ${url.pathname} failed:`, message)
      if (!res.headersSent) sendJson(res, 500, { error: message })
    })
  }
}

export function dailyOsFsBridge(): Plugin {
  const setup = async (use: (fn: Connect.NextHandleFunction) => void): Promise<void> => {
    await ensureDataDir()
    console.log(`[daily-os] data dir: ${DATA_DIR}`)
    use(createMiddleware())
  }
  return {
    name: 'daily-os-fs-bridge',
    async configureServer(server) {
      await setup((fn) => server.middlewares.use(fn))
    },
    async configurePreviewServer(server) {
      await setup((fn) => server.middlewares.use(fn))
    },
  }
}
