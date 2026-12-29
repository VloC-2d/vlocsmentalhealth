import { timingSafeEqual } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import {
  getPreviousClosedSundayWeekKey,
  runWeeklyQuotaClose,
} from '../../src/gamification/engine.ts'
import { computeEffectiveWeeklyQuota } from '../../src/gamification/planningBridge.ts'
import { createInitialGamificationState } from '../../src/gamification/seed.ts'
import type { CalendarFile } from '../../src/types.ts'
import {
  comebackFromRow,
  comebackToRow,
  examFromRow,
  ledgerFromRow,
  ledgerToRow,
  profileFromRow,
  profileToRow,
  weeklyCycleFromRow,
  weeklyCycleToRow,
  type RpgComebackRow,
  type RpgCreditLedgerRow,
  type RpgExamRow,
  type RpgProfileRow,
  type RpgWeeklyCycleRow,
} from '../../src/gamification/supabaseMapper.ts'
import type { GamificationState } from '../../src/gamification/types.ts'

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

async function handleWeeklyClose(req: Request, requestedWeekKey?: string): Promise<Response> {
  if (!verifyBearerToken(req, process.env.CRON_SECRET)) {
    return jsonResponse(401, { error: 'Unauthorized' })
  }

  const supabaseUrl = (process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? '').trim()
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim()
  const userId = (process.env.DAILYOS_USER_ID ?? '').trim()

  if (!supabaseUrl || !serviceRoleKey || !userId) {
    return jsonResponse(500, { error: 'Missing Supabase server configuration' })
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const [
    { data: profileRow, error: profileErr },
    { data: cycleRows, error: cycleErr },
    { data: examRows, error: examErr },
    { data: ledgerRows, error: ledgerErr },
    { data: comebackRows, error: comebackErr },
    { data: calendarDocRow, error: calendarErr },
  ] = await Promise.all([
    supabase
      .from('rpg_profiles')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle<RpgProfileRow>(),
    supabase
      .from('rpg_weekly_cycles')
      .select('*')
      .eq('user_id', userId)
      .order('closed_at', { ascending: false })
      .returns<RpgWeeklyCycleRow[]>(),
    supabase
      .from('rpg_exams')
      .select('*')
      .eq('user_id', userId)
      .returns<RpgExamRow[]>(),
    supabase
      .from('rpg_credit_ledger')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(200)
      .returns<RpgCreditLedgerRow[]>(),
    supabase
      .from('rpg_comebacks')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .returns<RpgComebackRow[]>(),
    supabase
      .from('user_documents')
      .select('content')
      .eq('user_id', userId)
      .eq('doc_key', 'calendar')
      .maybeSingle<{ content: Partial<CalendarFile> | null }>(),
  ])

  if (profileErr) return jsonResponse(500, { error: profileErr.message })
  if (cycleErr) return jsonResponse(500, { error: cycleErr.message })
  if (examErr) return jsonResponse(500, { error: examErr.message })
  if (ledgerErr) return jsonResponse(500, { error: ledgerErr.message })
  if (comebackErr) return jsonResponse(500, { error: comebackErr.message })
  if (calendarErr) return jsonResponse(500, { error: calendarErr.message })

  if (!profileRow) {
    return jsonResponse(200, { ok: true, skipped: true, reason: 'profile_not_seeded' })
  }

  const base = createInitialGamificationState()
  const state: GamificationState = {
    ...base,
    profile: profileFromRow(profileRow),
    weeklyCycles: (cycleRows ?? []).map(weeklyCycleFromRow),
    exams: (examRows ?? []).map(examFromRow),
    ledger: (ledgerRows ?? []).map(ledgerFromRow),
    comebacks: (comebackRows ?? []).map(comebackFromRow),
  }

  const now = new Date()
  const weekKey = requestedWeekKey ?? getPreviousClosedSundayWeekKey(now)
  const effectiveQuota = computeEffectiveWeeklyQuota(
    state.profile.weeklyQuota,
    weekKey,
    calendarDocRow?.content?.vacations,
  )
  const result = runWeeklyQuotaClose(
    state,
    weekKey,
    now.toISOString(),
    effectiveQuota.isReduced ? { effectiveQuotaOverride: effectiveQuota.quota } : undefined,
  )

  if (result.skipped) {
    return jsonResponse(200, {
      ok: true,
      weekKey,
      skipped: true,
      creditsBalance: state.profile.creditsBalance,
      isDebtor: state.profile.isDebtor,
    })
  }

  const { state: nextState, cycle } = result

  // Persist profile
  const { error: saveProfileErr } = await supabase
    .from('rpg_profiles')
    .upsert(profileToRow(userId, nextState.profile), { onConflict: 'user_id' })
  if (saveProfileErr) return jsonResponse(500, { error: saveProfileErr.message })

  // Persist new cycle
  if (cycle) {
    const { error: saveCycleErr } = await supabase
      .from('rpg_weekly_cycles')
      .insert(weeklyCycleToRow(userId, cycle))
    if (saveCycleErr) return jsonResponse(500, { error: saveCycleErr.message })
  }

  // Persist collateral updates on exams if any changed
  for (const exam of nextState.exams) {
    const prev = state.exams.find((e) => e.id === exam.id)
    if (prev && prev.usedAsQuotaCollateral !== exam.usedAsQuotaCollateral) {
      const { error: examUpdateErr } = await supabase
        .from('rpg_exams')
        .update({ used_as_quota_collateral: exam.usedAsQuotaCollateral })
        .eq('id', exam.id)
        .eq('user_id', userId)
      if (examUpdateErr) return jsonResponse(500, { error: examUpdateErr.message })
    }
  }

  // Persist new ledger entries
  const existingLedgerIds = new Set(state.ledger.map((l) => l.id))
  const insertedLedger = nextState.ledger.filter((l) => !existingLedgerIds.has(l.id))
  if (insertedLedger.length > 0) {
    const { error: insertLedgerErr } = await supabase
      .from('rpg_credit_ledger')
      .insert(insertedLedger.map((entry) => ledgerToRow(userId, entry)))
    if (insertLedgerErr) return jsonResponse(500, { error: insertLedgerErr.message })
  }

  // Persist resolved_at updates for any older unresolved quota comebacks closed/replaced
  for (const prevCb of state.comebacks) {
    const nextCb = nextState.comebacks.find((c) => c.id === prevCb.id)
    if (nextCb && nextCb.resolvedAt !== prevCb.resolvedAt) {
      const { error: updateComebackErr } = await supabase
        .from('rpg_comebacks')
        .update({
          status: nextCb.status,
          resolved_at: nextCb.resolvedAt,
        })
        .eq('id', nextCb.id)
        .eq('user_id', userId)
      if (updateComebackErr) return jsonResponse(500, { error: updateComebackErr.message })
    }
  }

  // Persist newly created comeback contract if quota failed
  const existingComebackIds = new Set(state.comebacks.map((c) => c.id))
  const insertedComebacks = nextState.comebacks.filter((c) => !existingComebackIds.has(c.id))
  if (insertedComebacks.length > 0) {
    const { error: insertComebackErr } = await supabase
      .from('rpg_comebacks')
      .insert(insertedComebacks.map((cb) => comebackToRow(userId, cb)))
    if (insertComebackErr) return jsonResponse(500, { error: insertComebackErr.message })
  }

  return jsonResponse(200, {
    ok: true,
    weekKey,
    skipped: false,
    cycle,
    creditsBalance: nextState.profile.creditsBalance,
    isDebtor: nextState.profile.isDebtor,
  })
}

export async function GET(req: Request): Promise<Response> {
  const url = new URL(req.url)
  const rawWeekKey = url.searchParams.get('weekKey')
  const weekKey =
    rawWeekKey && /^\d{4}-W\d{2}$/.test(rawWeekKey) ? rawWeekKey : undefined
  return handleWeeklyClose(req, weekKey)
}

export async function POST(req: Request): Promise<Response> {
  let weekKey: string | undefined
  try {
    const text = await req.text()
    if (text.trim()) {
      const parsed = JSON.parse(text) as { weekKey?: unknown }
      if (typeof parsed.weekKey === 'string' && /^\d{4}-W\d{2}$/.test(parsed.weekKey)) {
        weekKey = parsed.weekKey
      }
    }
  } catch {
    return jsonResponse(400, { error: 'Invalid JSON request body' })
  }
  return handleWeeklyClose(req, weekKey)
}
