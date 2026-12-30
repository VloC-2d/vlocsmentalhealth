import {
  createDefaultGymV3State,
  createSeedCatalogV3,
  type GymV3Catalog,
  type GymV3SessionLog,
  type GymV3UserState,
} from '../design-lab/gymV3Engine'
import { getSupabaseClient, isCloudMode } from './supabase'

export const ALLOWED_IMAGE_MIME_TYPES = new Set<string>([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
])

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
}

export interface GymV3Bundle {
  catalog: GymV3Catalog
  state: GymV3UserState
  sessions: GymV3SessionLog[]
  needsSqlSetup: boolean
}

interface WorkoutsFallbackDoc {
  gymV3?: {
    catalog?: GymV3Catalog
    state?: GymV3UserState
    sessions?: GymV3SessionLog[]
  }
  [key: string]: unknown
}

export function isMissingTableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const e = err as { code?: unknown; message?: unknown; status?: unknown; details?: unknown }
  const code = typeof e.code === 'string' ? e.code : ''
  const msg = typeof e.message === 'string' ? e.message : ''
  const details = typeof e.details === 'string' ? e.details : ''
  const combined = `${code} ${msg} ${details}`.toLowerCase()
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    e.status === 404 ||
    combined.includes('schema cache') ||
    combined.includes('does not exist') ||
    combined.includes('could not find the table')
  )
}

function isMissingBucketError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const e = err as { message?: unknown; statusCode?: unknown; status?: unknown; error?: unknown }
  const msg = `${String(e.message ?? '')} ${String(e.error ?? '')}`.toLowerCase()
  return (
    msg.includes('bucket not found') ||
    msg.includes('does not exist') ||
    e.statusCode === '404' ||
    e.statusCode === 404 ||
    e.status === 404
  )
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

async function readFallbackWorkoutsDoc(): Promise<WorkoutsFallbackDoc> {
  const { supabase, user } = await requireCloudUser()
  const { data, error } = await supabase
    .from('user_documents')
    .select('content')
    .eq('user_id', user.id)
    .eq('doc_key', 'workouts')
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data || !data.content || typeof data.content !== 'object' || Array.isArray(data.content)) {
    return { splits: [], sessions: [] }
  }
  return data.content as WorkoutsFallbackDoc
}

async function writeFallbackGymV3Patch(
  patch: Partial<NonNullable<WorkoutsFallbackDoc['gymV3']>>,
): Promise<void> {
  const { supabase, user } = await requireCloudUser()
  const doc = await readFallbackWorkoutsDoc()
  const nextDoc: WorkoutsFallbackDoc = {
    ...doc,
    gymV3: {
      ...(doc.gymV3 ?? {}),
      ...patch,
    },
  }
  const { error } = await supabase.from('user_documents').upsert(
    {
      user_id: user.id,
      doc_key: 'workouts',
      kind: 'json',
      content: nextDoc,
    },
    { onConflict: 'user_id,doc_key' },
  )
  if (error) throw new Error(error.message)
}

function isPopulatedCatalog(val: unknown): val is GymV3Catalog {
  if (!val || typeof val !== 'object') return false
  const c = val as Partial<GymV3Catalog>
  const hasEjercicios =
    c.ejercicios !== null &&
    typeof c.ejercicios === 'object' &&
    Object.keys(c.ejercicios).length > 0
  const hasRutinas =
    c.rutinas !== null && typeof c.rutinas === 'object' && Object.keys(c.rutinas).length > 0
  return hasEjercicios && hasRutinas
}

