import { randomUUID, timingSafeEqual } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { IOAI_DIFFICULTY_CREDITS } from '../../src/gamification/knowledgeEngine.ts'
import type {
  RpgIoaiDeliverableRow,
  RpgProfileRow,
} from '../../src/gamification/supabaseMapper.ts'
import type { IoaiDifficulty } from '../../src/gamification/types.ts'

const VALID_DIFFICULTIES = new Set<string>(['standard', 'hard', 'olympiad'])

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}

function verifyBearerToken(req: Request, expectedSecret: string | undefined): boolean {
  if (!expectedSecret || expectedSecret.trim().length === 0) return false
  const auth = req.headers.get('authorization')
  if (!auth || !auth.startsWith('Bearer ')) return false
  const provided = Buffer.from(auth.slice(7).trim(), 'utf8')
  const expected = Buffer.from(expectedSecret.trim(), 'utf8')
  if (provided.length !== expected.length) return false
  return timingSafeEqual(provided, expected)
}

function currentMadridDateIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

interface IoaiDeliverablePayload {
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

export async function POST(req: Request): Promise<Response> {
  const tokenSecret = process.env.DAILYOS_IOAI_TOKEN || process.env.DAILYOS_SHORTCUT_TOKEN
  if (!verifyBearerToken(req, tokenSecret)) {
    return jsonResponse(401, { error: 'Unauthorized' })
  }

  const supabaseUrl = (process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? '').trim()
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim()
  const userId = (process.env.DAILYOS_USER_ID ?? '').trim()

  if (!supabaseUrl || !serviceRoleKey || !userId) {
    return jsonResponse(500, { error: 'Missing Supabase server configuration' })
  }

  let payload: IoaiDeliverablePayload
  try {
    payload = (await req.json()) as IoaiDeliverablePayload
  } catch {
    return jsonResponse(400, { error: 'Invalid JSON request body' })
  }

  const title = typeof payload.title === 'string' ? payload.title.trim() : ''
  if (!title) {
    return jsonResponse(400, { error: 'title is required' })
  }

  const metricObtained =
    typeof payload.metricObtained === 'string' ? payload.metricObtained.trim() : ''
  if (!metricObtained) {
    return jsonResponse(400, { error: 'metricObtained is required' })
  }

  const rawDifficulty =
    payload.difficulty === undefined || payload.difficulty === null
      ? 'standard'
      : String(payload.difficulty).trim()
  if (!VALID_DIFFICULTIES.has(rawDifficulty)) {
    return jsonResponse(400, { error: 'difficulty must be standard, hard, or olympiad' })
  }
  const difficulty = rawDifficulty as IoaiDifficulty

  let durationMinutes = 0
  if (payload.durationMinutes !== undefined && payload.durationMinutes !== null) {
    const parsedDuration = Number(payload.durationMinutes)
    if (!Number.isFinite(parsedDuration) || parsedDuration < 0) {
      return jsonResponse(400, { error: 'durationMinutes must be a non-negative number' })
    }
    durationMinutes = Math.round(parsedDuration)
  }

  const date =
    typeof payload.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(payload.date)
      ? payload.date
      : currentMadridDateIso()

  const externalId =
    typeof payload.externalId === 'string' && payload.externalId.trim().length > 0
      ? payload.externalId.trim()
      : null

  const nodeId =
    typeof payload.nodeId === 'string' && payload.nodeId.trim().length > 0
      ? payload.nodeId.trim()
      : null

  const linkUrl = typeof payload.linkUrl === 'string' ? payload.linkUrl.trim() : ''
  const notes = typeof payload.notes === 'string' ? payload.notes.trim() : ''

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { data: profileRow, error: profileErr } = await supabase
    .from('rpg_profiles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle<RpgProfileRow>()

  if (profileErr) return jsonResponse(500, { error: profileErr.message })
  if (!profileRow) return jsonResponse(404, { error: 'RPG profile not initialized for user' })

  if (externalId !== null) {
    const { data: existingRow, error: existingErr } = await supabase
      .from('rpg_ioai_deliverables')
      .select('*')
      .eq('user_id', userId)
      .eq('external_id', externalId)
      .maybeSingle<RpgIoaiDeliverableRow>()

    if (existingErr) return jsonResponse(500, { error: existingErr.message })
    if (existingRow) {
      return jsonResponse(200, {
        ok: true,
        id: existingRow.id,
        creditsAwarded: existingRow.credits_awarded,
        creditsBalance: profileRow.credits_balance,
        deduplicated: true,
      })
    }
  }

  const nowIso = new Date().toISOString()
  const creditsAwarded = IOAI_DIFFICULTY_CREDITS[difficulty]
  const deliverableId = `ioai-del-${randomUUID()}`

  const { error: insertDelErr } = await supabase.from('rpg_ioai_deliverables').insert({
    id: deliverableId,
    user_id: userId,
    external_id: externalId,
    date,
    created_at: nowIso,
    title,
    node_id: nodeId,
    metric_obtained: metricObtained,
    link_url: linkUrl,
    duration_minutes: durationMinutes,
    difficulty,
    credits_awarded: creditsAwarded,
    notes,
  })

  if (insertDelErr) {
    // Handle concurrent duplicate external_id safely without double-crediting.
    if (insertDelErr.code === '23505' && externalId !== null) {
      const { data: existingRow } = await supabase
        .from('rpg_ioai_deliverables')
        .select('*')
        .eq('user_id', userId)
        .eq('external_id', externalId)
        .maybeSingle<RpgIoaiDeliverableRow>()
      if (existingRow) {
        return jsonResponse(200, {
          ok: true,
          id: existingRow.id,
          creditsAwarded: existingRow.credits_awarded,
          creditsBalance: profileRow.credits_balance,
          deduplicated: true,
        })
      }
    }
    return jsonResponse(500, { error: insertDelErr.message })
  }

  const ledgerId = `led-ioai-${randomUUID()}`
  const { error: ledgerErr } = await supabase.from('rpg_credit_ledger').insert({
    id: ledgerId,
    user_id: userId,
    created_at: nowIso,
    date,
    amount: creditsAwarded,
    kind: 'ioai_deliverable',
    label: `IOAI deliverable (${difficulty}): ${title}`,
    meta: {
      deliverableId,
      externalId,
      nodeId,
      difficulty,
      metricObtained,
    },
  })
  if (ledgerErr) return jsonResponse(500, { error: ledgerErr.message })

  const nextCreditsBalance = profileRow.credits_balance + creditsAwarded
  const { error: updateProfileErr } = await supabase
    .from('rpg_profiles')
    .update({
      credits_balance: nextCreditsBalance,
      updated_at: nowIso,
    })
    .eq('user_id', userId)
  if (updateProfileErr) return jsonResponse(500, { error: updateProfileErr.message })

  return jsonResponse(200, {
    ok: true,
    id: deliverableId,
    creditsAwarded,
    creditsBalance: nextCreditsBalance,
  })
}
