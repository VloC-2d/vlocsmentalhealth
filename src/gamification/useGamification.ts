import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { readFile, writeFile } from '../lib/api'
import { getSupabaseClient, isCloudMode } from '../lib/supabase'
import type { CalendarEvent } from '../types'
import {
  applyGemIncome,
  applyMorningCheckin,
  calculateDiscipline14d,
  calculateGamingPrice,
  calculateInterrailSummary,
  calculateSocialLeakBurn,
  computeAcademicSummary,
  createEmptyCheckin,
  getBatteryTone,
  getTodayFixedLoad,
  runWeeklyQuotaClose,
  shouldCatchUpWeeklyClose,
  toLocalIsoDate,
  type MorningCheckinInput,
  type MorningCheckinOutcome,
} from './engine'
import { createInitialGamificationState } from './seed'
import {
  checkinFromRow,
  checkinToRow,
  comebackFromRow,
  comebackToRow,
  examFromRow,
  examToRow,
  gemFromRow,
  gemToRow,
  ledgerFromRow,
  ledgerToRow,
  profileFromRow,
  profileToRow,
  skillNodeFromRow,
  skillNodeToRow,
  subjectFromRow,
  subjectToRow,
  weeklyCycleFromRow,
  weeklyCycleToRow,
  type RpgAcademicSubjectRow,
  type RpgComebackRow,
  type RpgCreditLedgerRow,
  type RpgDailyCheckinRow,
  type RpgExamRow,
  type RpgGemTransactionRow,
  type RpgProfileRow,
  type RpgSkillNodeRow,
  type RpgWeeklyCycleRow,
} from './supabaseMapper'
import type {
  ComebackContract,
  CreditLedgerEntry,
  DailyCheckin,
  DayActivityType,
  GamificationState,
  GemCategory,
  GemTransaction,
  RpgProfile,
} from './types'

export type GamificationLoadStatus = 'loading' | 'ready' | 'error'

function makeClientId(prefix: string): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return `${prefix}-${globalThis.crypto.randomUUID()}`
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