function normalizeState(raw: unknown, catalog: GymV3Catalog): GymV3UserState {
  const defaults = createDefaultGymV3State(catalog)
  if (!raw || typeof raw !== 'object') return defaults
  const r = raw as Partial<GymV3UserState>
  return {
    rutina_activa_id:
      typeof r.rutina_activa_id === 'string' && catalog.rutinas[r.rutina_activa_id]
        ? r.rutina_activa_id
        : defaults.rutina_activa_id,
    dias_disponibles_semana:
      typeof r.dias_disponibles_semana === 'number' && Number.isFinite(r.dias_disponibles_semana)
        ? r.dias_disponibles_semana
        : defaults.dias_disponibles_semana,
    semana_mesociclo:
      typeof r.semana_mesociclo === 'number' && Number.isFinite(r.semana_mesociclo)
        ? Math.max(1, Math.round(r.semana_mesociclo))
        : defaults.semana_mesociclo,
    fecha_inicio_mesociclo:
      typeof r.fecha_inicio_mesociclo === 'string' ? r.fecha_inicio_mesociclo : null,
    cursor_rotacion:
      typeof r.cursor_rotacion === 'number' && Number.isFinite(r.cursor_rotacion)
        ? Math.max(0, Math.round(r.cursor_rotacion))
        : 0,
    checked_by_date:
      r.checked_by_date && typeof r.checked_by_date === 'object' && !Array.isArray(r.checked_by_date)
        ? r.checked_by_date
        : {},
    alt_overrides:
      r.alt_overrides && typeof r.alt_overrides === 'object' && !Array.isArray(r.alt_overrides)
        ? r.alt_overrides
        : {},
  }
}

async function fetchLocalJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-store' })
  if (!res.ok) {
    let msg = `HTTP ${res.status}`
    try {
      const body = (await res.json()) as { error?: string }
      if (body.error) msg = body.error
    } catch {
      // ignore parse failure
    }
    throw new Error(msg)
  }
  return (await res.json()) as T
}

async function putLocalJson(url: string, data: unknown): Promise<void> {
  const res = await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  if (!res.ok) {
    let msg = `HTTP ${res.status}`
    try {
      const body = (await res.json()) as { error?: string }
      if (body.error) msg = body.error
    } catch {
      // ignore parse failure
    }
    throw new Error(msg)
  }
}

export async function loadGymV3Bundle(): Promise<GymV3Bundle> {
  if (isCloudMode()) {
    const { supabase, user } = await requireCloudUser()

    const [catalogRes, stateRes, sessionsRes] = await Promise.all([
      supabase
        .from('gym_v3_catalog')
        .select('schema_version, ejercicios, rutinas')
        .eq('user_id', user.id)
        .maybeSingle(),
      supabase
        .from('gym_v3_state')
        .select(
          'rutina_activa_id, dias_disponibles_semana, semana_mesociclo, fecha_inicio_mesociclo, cursor_rotacion, checked_by_date, alt_overrides',
        )
        .eq('user_id', user.id)
        .maybeSingle(),
      supabase
        .from('gym_v3_sessions')
        .select(
          'id, fecha, rutina_id, sesion_id, etiqueta_dia, titulo_sesion, ejercicios_checkeados, created_at',
        )
        .eq('user_id', user.id)
        .order('fecha', { ascending: false })
        .order('created_at', { ascending: false }),
    ])

    const anyMissingTable =
      isMissingTableError(catalogRes.error) ||
      isMissingTableError(stateRes.error) ||
      isMissingTableError(sessionsRes.error)

    if (anyMissingTable) {
      const fallbackDoc = await readFallbackWorkoutsDoc()
      const stored = fallbackDoc.gymV3
      const catalog = isPopulatedCatalog(stored?.catalog)
        ? stored.catalog
        : createSeedCatalogV3()
      const state = normalizeState(stored?.state, catalog)
      const sessions = Array.isArray(stored?.sessions) ? stored.sessions : []

      if (!isPopulatedCatalog(stored?.catalog)) {
        await writeFallbackGymV3Patch({ catalog, state, sessions })
      }

      return { catalog, state, sessions, needsSqlSetup: true }
    }

    if (catalogRes.error) throw new Error(catalogRes.error.message)
    if (stateRes.error) throw new Error(stateRes.error.message)
    if (sessionsRes.error) throw new Error(sessionsRes.error.message)

    let catalog: GymV3Catalog
    if (catalogRes.data && isPopulatedCatalog(catalogRes.data)) {
      catalog = {
        schema_version: '3.0',
        ejercicios: catalogRes.data.ejercicios,
        rutinas: catalogRes.data.rutinas,
      }
    } else {
      catalog = createSeedCatalogV3()
      const { error: upsertErr } = await supabase.from('gym_v3_catalog').upsert(
        {
          user_id: user.id,
          schema_version: '3.0',
          ejercicios: catalog.ejercicios,
          rutinas: catalog.rutinas,
        },
        { onConflict: 'user_id' },
      )
      if (upsertErr) throw new Error(upsertErr.message)
    }

    const state = normalizeState(stateRes.data, catalog)
    const sessions: GymV3SessionLog[] = Array.isArray(sessionsRes.data)
      ? sessionsRes.data.map((row) => ({
          id: String(row.id),
          fecha: String(row.fecha),
          rutina_id: String(row.rutina_id),
          sesion_id: String(row.sesion_id),
          etiqueta_dia: String(row.etiqueta_dia ?? ''),
          titulo_sesion: String(row.titulo_sesion ?? ''),
          ejercicios_checkeados: Array.isArray(row.ejercicios_checkeados)
            ? (row.ejercicios_checkeados as string[])
            : [],
          created_at: typeof row.created_at === 'string' ? row.created_at : undefined,
        }))
      : []

    return { catalog, state, sessions, needsSqlSetup: false }
  }

  // Local mode via fsBridge
  const [rawCatalog, rawState, rawSessions] = await Promise.all([
    fetchLocalJson<unknown>('/api/files/gym-catalog'),
    fetchLocalJson<unknown>('/api/files/gym-state'),
    fetchLocalJson<unknown>('/api/files/gym-sessions'),
  ])

  let catalog: GymV3Catalog
  if (isPopulatedCatalog(rawCatalog)) {
    catalog = {
      schema_version: '3.0',
      ejercicios: rawCatalog.ejercicios,
      rutinas: rawCatalog.rutinas,
    }
  } else {
    catalog = createSeedCatalogV3()
    await putLocalJson('/api/files/gym-catalog', catalog)
  }

  const state = normalizeState(rawState, catalog)
  const sessions = Array.isArray(rawSessions) ? (rawSessions as GymV3SessionLog[]) : []

  return { catalog, state, sessions, needsSqlSetup: false }
}

