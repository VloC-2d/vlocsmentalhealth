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
  parseLocalIsoDate,
  runWeeklyQuotaClose,
  shouldCatchUpWeeklyClose,
  toLocalIsoDate,
  type MorningCheckinInput,
  type MorningCheckinOutcome,
} from './engine'
import {
  calculateClubSessionCredits,
  calculateGymSessionCredits,
  countGymSessionsThisIsoWeek,
  resolveExerciseSessionOutcome,
} from './physicalEngine'
import { createInitialGamificationState } from './seed'
import {
  checkinFromRow,
  checkinToRow,
  clubSessionFromRow,
  clubSessionToRow,
  comebackFromRow,
  comebackToRow,
  examFromRow,
  examToRow,
  gemFromRow,
  gemToRow,
  gymExerciseFromRow,
  gymExerciseToRow,
  gymSessionFromRow,
  gymSessionToRow,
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
  type RpgClubSessionRow,
  type RpgComebackRow,
  type RpgCreditLedgerRow,
  type RpgDailyCheckinRow,
  type RpgExamRow,
  type RpgGemTransactionRow,
  type RpgGymExerciseRow,
  type RpgGymSessionRow,
  type RpgProfileRow,
  type RpgSkillNodeRow,
  type RpgWeeklyCycleRow,
} from './supabaseMapper'
import type {
  BodyZone,
  ClubSessionRecord,
  ComebackContract,
  CreditLedgerEntry,
  DailyCheckin,
  DayActivityType,
  GamificationState,
  GemCategory,
  GemTransaction,
  GymExercise,
  GymMetricType,
  GymSessionEntry,
  GymSessionRecord,
  GymSetLog,
  GymTier,
  RpgProfile,
  SkillNode,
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

    const { error: insertGymExercisesErr } = await supabase
      .from('rpg_gym_exercises')
      .upsert(
        initial.gymExercises.map((ex) => gymExerciseToRow(userId, ex)),
        { onConflict: 'user_id,slug' },
      )
    if (insertGymExercisesErr) throw new Error(insertGymExercisesErr.message)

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
    gymExercisesRes,
    gymSessionsRes,
    clubSessionsRes,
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
      .from('rpg_gym_exercises')
      .select('*')
      .eq('user_id', userId)
      .returns<RpgGymExerciseRow[]>(),
    supabase
      .from('rpg_gym_sessions')
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .order('finished_at', { ascending: false })
      .limit(100)
      .returns<RpgGymSessionRow[]>(),
    supabase
      .from('rpg_club_sessions')
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(100)
      .returns<RpgClubSessionRow[]>(),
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
    gymExercisesRes,
    gymSessionsRes,
    clubSessionsRes,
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

  let gymExercises = (gymExercisesRes.data ?? []).map(gymExerciseFromRow)
  if (gymExercises.length === 0) {
    gymExercises = seed.gymExercises
    const { error: seedExErr } = await supabase
      .from('rpg_gym_exercises')
      .upsert(gymExercises.map((ex) => gymExerciseToRow(userId, ex)), {
        onConflict: 'user_id,slug',
      })
    if (seedExErr) throw new Error(seedExErr.message)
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
      gymExercises,
      gymSessions: (gymSessionsRes.data ?? []).map(gymSessionFromRow),
      clubSessions: (clubSessionsRes.data ?? []).map(clubSessionFromRow),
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
  skillNodes?: SkillNode[]
  gymExercises?: GymExercise[]
  newGymSession?: GymSessionRecord
  newClubSession?: ClubSessionRecord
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

  if (delta.skillNodes && delta.skillNodes.length > 0) {
    const { error } = await supabase
      .from('rpg_skill_nodes')
      .upsert(delta.skillNodes.map((node) => skillNodeToRow(userId, node)), { onConflict: 'id' })
    if (error) throw new Error(error.message)
  }

  if (delta.gymExercises && delta.gymExercises.length > 0) {
    const { error } = await supabase
      .from('rpg_gym_exercises')
      .upsert(delta.gymExercises.map((ex) => gymExerciseToRow(userId, ex)), { onConflict: 'id' })
    if (error) throw new Error(error.message)
  }

  if (delta.newGymSession) {
    const { error } = await supabase
      .from('rpg_gym_sessions')
      .insert(gymSessionToRow(userId, delta.newGymSession))
    if (error) throw new Error(error.message)
  }

  if (delta.newClubSession) {
    const { error } = await supabase
      .from('rpg_club_sessions')
      .insert(clubSessionToRow(userId, delta.newClubSession))
    if (error) throw new Error(error.message)
  }
}

function normalizeLocalState(raw: Partial<GamificationState> | null | undefined): GamificationState {
  const seed = createInitialGamificationState()
  if (!raw) return seed

  const rawSkillNodes =
    Array.isArray(raw.skillNodes) && raw.skillNodes.length > 0 ? raw.skillNodes : seed.skillNodes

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
    skillNodes: rawSkillNodes.map((node) => ({
      ...node,
      masteredRewardClaimed: Boolean(node.masteredRewardClaimed),
    })),
    gamPrs: Array.isArray(raw.gamPrs) && raw.gamPrs.length > 0 ? raw.gamPrs : seed.gamPrs,
    gymExercises:
      Array.isArray(raw.gymExercises) && raw.gymExercises.length > 0
        ? raw.gymExercises
        : seed.gymExercises,
    gymSessions: Array.isArray(raw.gymSessions) ? raw.gymSessions : [],
    clubSessions: Array.isArray(raw.clubSessions) ? raw.clubSessions : [],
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

  const saveGymSession = useCallback(
    async (input: {
      startedAt: string
      entries: Array<{ exerciseId: string; sets: GymSetLog[] }>
      notes?: string
      date?: string
    }) => {
      const current = stateRef.current
      const date = input.date ?? toLocalIsoDate()
      const nowIso = new Date().toISOString()

      const exerciseMap = new Map(current.gymExercises.map((ex) => [ex.id, ex]))
      const updatedExercisesMap = new Map<string, GymExercise>()
      const evaluatedEntries: GymSessionEntry[] = []

      for (const rawEntry of input.entries) {
        const exercise = exerciseMap.get(rawEntry.exerciseId)
        if (!exercise) continue
        const hasCompleted = rawEntry.sets.some((s) => s.completed)
        if (!hasCompleted) continue

        const outcome = resolveExerciseSessionOutcome(exercise, rawEntry.sets, nowIso)
        evaluatedEntries.push({
          exerciseId: exercise.id,
          exerciseName: exercise.name,
          tier: exercise.tier,
          metricType: exercise.metricType,
          sets: rawEntry.sets,
          hitPr: outcome.hitPr,
          bestDisplay: outcome.bestDisplay,
        })

        if (outcome.prUpdated) {
          updatedExercisesMap.set(exercise.id, outcome.updatedExercise)
          exerciseMap.set(exercise.id, outcome.updatedExercise)
        }
      }

      const priorSessions = current.gymSessions.filter((s) => s.date !== date)
      const priorCheckins: Record<string, DailyCheckin> = {}
      for (const [k, v] of Object.entries(current.checkins)) {
        if (k !== date) priorCheckins[k] = v
      }
      const gymSessionsThisWeekBefore = countGymSessionsThisIsoWeek(
        priorSessions,
        priorCheckins,
        parseLocalIsoDate(date),
      )

      const breakdown = calculateGymSessionCredits(
        evaluatedEntries,
        exerciseMap,
        gymSessionsThisWeekBefore,
      )

      if (breakdown.activeExercises === 0) {
        return { session: null, breakdown, updatedExercises: [] as GymExercise[] }
      }

      const nextGymExercises = current.gymExercises.map(
        (ex) => updatedExercisesMap.get(ex.id) ?? ex,
      )
      const updatedExercises = Array.from(updatedExercisesMap.values())

      const nextGamPrs = current.gamPrs.map((pr) => {
        const matched = updatedExercises.find(
          (ex) => ex.name.toLowerCase() === pr.exercise.toLowerCase(),
        )
        if (!matched) return pr
        return {
          ...pr,
          displayValue: matched.prDisplay,
          weightKg: matched.prWeightKg,
          reps: matched.prReps ?? pr.reps,
          updatedAt: nowIso,
        }
      })

      const session: GymSessionRecord = {
        id: makeClientId('gym'),
        date,
        startedAt: input.startedAt,
        finishedAt: nowIso,
        isFourthOptionalDay: breakdown.isFourthOptionalDay,
        entries: evaluatedEntries,
        baseCredits: breakdown.baseCredits,
        tierCredits: breakdown.tierCredits,
        prCredits: breakdown.prCredits,
        optionalDayBonus: breakdown.optionalDayBonus,
        totalCredits: breakdown.totalCredits,
        notes: (input.notes ?? '').trim(),
      }

      const existingCheckin =
        current.checkins[date] ?? createEmptyCheckin(date, current.profile, nowIso)
      const nextDayType: DayActivityType =
        existingCheckin.dayType === 'club' || existingCheckin.dayType === 'mixed'
          ? 'mixed'
          : 'gym'
      const updatedCheckin: DailyCheckin = {
        ...existingCheckin,
        dayType: nextDayType,
        updatedAt: nowIso,
      }

      const nextProfile: RpgProfile = {
        ...current.profile,
        creditsBalance: current.profile.creditsBalance + breakdown.totalCredits,
        updatedAt: nowIso,
      }

      const ledgerEntry: CreditLedgerEntry = {
        id: makeClientId('led'),
        createdAt: nowIso,
        date,
        amount: breakdown.totalCredits,
        kind: 'gym_session',
        label: `Gym session (${breakdown.activeExercises} exercises${
          breakdown.prCount > 0 ? ` · ${breakdown.prCount} PR` : ''
        }${breakdown.isFourthOptionalDay ? ' · 4th day' : ''})`,
        meta: {
          sessionId: session.id,
          activeExercises: breakdown.activeExercises,
          prCount: breakdown.prCount,
          isFourthOptionalDay: breakdown.isFourthOptionalDay,
        },
      }

      const nextState: GamificationState = {
        ...current,
        profile: nextProfile,
        checkins: { ...current.checkins, [date]: updatedCheckin },
        ledger: [ledgerEntry, ...current.ledger],
        gymExercises: nextGymExercises,
        gymSessions: [session, ...current.gymSessions],
        gamPrs: nextGamPrs,
      }

      await commitState(nextState, {
        profile: nextProfile,
        checkin: updatedCheckin,
        newLedger: [ledgerEntry],
        gymExercises: updatedExercises,
        newGymSession: session,
      })

      return { session, breakdown, updatedExercises }
    },
    [commitState],
  )

  const addCustomGymExercise = useCallback(
    async (input: {
      name: string
      tier: GymTier
      metricType: GymMetricType
      affectedZones: BodyZone[]
      defaultRestSec?: number
    }) => {
      const current = stateRef.current
      const cleanName = input.name.trim()
      if (!cleanName) throw new Error('Exercise name is required')

      const nowIso = new Date().toISOString()
      const baseSlug = cleanName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'custom-exercise'

      const existingSlugs = new Set(current.gymExercises.map((e) => e.slug))
      let slug = baseSlug
      let suffix = 2
      while (existingSlugs.has(slug)) {
        slug = `${baseSlug}-${suffix}`
        suffix += 1
      }

      const newExercise: GymExercise = {
        id: makeClientId('gym-custom'),
        slug,
        name: cleanName,
        tier: input.tier,
        metricType: input.metricType,
        affectedZones: Array.from(new Set(input.affectedZones)),
        defaultRestSec: Math.max(15, Math.round(input.defaultRestSec ?? 90)),
        prWeightKg: null,
        prReps: null,
        prSeconds: null,
        prCm: null,
        prDisplay: '—',
        isCustom: true,
        updatedAt: nowIso,
      }

      const nextState: GamificationState = {
        ...current,
        gymExercises: [...current.gymExercises, newExercise],
      }

      await commitState(nextState, { gymExercises: [newExercise] })
      return newExercise
    },
    [commitState],
  )

  const completeHomeMicroMission = useCallback(
    async (note?: string) => {
      const current = stateRef.current
      const date = toLocalIsoDate()
      const nowIso = new Date().toISOString()
      const existing = current.checkins[date] ?? createEmptyCheckin(date, current.profile, nowIso)

      const alreadyRewarded =
        existing.microMissionDone ||
        current.ledger.some((e) => e.kind === 'micro_mission' && e.date === date)

      if (alreadyRewarded) {
        return { completed: false, alreadyDone: true, checkin: existing }
      }

      const cleanNote = note?.trim()
      const nextNotes = cleanNote
        ? existing.notes
          ? `${existing.notes}\n${cleanNote}`
          : cleanNote
        : existing.notes

      const updatedCheckin: DailyCheckin = {
        ...existing,
        microMissionDone: true,
        notes: nextNotes,
        updatedAt: nowIso,
      }

      const nextProfile: RpgProfile = {
        ...current.profile,
        creditsBalance: current.profile.creditsBalance + 12,
        updatedAt: nowIso,
      }

      const ledgerEntry: CreditLedgerEntry = {
        id: makeClientId('led'),
        createdAt: nowIso,
        date,
        amount: 12,
        kind: 'micro_mission',
        label: 'Home micro-mission completed',
        meta: cleanNote ? { note: cleanNote } : {},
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

      return { completed: true, alreadyDone: false, checkin: updatedCheckin }
    },
    [commitState],
  )

  const logClubGamSession = useCallback(
    async (input: { nodeIds: string[]; notes?: string; date?: string }) => {
      const current = stateRef.current
      const date = input.date ?? toLocalIsoDate()
      const nowIso = new Date().toISOString()

      const existingSession = current.clubSessions.find((c) => c.date === date)
      if (existingSession) {
        return { created: false, alreadyLogged: true, session: existingSession }
      }

      const breakdown = calculateClubSessionCredits(input.nodeIds, current.skillNodes)
      const session: ClubSessionRecord = {
        id: makeClientId('club'),
        date,
        createdAt: nowIso,
        nodeIds: breakdown.nodeIds,
        weakPointNodeIds: breakdown.weakPointNodeIds,
        baseCredits: breakdown.baseCredits,
        weakPointBonus: breakdown.weakPointBonus,
        totalCredits: breakdown.totalCredits,
        notes: (input.notes ?? '').trim(),
      }

      const existingCheckin =
        current.checkins[date] ?? createEmptyCheckin(date, current.profile, nowIso)
      const nextDayType: DayActivityType =
        existingCheckin.dayType === 'gym' || existingCheckin.dayType === 'mixed'
          ? 'mixed'
          : 'club'
      const updatedCheckin: DailyCheckin = {
        ...existingCheckin,
        dayType: nextDayType,
        updatedAt: nowIso,
      }

      const nextProfile: RpgProfile = {
        ...current.profile,
        creditsBalance: current.profile.creditsBalance + breakdown.totalCredits,
        updatedAt: nowIso,
      }

      const ledgerEntry: CreditLedgerEntry = {
        id: makeClientId('led'),
        createdAt: nowIso,
        date,
        amount: breakdown.totalCredits,
        kind: 'club_gam',
        label: `Club GAM session${
          breakdown.weakPointNodeIds.length > 0
            ? ` · ${breakdown.weakPointNodeIds.length} weak-point node${
                breakdown.weakPointNodeIds.length > 1 ? 's' : ''
              }`
            : ''
        }`,
        meta: {
          clubSessionId: session.id,
          nodeIds: breakdown.nodeIds,
          weakPointNodeIds: breakdown.weakPointNodeIds,
        },
      }

      const nextState: GamificationState = {
        ...current,
        profile: nextProfile,
        checkins: { ...current.checkins, [date]: updatedCheckin },
        ledger: [ledgerEntry, ...current.ledger],
        clubSessions: [session, ...current.clubSessions],
      }

      await commitState(nextState, {
        profile: nextProfile,
        checkin: updatedCheckin,
        newLedger: [ledgerEntry],
        newClubSession: session,
      })

      return { created: true, alreadyLogged: false, session }
    },
    [commitState],
  )

  const updateSkillNodeLevel = useCallback(
    async (nodeId: string, nextLevel: 0 | 1 | 2 | 3) => {
      const current = stateRef.current
      const target = current.skillNodes.find((n) => n.id === nodeId)
      if (!target) return null

      const clampedLevel = Math.max(0, Math.min(3, Math.round(nextLevel))) as 0 | 1 | 2 | 3
      const nowIso = new Date().toISOString()
      const date = toLocalIsoDate()

      const shouldAwardBoss = Boolean(
        target.isMonthlyBoss && clampedLevel === 3 && !target.masteredRewardClaimed,
      )

      const updatedNode: SkillNode = {
        ...target,
        level: clampedLevel,
        masteredRewardClaimed: shouldAwardBoss ? true : Boolean(target.masteredRewardClaimed),
      }

      const nextSkillNodes = current.skillNodes.map((n) =>
        n.id === nodeId ? updatedNode : n,
      )

      const nextProfile: RpgProfile = shouldAwardBoss
        ? {
            ...current.profile,
            creditsBalance: current.profile.creditsBalance + 50,
            updatedAt: nowIso,
          }
        : current.profile

      const newLedgerEntries: CreditLedgerEntry[] = shouldAwardBoss
        ? [
            {
              id: makeClientId('led'),
              createdAt: nowIso,
              date,
              amount: 50,
              kind: 'boss_mastery',
              label: `Monthly Boss mastered: ${target.title}`,
              meta: { nodeId: target.id, tree: target.tree, slug: target.slug },
            },
          ]
        : []

      const nextState: GamificationState = {
        ...current,
        profile: nextProfile,
        skillNodes: nextSkillNodes,
        ledger: [...newLedgerEntries, ...current.ledger],
      }

      await commitState(nextState, {
        profile: shouldAwardBoss ? nextProfile : undefined,
        skillNodes: [updatedNode],
        newLedger: newLedgerEntries,
      })

      return { node: updatedNode, bossRewardAwarded: shouldAwardBoss }
    },
    [commitState],
  )

  const toggleSkillNodeWeakPoint = useCallback(
    async (nodeId: string) => {
      const current = stateRef.current
      const target = current.skillNodes.find((n) => n.id === nodeId)
      if (!target) return null

      const updatedNode: SkillNode = {
        ...target,
        isWeakPoint: !target.isWeakPoint,
      }

      const nextSkillNodes = current.skillNodes.map((n) =>
        n.id === nodeId ? updatedNode : n,
      )

      const nextState: GamificationState = {
        ...current,
        skillNodes: nextSkillNodes,
      }

      await commitState(nextState, { skillNodes: [updatedNode] })
      return updatedNode
    },
    [commitState],
  )

  const setMonthlyBossNode = useCallback(
    async (nodeId: string) => {
      const current = stateRef.current
      const target = current.skillNodes.find((n) => n.id === nodeId)
      if (!target) return null

      const changedNodes: SkillNode[] = []
      const nextSkillNodes = current.skillNodes.map((n) => {
        if (n.tree !== target.tree) return n
        const nextBoss = n.id === nodeId
        if (n.isMonthlyBoss === nextBoss) return n
        const updated: SkillNode = { ...n, isMonthlyBoss: nextBoss }
        changedNodes.push(updated)
        return updated
      })

      if (changedNodes.length === 0) return target

      const nextState: GamificationState = {
        ...current,
        skillNodes: nextSkillNodes,
      }

      await commitState(nextState, { skillNodes: changedNodes })
      return nextSkillNodes.find((n) => n.id === nodeId) ?? target
    },
    [commitState],
  )

  const updateSkillNodeMetricNote = useCallback(
    async (nodeId: string, metricNote: string) => {
      const current = stateRef.current
      const target = current.skillNodes.find((n) => n.id === nodeId)
      if (!target) return null

      const updatedNode: SkillNode = {
        ...target,
        metricNote: metricNote.trim(),
      }

      const nextSkillNodes = current.skillNodes.map((n) =>
        n.id === nodeId ? updatedNode : n,
      )

      const nextState: GamificationState = {
        ...current,
        skillNodes: nextSkillNodes,
      }

      await commitState(nextState, { skillNodes: [updatedNode] })
      return updatedNode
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
    const gymSessionsThisWeek = countGymSessionsThisIsoWeek(
      state.gymSessions,
      state.checkins,
      now,
    )
    const interrailSummary = calculateInterrailSummary(state.profile, state.gemTransactions, now)
    const academicSummary = computeAcademicSummary(state.subjects)

    return {
      discipline14d,
      batteryStatus,
      fixedLoad,
      gymSessionsThisWeek,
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
    saveGymSession,
    addCustomGymExercise,
    completeHomeMicroMission,
    logClubGamSession,
    updateSkillNodeLevel,
    toggleSkillNodeWeakPoint,
    setMonthlyBossNode,
    updateSkillNodeMetricNote,
    refresh: load,
  }
}