async function loadCloudGamificationState(): Promise<{ state: GamificationState; userId: string }> {
  const supabase = getSupabaseClient()
  if (!supabase) throw new Error('Supabase client is not configured')
  const { data: authData, error: authErr } = await supabase.auth.getUser()
  if (authErr || !authData.user) throw new Error('Not authenticated')
  const userId = authData.user.id

  const { data: profileRow, error: profileErr } = await supabase
    .from('rpg_profiles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle<RpgProfileRow>()
  if (profileErr) throw new Error(profileErr.message)

  // Auto-seed relational RPG tables on first authenticated load.
  if (!profileRow) {
    const initial = createInitialGamificationState()
    const { error: insertProfileErr } = await supabase
      .from('rpg_profiles')
      .upsert(profileToRow(userId, initial.profile), { onConflict: 'user_id' })
    if (insertProfileErr) throw new Error(insertProfileErr.message)

    const { error: insertSubjectsErr } = await supabase
      .from('rpg_academic_subjects')
      .upsert(
        initial.subjects.map((s) => subjectToRow(userId, s)),
        { onConflict: 'user_id,slug' },
      )
    if (insertSubjectsErr) throw new Error(insertSubjectsErr.message)

    const { error: insertSkillsErr } = await supabase
      .from('rpg_skill_nodes')
      .upsert(
        initial.skillNodes.map((n) => skillNodeToRow(userId, n)),
        { onConflict: 'user_id,slug' },
      )
    if (insertSkillsErr) throw new Error(insertSkillsErr.message)

    return { state: initial, userId }
  }

  const [
    checkinsRes,
    ledgerRes,
    gemsRes,
    cyclesRes,
    comebacksRes,
    subjectsRes,
    examsRes,
    skillsRes,
    docRes,
  ] = await Promise.all([
    supabase
      .from('rpg_daily_checkins')
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .limit(120)
      .returns<RpgDailyCheckinRow[]>(),
    supabase
      .from('rpg_credit_ledger')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(250)
      .returns<RpgCreditLedgerRow[]>(),
    supabase
      .from('rpg_gem_transactions')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(200)
      .returns<RpgGemTransactionRow[]>(),
    supabase
      .from('rpg_weekly_cycles')
      .select('*')
      .eq('user_id', userId)
      .order('closed_at', { ascending: false })
      .returns<RpgWeeklyCycleRow[]>(),
    supabase
      .from('rpg_comebacks')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .returns<RpgComebackRow[]>(),
    supabase
      .from('rpg_academic_subjects')
      .select('*')
      .eq('user_id', userId)
      .returns<RpgAcademicSubjectRow[]>(),
    supabase
      .from('rpg_exams')
      .select('*')
      .eq('user_id', userId)
      .order('exam_date', { ascending: true })
      .returns<RpgExamRow[]>(),
    supabase
      .from('rpg_skill_nodes')
      .select('*')
      .eq('user_id', userId)
      .returns<RpgSkillNodeRow[]>(),
    supabase
      .from('user_documents')
      .select('content')
      .eq('user_id', userId)
      .eq('doc_key', 'gamification')
      .maybeSingle(),
  ])

  for (const res of [
    checkinsRes,
    ledgerRes,
    gemsRes,
    cyclesRes,
    comebacksRes,
    subjectsRes,
    examsRes,
    skillsRes,
  ]) {
    if (res.error) throw new Error(res.error.message)
  }

  const seed = createInitialGamificationState()
  const checkins: Record<string, DailyCheckin> = {}
  for (const row of checkinsRes.data ?? []) {
    const mapped = checkinFromRow(row)
    checkins[mapped.date] = mapped
  }

  let subjects = (subjectsRes.data ?? []).map(subjectFromRow)
  if (subjects.length === 0) {
    subjects = seed.subjects
    await supabase
      .from('rpg_academic_subjects')
      .upsert(subjects.map((s) => subjectToRow(userId, s)), { onConflict: 'user_id,slug' })
  }

  let skillNodes = (skillsRes.data ?? []).map(skillNodeFromRow)
  if (skillNodes.length === 0) {
    skillNodes = seed.skillNodes
    await supabase
      .from('rpg_skill_nodes')
      .upsert(skillNodes.map((n) => skillNodeToRow(userId, n)), { onConflict: 'user_id,slug' })
  }

  const docContent = docRes.data?.content as { gamPrs?: GamificationState['gamPrs'] } | undefined
  const gamPrs =
    docContent && Array.isArray(docContent.gamPrs) && docContent.gamPrs.length > 0
      ? docContent.gamPrs
      : seed.gamPrs

  return {
    userId,
    state: {
      version: 1,
      profile: profileFromRow(profileRow),
      checkins,
      ledger: (ledgerRes.data ?? []).map(ledgerFromRow),
      gemTransactions: (gemsRes.data ?? []).map(gemFromRow),
      weeklyCycles: (cyclesRes.data ?? []).map(weeklyCycleFromRow),
      comebacks: (comebacksRes.data ?? []).map(comebackFromRow),
      subjects,
      exams: (examsRes.data ?? []).map(examFromRow),
      skillNodes,
      gamPrs,
    },
  }
}

interface CloudDelta {
  profile?: RpgProfile
  checkin?: DailyCheckin
  newLedger?: CreditLedgerEntry[]
  newGem?: GemTransaction
  newCycle?: GamificationState['weeklyCycles'][number]
  comebacks?: ComebackContract[]
  exams?: GamificationState['exams']
}

async function persistCloudDelta(userId: string, delta: CloudDelta): Promise<void> {
  const supabase = getSupabaseClient()
  if (!supabase) throw new Error('Supabase client is not configured')

  if (delta.profile) {
    const { error } = await supabase
      .from('rpg_profiles')
      .upsert(profileToRow(userId, delta.profile), { onConflict: 'user_id' })
    if (error) throw new Error(error.message)
  }

  if (delta.checkin) {
    const { error } = await supabase
      .from('rpg_daily_checkins')
      .upsert(checkinToRow(userId, delta.checkin), { onConflict: 'user_id,date' })
    if (error) throw new Error(error.message)
  }

  if (delta.newLedger && delta.newLedger.length > 0) {
    const { error } = await supabase
      .from('rpg_credit_ledger')
      .insert(delta.newLedger.map((entry) => ledgerToRow(userId, entry)))
    if (error) throw new Error(error.message)
  }

  if (delta.newGem) {
    const { error } = await supabase
      .from('rpg_gem_transactions')
      .insert(gemToRow(userId, delta.newGem))
    if (error) throw new Error(error.message)
  }

  if (delta.newCycle) {
    const { error } = await supabase
      .from('rpg_weekly_cycles')
      .insert(weeklyCycleToRow(userId, delta.newCycle))
    if (error) throw new Error(error.message)
  }

  if (delta.comebacks && delta.comebacks.length > 0) {
    const { error } = await supabase
      .from('rpg_comebacks')
      .upsert(delta.comebacks.map((cb) => comebackToRow(userId, cb)), { onConflict: 'id' })
    if (error) throw new Error(error.message)
  }

  if (delta.exams && delta.exams.length > 0) {
    const { error } = await supabase
      .from('rpg_exams')
      .upsert(delta.exams.map((ex) => examToRow(userId, ex)), { onConflict: 'id' })
    if (error) throw new Error(error.message)
  }
}

function normalizeLocalState(raw: Partial<GamificationState> | null | undefined): GamificationState {
  const seed = createInitialGamificationState()
  if (!raw) return seed
  return {
    version: 1,
    profile: raw.profile ? { ...seed.profile, ...raw.profile } : seed.profile,
    checkins: raw.checkins ?? {},
    ledger: Array.isArray(raw.ledger) ? raw.ledger : [],
    gemTransactions: Array.isArray(raw.gemTransactions) ? raw.gemTransactions : [],
    weeklyCycles: Array.isArray(raw.weeklyCycles) ? raw.weeklyCycles : [],
    comebacks: Array.isArray(raw.comebacks) ? raw.comebacks : [],
    subjects: Array.isArray(raw.subjects) && raw.subjects.length > 0 ? raw.subjects : seed.subjects,
    exams: Array.isArray(raw.exams) ? raw.exams : [],
    skillNodes:
      Array.isArray(raw.skillNodes) && raw.skillNodes.length > 0 ? raw.skillNodes : seed.skillNodes,
    gamPrs: Array.isArray(raw.gamPrs) && raw.gamPrs.length > 0 ? raw.gamPrs : seed.gamPrs,
  }
}

export function useGamification() {
  const [state, setState] = useState<GamificationState>(() => createInitialGamificationState())
  const [status, setStatus] = useState<GamificationLoadStatus>('loading')
  const [error, setError] = useState<string | null>(null)

  const stateRef = useRef<GamificationState>(state)
  const cloudUserIdRef = useRef<string | null>(null)

  const commitState = useCallback(
    async (nextState: GamificationState, cloudDelta?: CloudDelta): Promise<void> => {
      stateRef.current = nextState
      setState(nextState)

      if (isCloudMode()) {
        const userId = cloudUserIdRef.current
        if (!userId) throw new Error('Not authenticated')
        if (cloudDelta) {
          await persistCloudDelta(userId, cloudDelta)
        }
      } else {
        await writeFile('gamification', 'json', nextState)
      }
    },
    [],
  )

  const load = useCallback(async () => {
    setStatus('loading')
    setError(null)
    try {
      let loaded: GamificationState
      if (isCloudMode()) {
        const result = await loadCloudGamificationState()
        cloudUserIdRef.current = result.userId
        loaded = result.state
      } else {
        const raw = await readFile<Partial<GamificationState>>('gamification', 'json')
        loaded = normalizeLocalState(raw)
      }

      // Auto-run idempotent Sunday 23:59 catch-up close if behind.
      const now = new Date()
      const catchUpWeekKey = shouldCatchUpWeeklyClose(loaded.profile, loaded.weeklyCycles, now)
      if (catchUpWeekKey) {
        const prevLedgerIds = new Set(loaded.ledger.map((l) => l.id))
        const prevComebackIds = new Set(loaded.comebacks.map((c) => c.id))
        const closed = runWeeklyQuotaClose(loaded, catchUpWeekKey, now.toISOString())
        if (!closed.skipped) {
          loaded = closed.state
          const newLedger = loaded.ledger.filter((l) => !prevLedgerIds.has(l.id))
          const newComebacks = loaded.comebacks.filter((c) => !prevComebackIds.has(c.id))
          if (isCloudMode() && cloudUserIdRef.current) {
            await persistCloudDelta(cloudUserIdRef.current, {
              profile: loaded.profile,
              newCycle: closed.cycle ?? undefined,
              newLedger,
              comebacks: newComebacks,
              exams: loaded.exams,
            })
          } else {
            await writeFile('gamification', 'json', loaded)
          }
        }
      }

      stateRef.current = loaded
      setState(loaded)
      setStatus('ready')
    } catch (err) {
      setStatus('error')
      setError(err instanceof Error ? err.message : String(err))
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const submitMorningCheckin = useCallback(
    async (input: MorningCheckinInput): Promise<MorningCheckinOutcome> => {
      const current = stateRef.current
      const date = input.date ?? toLocalIsoDate()
      const outcome = applyMorningCheckin(current, { ...input, date })
      await commitState(outcome.state, {
        profile: outcome.state.profile,
        checkin: outcome.state.checkins[date],
      })
      return outcome
    },
    [commitState],
  )

  const submitNightlyClose = useCallback(
    async (input: { date?: string; notes?: string; microMissionDone?: boolean } = {}) => {
      const current = stateRef.current
      const date = input.date ?? toLocalIsoDate()
      const nowIso = new Date().toISOString()
      const existing = current.checkins[date] ?? createEmptyCheckin(date, current.profile, nowIso)

      const updatedCheckin: DailyCheckin = {
        ...existing,
        microMissionDone:
          input.microMissionDone !== undefined ? input.microMissionDone : existing.microMissionDone,
        notes: input.notes !== undefined ? input.notes : existing.notes,
        nightClosed: true,
        updatedAt: nowIso,
      }

      const prelimCheckins = { ...current.checkins, [date]: updatedCheckin }
      const disciplineScore = calculateDiscipline14d(prelimCheckins, current.ledger, new Date())
      const finalCheckin: DailyCheckin = { ...updatedCheckin, disciplineScore }

      const nextState: GamificationState = {
        ...current,
        checkins: { ...current.checkins, [date]: finalCheckin },
      }
      await commitState(nextState, { checkin: finalCheckin })
      return finalCheckin
    },
    [commitState],
  )

  const logGamingHour = useCallback(
    async (hours = 1, calendarEvents?: CalendarEvent[]) => {
      const current = stateRef.current
      const now = new Date()
      const nowIso = now.toISOString()
      const date = toLocalIsoDate(now)
      const existing = current.checkins[date] ?? createEmptyCheckin(date, current.profile, nowIso)
      const discipline14d = calculateDiscipline14d(current.checkins, current.ledger, now)
      const breakdown = calculateGamingPrice({
        profile: current.profile,
        checkins: current.checkins,
        exams: current.exams,
        calendarEvents,
        discipline14d,
        now,
      })

      const cost = Math.round(breakdown.finalPrice * hours)
      const nextHours = Math.round((existing.gamingHours + hours) * 100) / 100
      const updatedCheckin: DailyCheckin = {
        ...existing,
        gamingHours: nextHours,
        updatedAt: nowIso,
      }
      const nextProfile: RpgProfile = {
        ...current.profile,
        creditsBalance: current.profile.creditsBalance - cost,
        updatedAt: nowIso,
      }
      const ledgerEntry: CreditLedgerEntry = {
        id: makeClientId('led'),
        createdAt: nowIso,
        date,
        amount: -cost,
        kind: 'gaming',
        label: `Gaming (${hours}h @ ${breakdown.finalPrice} cr/h)`,
        meta: { hours, unitPrice: breakdown.finalPrice, multipliers: breakdown.multipliers },
      }

      const nextState: GamificationState = {
        ...current,
        profile: nextProfile,
        checkins: { ...current.checkins, [date]: updatedCheckin },
        ledger: [ledgerEntry, ...current.ledger],
      }
      await commitState(nextState, {
        profile: nextProfile,
        checkin: updatedCheckin,
        newLedger: [ledgerEntry],
      })
      return { cost, breakdown }
    },
    [commitState],
  )

  const logSocialMinutes = useCallback(
    async (minutes: number, date: string = toLocalIsoDate()) => {
      const current = stateRef.current
      const cleanMinutes = Math.max(0, Math.round(minutes))
      const nowIso = new Date().toISOString()
      const existing = current.checkins[date] ?? createEmptyCheckin(date, current.profile, nowIso)
      const newBurn = calculateSocialLeakBurn(cleanMinutes)
      const deltaBurned = newBurn - existing.socialBurnedCredits

      const updatedCheckin: DailyCheckin = {
        ...existing,
        socialMinutes: cleanMinutes,
        socialBurnedCredits: newBurn,
        updatedAt: nowIso,
      }

      const nextProfile: RpgProfile = {
        ...current.profile,
        creditsBalance: current.profile.creditsBalance - deltaBurned,
        updatedAt: nowIso,
      }

      const newLedgerEntries: CreditLedgerEntry[] =
        deltaBurned !== 0
          ? [
              {
                id: makeClientId('led'),
                createdAt: nowIso,
                date,
                amount: -deltaBurned,
                kind: 'social_leak',
                label: `Social leak (${cleanMinutes} min)`,
                meta: { minutes: cleanMinutes, totalBurnedToday: newBurn, deltaBurned },
              },
            ]
          : []

      const nextState: GamificationState = {
        ...current,
        profile: nextProfile,
        checkins: { ...current.checkins, [date]: updatedCheckin },
        ledger: [...newLedgerEntries, ...current.ledger],
      }

      await commitState(nextState, {
        profile: nextProfile,
        checkin: updatedCheckin,
        newLedger: newLedgerEntries,
      })

      return { totalBurnedToday: newBurn, deltaBurned }
    },
    [commitState],
  )

  const toggleDailyReading = useCallback(
    async (date: string = toLocalIsoDate()) => {
      const current = stateRef.current
      const nowIso = new Date().toISOString()
      const existing = current.checkins[date] ?? createEmptyCheckin(date, current.profile, nowIso)
      const nextReadingDone = !existing.readingDone

      const readingNetForDate = current.ledger
        .filter((e) => e.kind === 'reading' && e.date === date)
        .reduce((sum, e) => sum + e.amount, 0)

      let creditDelta = 0
      if (nextReadingDone && readingNetForDate <= 0) {
        creditDelta = 8
      } else if (!nextReadingDone && readingNetForDate > 0) {
        creditDelta = -readingNetForDate
      }

      const updatedCheckin: DailyCheckin = {
        ...existing,
        readingDone: nextReadingDone,
        updatedAt: nowIso,
      }

      const nextProfile: RpgProfile = {
        ...current.profile,
        creditsBalance: current.profile.creditsBalance + creditDelta,
        updatedAt: nowIso,
      }

      const newLedgerEntries: CreditLedgerEntry[] =
        creditDelta !== 0
          ? [
              {
                id: makeClientId('led'),
                createdAt: nowIso,
                date,
                amount: creditDelta,
                kind: 'reading',
                label: nextReadingDone ? 'Daily reading completed' : 'Daily reading unchecked',
                meta: { readingDone: nextReadingDone },
              },
            ]
          : []

      const nextState: GamificationState = {
        ...current,
        profile: nextProfile,
        checkins: { ...current.checkins, [date]: updatedCheckin },
        ledger: [...newLedgerEntries, ...current.ledger],
      }

      await commitState(nextState, {
        profile: nextProfile,
        checkin: updatedCheckin,
        newLedger: newLedgerEntries,
      })
      return nextReadingDone
    },
    [commitState],
  )

  const logGemTransaction = useCallback(
    async (input: { amount: number; category: GemCategory; note?: string; date?: string }) => {
      const current = stateRef.current
      const date = input.date ?? toLocalIsoDate()
      const { profile: nextProfile, transaction } = applyGemIncome(
        current.profile,
        input.amount,
        input.category,
        input.note ?? '',
        date,
      )

      const nextState: GamificationState = {
        ...current,
        profile: nextProfile,
        gemTransactions: [transaction, ...current.gemTransactions],
      }

      await commitState(nextState, {
        profile: nextProfile,
        newGem: transaction,
      })
      return transaction
    },
    [commitState],
  )

  const logDayActivity = useCallback(
    async (input: {
      date?: string
      dayType: DayActivityType
      microMissionDone?: boolean
      earnCredits?: number
      label?: string
    }) => {
      const current = stateRef.current
      const date = input.date ?? toLocalIsoDate()
      const nowIso = new Date().toISOString()
      const existing = current.checkins[date] ?? createEmptyCheckin(date, current.profile, nowIso)
      const earnCredits = input.earnCredits && input.earnCredits > 0 ? Math.round(input.earnCredits) : 0

      const updatedCheckin: DailyCheckin = {
        ...existing,
        dayType: input.dayType,
        microMissionDone:
          input.microMissionDone !== undefined ? input.microMissionDone : existing.microMissionDone,
        updatedAt: nowIso,
      }

      const nextProfile: RpgProfile = {
        ...current.profile,
        creditsBalance: current.profile.creditsBalance + earnCredits,
        updatedAt: nowIso,
      }

      const newLedgerEntries: CreditLedgerEntry[] =
        earnCredits > 0
          ? [
              {
                id: makeClientId('led'),
                createdAt: nowIso,
                date,
                amount: earnCredits,
                kind: 'earn',
                label: input.label ?? `Day activity logged (${input.dayType})`,
                meta: { dayType: input.dayType },
              },
            ]
          : []

      const nextState: GamificationState = {
        ...current,
        profile: nextProfile,
        checkins: { ...current.checkins, [date]: updatedCheckin },
        ledger: [...newLedgerEntries, ...current.ledger],
      }

      await commitState(nextState, {
        profile: nextProfile,
        checkin: updatedCheckin,
        newLedger: newLedgerEntries,
      })
      return updatedCheckin
    },
    [commitState],
  )

  const updateQuotaAndCap = useCallback(
    async (input: {
      weeklyQuota?: number
      freeCap?: number
      interrailGoal?: number
      interrailTargetDate?: string
    }) => {
      const current = stateRef.current
      const nowIso = new Date().toISOString()
      const nextProfile: RpgProfile = {
        ...current.profile,
        weeklyQuota:
          input.weeklyQuota !== undefined
            ? Math.max(0, Math.round(input.weeklyQuota))
            : current.profile.weeklyQuota,
        freeCap:
          input.freeCap !== undefined
            ? Math.max(0, Math.round(input.freeCap * 100) / 100)
            : current.profile.freeCap,
        interrailGoal:
          input.interrailGoal !== undefined
            ? Math.max(1, Math.round(input.interrailGoal * 100) / 100)
            : current.profile.interrailGoal,
        interrailTargetDate: input.interrailTargetDate ?? current.profile.interrailTargetDate,
        updatedAt: nowIso,
      }

      const nextState: GamificationState = {
        ...current,
        profile: nextProfile,
      }
      await commitState(nextState, { profile: nextProfile })
      return nextProfile
    },
    [commitState],
  )

  const recordComebackCleanDay = useCallback(
    async (comebackId: string, date: string = toLocalIsoDate()) => {
      const current = stateRef.current
      const target = current.comebacks.find((c) => c.id === comebackId)
      if (!target || target.status !== 'active' || target.kind !== 'quota') return null

      const nowIso = new Date().toISOString()
      const cleanDates = target.cleanDates.includes(date)
        ? target.cleanDates
        : [...target.cleanDates, date]
      const cleanDaysLogged = cleanDates.length
      const completed = cleanDaysLogged >= 2

      const updatedContract: ComebackContract = {
        ...target,
        cleanDates,
        cleanDaysLogged,
        status: completed ? 'completed' : 'active',
        resolvedAt: completed ? nowIso : null,
      }

      const nextProfile: RpgProfile = completed
        ? { ...current.profile, isDebtor: false, updatedAt: nowIso }
        : current.profile

      const newLedgerEntries: CreditLedgerEntry[] = completed
        ? [
            {
              id: makeClientId('led'),
              createdAt: nowIso,
              date,
              amount: 0,
              kind: 'comeback',
              label: 'Quota Comeback completed · Debtor status cleared',
              meta: { comebackId, cleanDates },
            },
          ]
        : []

      const nextComebacks = current.comebacks.map((c) =>
        c.id === comebackId ? updatedContract : c,
      )

      const nextState: GamificationState = {
        ...current,
        profile: nextProfile,
        comebacks: nextComebacks,
        ledger: [...newLedgerEntries, ...current.ledger],
      }

      await commitState(nextState, {
        profile: completed ? nextProfile : undefined,
        comebacks: [updatedContract],
        newLedger: newLedgerEntries,
      })

      return updatedContract
    },
    [commitState],
  )

  const resolveExamComeback = useCallback(
    async (comebackId: string, input: { mistakes: string[]; redoneExercise: boolean }) => {
      const current = stateRef.current
      const target = current.comebacks.find((c) => c.id === comebackId)
      if (!target || target.status !== 'active' || target.kind !== 'exam') return null

      const nowIso = new Date().toISOString()
      const cleanMistakes = input.mistakes.map((m) => m.trim()).filter(Boolean)
      const completed = cleanMistakes.length >= 3 && input.redoneExercise

      const updatedContract: ComebackContract = {
        ...target,
        mistakes: cleanMistakes,
        redoneExercise: input.redoneExercise,
        status: completed ? 'completed' : 'active',
        resolvedAt: completed ? nowIso : null,
      }

      const newLedgerEntries: CreditLedgerEntry[] = completed
        ? [
            {
              id: makeClientId('led'),
              createdAt: nowIso,
              date: toLocalIsoDate(),
              amount: 0,
              kind: 'comeback',
              label: 'Exam Comeback completed · Error analysis logged',
              meta: { comebackId, examId: target.examId, mistakeCount: cleanMistakes.length },
            },
          ]
        : []

      const nextComebacks = current.comebacks.map((c) =>
        c.id === comebackId ? updatedContract : c,
      )

      const nextState: GamificationState = {
        ...current,
        comebacks: nextComebacks,
        ledger: [...newLedgerEntries, ...current.ledger],
      }

      await commitState(nextState, {
        comebacks: [updatedContract],
        newLedger: newLedgerEntries,
      })

      return updatedContract
    },
    [commitState],
  )

  const derived = useMemo(() => {
    const now = new Date()
    const discipline14d = calculateDiscipline14d(state.checkins, state.ledger, now)
    const batteryStatus = {
      physical: state.profile.physicalBattery,
      mental: state.profile.mentalBattery,
      physicalTone: getBatteryTone(state.profile.physicalBattery),
      mentalTone: getBatteryTone(state.profile.mentalBattery),
    }
    const fixedLoad = getTodayFixedLoad(now, state.checkins)
    const interrailSummary = calculateInterrailSummary(state.profile, state.gemTransactions, now)
    const academicSummary = computeAcademicSummary(state.subjects)

    return {
      discipline14d,
      batteryStatus,
      fixedLoad,
      interrailSummary,
      academicSummary,
    }
  }, [state])

  return {
    state,
    status,
    error,
    ...derived,
    submitMorningCheckin,
    submitNightlyClose,
    logGamingHour,
    logSocialMinutes,
    toggleDailyReading,
    logGemTransaction,
    logDayActivity,
    updateQuotaAndCap,
    recordComebackCleanDay,
    resolveExamComeback,
    refresh: load,
  }
}