export async function saveGymV3Catalog(
  catalog: GymV3Catalog,
  needsSqlSetup = false,
): Promise<void> {
  if (isCloudMode()) {
    if (needsSqlSetup) {
      await writeFallbackGymV3Patch({ catalog })
      return
    }
    const { supabase, user } = await requireCloudUser()
    const { error } = await supabase.from('gym_v3_catalog').upsert(
      {
        user_id: user.id,
        schema_version: '3.0',
        ejercicios: catalog.ejercicios,
        rutinas: catalog.rutinas,
      },
      { onConflict: 'user_id' },
    )
    if (error) {
      if (isMissingTableError(error)) {
        await writeFallbackGymV3Patch({ catalog })
        return
      }
      throw new Error(error.message)
    }
    return
  }

  await putLocalJson('/api/files/gym-catalog', catalog)
}

export async function saveGymV3State(
  state: GymV3UserState,
  needsSqlSetup = false,
): Promise<void> {
  if (isCloudMode()) {
    if (needsSqlSetup) {
      await writeFallbackGymV3Patch({ state })
      return
    }
    const { supabase, user } = await requireCloudUser()
    const { error } = await supabase.from('gym_v3_state').upsert(
      {
        user_id: user.id,
        rutina_activa_id: state.rutina_activa_id,
        dias_disponibles_semana: state.dias_disponibles_semana,
        semana_mesociclo: state.semana_mesociclo,
        fecha_inicio_mesociclo: state.fecha_inicio_mesociclo,
        cursor_rotacion: state.cursor_rotacion,
        checked_by_date: state.checked_by_date,
        alt_overrides: state.alt_overrides,
      },
      { onConflict: 'user_id' },
    )
    if (error) {
      if (isMissingTableError(error)) {
        await writeFallbackGymV3Patch({ state })
        return
      }
      throw new Error(error.message)
    }
    return
  }

  await putLocalJson('/api/files/gym-state', state)
}

