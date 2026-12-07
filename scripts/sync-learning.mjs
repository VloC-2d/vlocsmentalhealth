import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PROJECT_ROOT = path.resolve(__dirname, '..')
const DATA_DIR = path.resolve(
  process.env.DAILYOS_DATA_DIR ?? path.join(os.homedir(), 'DailyOS-Data'),
)
const OUT_DIR = path.join(PROJECT_ROOT, 'public', 'learning')

const LESSON_ID_RE = /^[A-J][0-9]+$/
const TRACK_HEADING_RE = /^##\s+Track\s+([A-J])\s+[—–-]\s+(.+?)\s*\((\d+)\)\s*$/
const STUDY_ORDER_HEADING_RE = /^##\s+Study order\b/i
const TABLE_SEPARATOR_RE = /^:?-{2,}:?$/

const TRACK_IDS = new Set(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'])
const CATEGORIES = new Set(['T', 'P', 'B', 'M', 'H'])
const SOURCES = new Set(['S', 'C', 'M'])
const LIFECYCLE_STATUSES = new Set(['outline', 'draft', 'ready'])

async function exists(target) {
  try {
    await fs.access(target)
    return true
  } catch {
    return false
  }
}

function safeResolveWithin(rootDir, ...segments) {
  const resolvedRoot = path.resolve(rootDir)
  const resolvedTarget = path.resolve(resolvedRoot, ...segments)
  if (!resolvedTarget.startsWith(resolvedRoot + path.sep)) return null
  return resolvedTarget
}

function isValidLessonMeta(value) {
  if (value === null || typeof value !== 'object') return false
  return (
    value.schemaVersion === 1 &&
    typeof value.id === 'string' &&
    LESSON_ID_RE.test(value.id) &&
    typeof value.slug === 'string' &&
    value.slug.length > 0 &&
    typeof value.title === 'string' &&
    value.title.length > 0 &&
    typeof value.track === 'string' &&
    TRACK_IDS.has(value.track) &&
    typeof value.trackTitle === 'string' &&
    typeof value.studyOrder === 'number' &&
    Number.isFinite(value.studyOrder) &&
    typeof value.category === 'string' &&
    CATEGORIES.has(value.category) &&
    typeof value.source === 'string' &&
    SOURCES.has(value.source) &&
    typeof value.status === 'string' &&
    LIFECYCLE_STATUSES.has(value.status) &&
    Array.isArray(value.prerequisites) &&
    typeof value.estimatedReadingMinutes === 'number' &&
    typeof value.estimatedPracticeMinutes === 'number' &&
    Array.isArray(value.datasets) &&
    Array.isArray(value.objectives) &&
    Array.isArray(value.syllabusTags) &&
    typeof value.hasNotebook === 'boolean' &&
    Array.isArray(value.visualIds)
  )
}

function expandStudyOrderTokens(studyOrderText, validIds) {
  let normalized = studyOrderText.replace(
    /\b([A-J])(\d+)\s*(?:→|->)\s*(?:…|\.\.\.)\s*(?:→|->)\s*\1(\d+)\b/g,
    (_match, track, startStr, endStr) => {
      const start = Number.parseInt(startStr, 10)
      const end = Number.parseInt(endStr, 10)
      if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return ''
      const ids = []
      for (let i = start; i <= end; i++) ids.push(`${track}${i}`)
      return ids.join(' ')
    },
  )

  normalized = normalized.replace(
    /\b([A-J])(\d+)\s*[–—-]\s*(?:\1)?(\d+)\b/g,
    (_match, track, startStr, endStr) => {
      const start = Number.parseInt(startStr, 10)
      const end = Number.parseInt(endStr, 10)
      if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return ''
      const ids = []
      for (let i = start; i <= end; i++) ids.push(`${track}${i}`)
      return ids.join(' ')
    },
  )

  normalized = normalized.replace(/\(([A-J][0-9]+)\)/g, '$1')

  const seen = new Set()
  const order = []
  const tokenRe = /\b([A-J][0-9]+)\b/g
  let tokenMatch
  while ((tokenMatch = tokenRe.exec(normalized)) !== null) {
    const id = tokenMatch[1]
    if (id && validIds.has(id) && !seen.has(id)) {
      seen.add(id)
      order.push(id)
    }
  }
  return order
}

function parseCurriculumMarkdown(rawMarkdown) {
  const lines = rawMarkdown.split(/\r?\n/)
  const tracks = []
  const lessons = []
  const studyOrderLines = []

  let currentTrack = null
  let tableHeaders = null
  let inStudyOrder = false

  for (const rawLine of lines) {
    const line = rawLine.trim()
    const trackMatch = TRACK_HEADING_RE.exec(line)
    if (trackMatch) {
      const id = trackMatch[1]
      const title = trackMatch[2].trim()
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

      let bookSections
      let catRaw
      let srcRaw

      if (bookIdx !== -1) {
        bookSections = cells[bookIdx] || undefined
        catRaw = catIdx !== -1 ? cells[catIdx] : cells[3]
        srcRaw = srcIdx !== -1 ? cells[srcIdx] : 'S'
      } else {
        catRaw = catIdx !== -1 ? cells[catIdx] : cells[2]
        srcRaw = srcIdx !== -1 ? cells[srcIdx] : cells.length >= 4 ? cells[3] : 'S'
      }

      const category = CATEGORIES.has(catRaw ?? '') ? catRaw : 'P'
      const source = SOURCES.has(srcRaw ?? '') ? srcRaw : 'S'

      const row = {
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
  const orderMap = new Map()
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

async function readOptionalJson(filePath, label) {
  if (!filePath || !(await exists(filePath))) return null
  const raw = await fs.readFile(filePath, 'utf8')
  try {
    return JSON.parse(raw)
  } catch {
    throw new Error(`Invalid JSON in ${label}`)
  }
}

async function writeJson(target, value) {
  await fs.mkdir(path.dirname(target), { recursive: true })
  await fs.writeFile(target, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

async function main() {
  const curriculumPath = safeResolveWithin(DATA_DIR, 'learning', 'CURRICULUM.md')
  if (!curriculumPath || !(await exists(curriculumPath))) {
    throw new Error(`CURRICULUM.md not found at ${curriculumPath ?? DATA_DIR}`)
  }

  const rawMarkdown = await fs.readFile(curriculumPath, 'utf8')
  const curriculum = parseCurriculumMarkdown(rawMarkdown)

  const lessonsRoot = path.resolve(DATA_DIR, 'learning', 'lessons')
  const items = []
  const details = []

  if (await exists(lessonsRoot)) {
    const entries = await fs.readdir(lessonsRoot, { withFileTypes: true })
    entries.sort((a, b) => a.name.localeCompare(b.name))

    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const lessonDir = safeResolveWithin(lessonsRoot, entry.name)
      if (!lessonDir) continue

      const metaPath = safeResolveWithin(lessonDir, 'meta.json')
      if (!metaPath || !(await exists(metaPath))) {
        console.warn(`[sync:learning] skipping "${entry.name}": missing meta.json`)
        continue
      }

      let metaParsed
      try {
        metaParsed = JSON.parse(await fs.readFile(metaPath, 'utf8'))
      } catch (err) {
        console.warn(
          `[sync:learning] skipping "${entry.name}": invalid JSON in meta.json (${err instanceof Error ? err.message : String(err)})`,
        )
        continue
      }

      if (!isValidLessonMeta(metaParsed) || !entry.name.startsWith(`${metaParsed.id}-`)) {
        console.warn(`[sync:learning] skipping "${entry.name}": invalid meta.json schema`)
        continue
      }

      const lessonMdPath = safeResolveWithin(lessonDir, 'lesson.md')
      const visualsPath = safeResolveWithin(lessonDir, 'visuals.json')
      const solutionsPath = safeResolveWithin(lessonDir, 'solutions.md')
      const reviewPath = safeResolveWithin(lessonDir, 'review.json')
      const outlinePath = safeResolveWithin(lessonDir, 'outline.md')
      const notebookPath = safeResolveWithin(lessonDir, 'exercises.ipynb')

      const lessonMarkdown =
        lessonMdPath && (await exists(lessonMdPath)) ? await fs.readFile(lessonMdPath, 'utf8') : ''
      const visuals = await readOptionalJson(visualsPath, `${entry.name}/visuals.json`)
      const review = await readOptionalJson(reviewPath, `${entry.name}/review.json`)
      const solutionsMarkdown =
        solutionsPath && (await exists(solutionsPath))
          ? await fs.readFile(solutionsPath, 'utf8')
          : null
      const hasOutline = outlinePath !== null && (await exists(outlinePath))
      const hasNotebook = notebookPath !== null && (await exists(notebookPath))

      items.push({ folder: entry.name, meta: metaParsed })
      details.push({
        folder: entry.name,
        notebookPath: hasNotebook ? notebookPath : null,
        payload: {
          folder: entry.name,
          meta: metaParsed,
          lessonMarkdown,
          visuals,
          solutionsMarkdown,
          review,
          hasOutline,
          hasNotebook,
        },
      })
    }
  }

  items.sort((a, b) => a.meta.studyOrder - b.meta.studyOrder || a.meta.id.localeCompare(b.meta.id))

  await fs.rm(OUT_DIR, { recursive: true, force: true })
  await fs.mkdir(path.join(OUT_DIR, 'lessons'), { recursive: true })
  await fs.mkdir(path.join(OUT_DIR, 'notebooks'), { recursive: true })

  await writeJson(path.join(OUT_DIR, 'curriculum.json'), curriculum)
  await writeJson(path.join(OUT_DIR, 'lessons.json'), { lessons: items })

  let notebooksCopied = 0
  for (const detail of details) {
    const id = detail.payload.meta.id
    await writeJson(path.join(OUT_DIR, 'lessons', `${id}.json`), detail.payload)
    if (detail.notebookPath) {
      await fs.copyFile(
        detail.notebookPath,
        path.join(OUT_DIR, 'notebooks', `${detail.folder}-exercises.ipynb`),
      )
      notebooksCopied += 1
    }
  }

  console.log(
    `[sync:learning] exported ${curriculum.totalLessons} curriculum rows (${curriculum.tracks.length} tracks, ${curriculum.studyOrder.length} studyOrder) and ${items.length} lessons (${notebooksCopied} notebooks) to ${OUT_DIR}`,
  )
}

main().catch((err) => {
  console.error('[sync:learning] failed:', err instanceof Error ? err.message : String(err))
  process.exitCode = 1
})
