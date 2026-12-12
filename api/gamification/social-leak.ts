import { timingSafeEqual } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { calculateSocialLeakBurn } from '../../src/gamification/engine.ts'
import type { RpgDailyCheckinRow, RpgProfileRow } from '../../src/gamification/supabaseMapper.ts'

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

export async function POST(req: Request): Promise<Response> {
  if (!verifyBearerToken(req, process.env.DAILYOS_SHORTCUT_TOKEN)) {
    return jsonResponse(401, { error: 'Unauthorized' })
  }

  const supabaseUrl = (process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? '').trim()
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim()
  const userId = (process.env.DAILYOS_USER_ID ?? '').trim()

  if (!supabaseUrl || !serviceRoleKey || !userId) {
    return jsonResponse(500, { error: 'Missing Supabase server configuration' })
  }

  let payload: { minutes?: unknown; date?: unknown }
  try {
    payload = (await req.json()) as { minutes?: unknown; date?: unknown }
  } catch {
    return jsonResponse(400, { error: 'Invalid JSON request body' })
  }

  const rawMinutes = Number(payload.minutes)
  if (!Number.isFinite(rawMinutes) || rawMinutes < 0) {
    return jsonResponse(400, { error: 'minutes must be a non-negative number' })
  }

  const minutes = Math.round(rawMinutes)
  const date =
    typeof payload.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(payload.date)
      ? payload.date
      : currentMadridDateIso()

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const [{ data: profileRow, error: profileErr }, { data: checkinRow, error: checkinErr }] =
    await Promise.all([
      supabase
        .from('rpg_profiles')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle<RpgProfileRow>(),
      supabase
        .from('rpg_daily_checkins')
        .select('*')
        .eq('user_id', userId)
        .eq('date', date)
        .maybeSingle<RpgDailyCheckinRow>(),
    ])

  if (profileErr) return jsonResponse(500, { error: profileErr.message })
  if (checkinErr) return jsonResponse(500, { error: checkinErr.message })
  if (!profileRow) return jsonResponse(404, { error: 'RPG profile not initialized for user' })

  const previousBurn = checkinRow?.social_burned_credits ?? 0
  const newBurn = calculateSocialLeakBurn(minutes)
  const deltaBurned = newBurn - previousBurn
  const nowIso = new Date().toISOString()

  const { error: upsertCheckinErr } = await supabase.from('rpg_daily_checkins').upsert(
    {
      user_id: userId,
      date,
      physical_battery: checkinRow?.physical_battery ?? profileRow.physical_battery,
      mental_battery: checkinRow?.mental_battery ?? profileRow.mental_battery,
      social_minutes: minutes,
      social_burned_credits: newBurn,
      updated_at: nowIso,
    },
    { onConflict: 'user_id,date' },
  )
  if (upsertCheckinErr) return jsonResponse(500, { error: upsertCheckinErr.message })

  let nextCreditsBalance = profileRow.credits_balance
  if (deltaBurned !== 0) {
    nextCreditsBalance = profileRow.credits_balance - deltaBurned

    const ledgerId = `led-sl-${date}-${Date.now().toString(36)}`
    const { error: ledgerErr } = await supabase.from('rpg_credit_ledger').insert({
      id: ledgerId,
      user_id: userId,
      created_at: nowIso,
      date,
      amount: -deltaBurned,
      kind: 'social_leak',
      label: `Social leak (${minutes} min)`,
      meta: { minutes, totalBurnedToday: newBurn, deltaBurned },
    })
    if (ledgerErr) return jsonResponse(500, { error: ledgerErr.message })

    const { error: updateProfileErr } = await supabase
      .from('rpg_profiles')
      .update({
        credits_balance: nextCreditsBalance,
        updated_at: nowIso,
      })
      .eq('user_id', userId)
    if (updateProfileErr) return jsonResponse(500, { error: updateProfileErr.message })
  }

  return jsonResponse(200, {
    ok: true,
    date,
    minutes,
    totalBurnedToday: newBurn,
    deltaBurned,
    creditsBalance: nextCreditsBalance,
  })
}