export async function insertGymV3Session(
  session: GymV3SessionLog,
  allSessionsAfterInsert: GymV3SessionLog[],
  needsSqlSetup = false,
): Promise<GymV3SessionLog> {
  if (isCloudMode()) {
    if (needsSqlSetup) {
      await writeFallbackGymV3Patch({ sessions: allSessionsAfterInsert })
      return session
    }
    const { supabase, user } = await requireCloudUser()
    const { data, error } = await supabase
      .from('gym_v3_sessions')
      .insert({
        id: session.id,
        user_id: user.id,
        fecha: session.fecha,
        rutina_id: session.rutina_id,
        sesion_id: session.sesion_id,
        etiqueta_dia: session.etiqueta_dia,
        titulo_sesion: session.titulo_sesion,
        ejercicios_checkeados: session.ejercicios_checkeados,
      })
      .select(
        'id, fecha, rutina_id, sesion_id, etiqueta_dia, titulo_sesion, ejercicios_checkeados, created_at',
      )
      .single()

    if (error) {
      if (isMissingTableError(error)) {
        await writeFallbackGymV3Patch({ sessions: allSessionsAfterInsert })
        return session
      }
      throw new Error(error.message)
    }

    return {
      id: String(data.id),
      fecha: String(data.fecha),
      rutina_id: String(data.rutina_id),
      sesion_id: String(data.sesion_id),
      etiqueta_dia: String(data.etiqueta_dia ?? ''),
      titulo_sesion: String(data.titulo_sesion ?? ''),
      ejercicios_checkeados: Array.isArray(data.ejercicios_checkeados)
        ? (data.ejercicios_checkeados as string[])
        : [],
      created_at: typeof data.created_at === 'string' ? data.created_at : undefined,
    }
  }

  await putLocalJson('/api/files/gym-sessions', allSessionsAfterInsert)
  return session
}

export async function deleteGymV3Session(
  sessionId: string,
  allSessionsAfterDelete: GymV3SessionLog[],
  needsSqlSetup = false,
): Promise<void> {
  if (isCloudMode()) {
    if (needsSqlSetup) {
      await writeFallbackGymV3Patch({ sessions: allSessionsAfterDelete })
      return
    }
    const { supabase, user } = await requireCloudUser()
    const { error } = await supabase
      .from('gym_v3_sessions')
      .delete()
      .eq('id', sessionId)
      .eq('user_id', user.id)
    if (error) {
      if (isMissingTableError(error)) {
        await writeFallbackGymV3Patch({ sessions: allSessionsAfterDelete })
        return
      }
      throw new Error(error.message)
    }
    return
  }

  await putLocalJson('/api/files/gym-sessions', allSessionsAfterDelete)
}

export async function uploadExerciseImage(
  exerciseId: string,
  file: File,
): Promise<{ url: string }> {
  if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
    throw new Error('Unsupported image type. Use JPEG, PNG, WebP, or AVIF.')
  }
  if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
    throw new Error('Image must be between 1 byte and 5 MB.')
  }

  const ext = MIME_TO_EXT[file.type] ?? 'jpg'

  if (isCloudMode()) {
    const { supabase, user } = await requireCloudUser()
    const objectPath = `${user.id}/${exerciseId}-${Date.now()}.${ext}`
    const { error } = await supabase.storage.from('gym-exercises').upload(objectPath, file, {
      contentType: file.type,
      upsert: false,
    })
    if (error) {
      if (isMissingBucketError(error)) {
        throw new Error(
          "Storage bucket 'gym-exercises' not found. Run supabase/gym_v3.sql in Supabase SQL Editor.",
        )
      }
      throw new Error(error.message)
    }
    const { data: publicData } = supabase.storage.from('gym-exercises').getPublicUrl(objectPath)
    if (!publicData?.publicUrl) {
      throw new Error('Failed to resolve public URL for uploaded image.')
    }
    return { url: publicData.publicUrl }
  }

  const res = await fetch(`/api/gym-media/${encodeURIComponent(exerciseId)}`, {
    method: 'POST',
    headers: { 'Content-Type': file.type },
    body: file,
  })
  if (!res.ok) {
    let msg = `HTTP ${res.status}`
    try {
      const body = (await res.json()) as { error?: string }
      if (body.error) msg = body.error
    } catch {
      // ignore parse failure
    }
    throw new Error(msg)
  }
  const payload = (await res.json()) as { url?: string }
  if (!payload.url) throw new Error('Upload succeeded but server did not return a URL.')
  return { url: payload.url }
}
