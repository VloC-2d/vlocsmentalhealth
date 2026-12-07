// Thin client for the local fs bridge (server/fsBridge.ts).
// Every piece of user data is read from / written to real files in ~/DailyOS-Data.

import type { CurriculumResponse, LessonDetailResponse, LessonListItem } from '../types'

export type FileKey =
  | 'schedule'
  | 'tasks'
  | 'habits'
  | 'calendar'
  | 'finances'
  | 'wishlist'
  | 'quick-notes'
  | 'learning-progress'

export type FileKind = 'json' | 'text'

export interface SyncState {
  pending: number
  error: string | null
  lastSavedAt: number | null
}

let syncState: SyncState = { pending: 0, error: null, lastSavedAt: null }
const listeners = new Set<(s: SyncState) => void>()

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

async function errorFrom(res: Response): Promise<Error> {
  try {
    const body = (await res.json()) as { error?: string }
    return new Error(body.error ?? `HTTP ${res.status}`)
  } catch {
    return new Error(`HTTP ${res.status}`)
  }
}

export async function readFile<T>(key: FileKey, kind: FileKind): Promise<T> {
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

export async function fetchMeta(): Promise<{ dataDir: string; hasBanner: boolean }> {
  const res = await fetch('/api/meta', { cache: 'no-store' })
  if (!res.ok) throw await errorFrom(res)
  return (await res.json()) as { dataDir: string; hasBanner: boolean }
}

export async function fetchCurriculum(): Promise<CurriculumResponse> {
  const res = await fetch('/api/learning/curriculum', { cache: 'no-store' })
  if (!res.ok) throw await errorFrom(res)
  return (await res.json()) as CurriculumResponse
}

export async function fetchLessons(): Promise<{ lessons: LessonListItem[] }> {
  const res = await fetch('/api/learning/lessons', { cache: 'no-store' })
  if (!res.ok) throw await errorFrom(res)
  return (await res.json()) as { lessons: LessonListItem[] }
}

export async function fetchLessonDetail(id: string): Promise<LessonDetailResponse> {
  const res = await fetch(`/api/learning/lessons/${encodeURIComponent(id)}`, { cache: 'no-store' })
  if (!res.ok) throw await errorFrom(res)
  return (await res.json()) as LessonDetailResponse
}

export function notebookDownloadUrl(id: string): string {
  return `/api/learning/lessons/${encodeURIComponent(id)}/notebook`
}
