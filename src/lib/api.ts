// Dual storage client: Supabase Cloud (when configured) or local fs bridge (server/fsBridge.ts).
// Learning assets use /api/learning/* in local dev and fall back to static /learning/* exports.

import type { CurriculumResponse, LessonDetailResponse, LessonListItem } from '../types'
import { getInitialDocument } from './defaultSeed'
import { getSupabaseClient, isCloudMode } from './supabase'

export type FileKey =
  | 'schedule'
  | 'tasks'
  | 'habits'
  | 'calendar'
  | 'finances'
  | 'wishlist'
  | 'quick-notes'
  | 'learning-progress'
  | 'workouts'
  | 'subject-notes'
  | 'projects'
  | 'typing'
  | 'olympiad-drills'
  | 'whiteboard'
  | 'gamification'
  | 'pau-exercises'
  | 'dihedral-scenes'
  | 'study-notes'
  | 'custom-olympiads'
  | 'electronics-course'

export type FileKind = 'json' | 'text'

export type StorageMode = 'cloud' | 'local'

export interface SyncState {
  pending: number
  error: string | null
  lastSavedAt: number | null
}

let syncState: SyncState = { pending: 0, error: null, lastSavedAt: null }
const listeners = new Set<(s: SyncState) => void>()

const lessonFolderById: Record<string, string> = {}
let usingStaticLearning = !import.meta.env.DEV

function setSync(patch: Partial<SyncState>): void {
  syncState = { ...syncState, ...patch }
  listeners.forEach((l) => l(syncState))
}

export function getSyncState(): SyncState {
  return syncState
}

export function subscribeSync(listener: (s: SyncState) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getStorageMode(): StorageMode {
  return isCloudMode() ? 'cloud' : 'local'
}

async function errorFrom(res: Response): Promise<Error> {
  try {
    const body = (await res.json()) as { error?: string }
    return new Error(body.error ?? `HTTP ${res.status}`)
  } catch {
    return new Error(`HTTP ${res.status}`)
  }
}

async function requireCloudUser() {
  const supabase = getSupabaseClient()
  if (!supabase) throw new Error('Supabase client is not configured')
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) {
    throw new Error('Not authenticated')
  }
  return { supabase, user: data.user }
}

function serializeCloudContent(kind: FileKind, data: unknown): unknown {
  return kind === 'text' ? { text: String(data) } : data
}

function extractCloudContent<T>(kind: FileKind, content: unknown): T {
  if (kind === 'text') {
    const textVal =
      content && typeof content === 'object' && !Array.isArray(content)
        ? (content as { text?: unknown }).text
        : undefined
    return (typeof textVal === 'string' ? textVal : '') as T
  }
  return content as T
}

export async function readFile<T>(key: FileKey, kind: FileKind): Promise<T> {
  if (isCloudMode()) {
    const { supabase, user } = await requireCloudUser()
    const { data: row, error } = await supabase
      .from('user_documents')
      .select('content')
      .eq('user_id', user.id)
      .eq('doc_key', key)
      .maybeSingle()

    if (error) throw new Error(error.message)

    if (!row) {
      const initial = getInitialDocument<T>(key)
      if (key === 'schedule') {
        const { error: upsertError } = await supabase.from('user_documents').upsert(
          {
            user_id: user.id,
            doc_key: key,
            kind,
            content: serializeCloudContent(kind, initial),
          },
          { onConflict: 'user_id,doc_key' },
        )
        if (upsertError) throw new Error(upsertError.message)
      }
      return initial
    }

    return extractCloudContent<T>(kind, row.content)
  }

  const res = await fetch(`/api/files/${key}`, { cache: 'no-store' })
  if (!res.ok) throw await errorFrom(res)
  return (kind === 'json' ? await res.json() : await res.text()) as T
}

export async function writeFile(
  key: FileKey,
  kind: FileKind,
  data: unknown,
  opts: { keepalive?: boolean } = {},
): Promise<void> {
  setSync({ pending: syncState.pending + 1 })
  try {
    if (isCloudMode()) {
      const { supabase, user } = await requireCloudUser()
      const { error } = await supabase.from('user_documents').upsert(
        {
          user_id: user.id,
          doc_key: key,
          kind,
          content: serializeCloudContent(kind, data),
        },
        { onConflict: 'user_id,doc_key' },
      )
      if (error) throw new Error(error.message)
      setSync({ error: null, lastSavedAt: Date.now() })
      return
    }

    const res = await fetch(`/api/files/${key}`, {
      method: 'PUT',
      headers: { 'Content-Type': kind === 'json' ? 'application/json' : 'text/plain' },
      body: kind === 'json' ? JSON.stringify(data) : String(data),
      keepalive: opts.keepalive,
    })
    if (!res.ok) throw await errorFrom(res)
    setSync({ error: null, lastSavedAt: Date.now() })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    setSync({ error: `Could not save ${key}: ${message}` })
    throw err
  } finally {
    setSync({ pending: Math.max(0, syncState.pending - 1) })
  }
}

export async function fetchMeta(): Promise<{
  dataDir: string
  hasBanner: boolean
  mode: StorageMode
}> {
  if (isCloudMode()) {
    return { dataDir: 'Supabase Cloud', hasBanner: false, mode: 'cloud' as const }
  }
  const res = await fetch('/api/meta', { cache: 'no-store' })
  if (!res.ok) throw await errorFrom(res)
  const meta = (await res.json()) as { dataDir: string; hasBanner: boolean }
  return { ...meta, mode: 'local' as const }
}

async function fetchJsonStrict<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-store' })
  if (!res.ok) throw await errorFrom(res)
  return (await res.json()) as T
}

async function fetchLearningWithFallback<T>(apiPath: string, staticPath: string): Promise<T> {
  if (import.meta.env.DEV) {
    try {
      const data = await fetchJsonStrict<T>(apiPath)
      usingStaticLearning = false
      return data
    } catch {
      usingStaticLearning = true
    }
  }
  return fetchJsonStrict<T>(staticPath)
}

export async function fetchCurriculum(): Promise<CurriculumResponse> {
  return fetchLearningWithFallback<CurriculumResponse>(
    '/api/learning/curriculum',
    '/learning/curriculum.json',
  )
}

export async function fetchLessons(): Promise<{ lessons: LessonListItem[] }> {
  const data = await fetchLearningWithFallback<{ lessons: LessonListItem[] }>(
    '/api/learning/lessons',
    '/learning/lessons.json',
  )
  for (const item of data.lessons) {
    lessonFolderById[item.meta.id] = item.folder
  }
  return data
}

export async function fetchLessonDetail(id: string): Promise<LessonDetailResponse> {
  const encodedId = encodeURIComponent(id)
  const data = await fetchLearningWithFallback<LessonDetailResponse>(
    `/api/learning/lessons/${encodedId}`,
    `/learning/lessons/${encodedId}.json`,
  )
  lessonFolderById[data.meta.id] = data.folder
  return data
}

export function notebookDownloadUrl(id: string): string {
  const encodedId = encodeURIComponent(id)
  if (import.meta.env.DEV && !usingStaticLearning) {
    return `/api/learning/lessons/${encodedId}/notebook`
  }
  const folder = lessonFolderById[id]
  if (folder) {
    return `/learning/notebooks/${encodeURIComponent(folder)}-exercises.ipynb`
  }
  return `/api/learning/lessons/${encodedId}/notebook`
}
