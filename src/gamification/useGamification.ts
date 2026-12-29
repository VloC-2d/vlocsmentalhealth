import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { readFile, writeFile } from '../lib/api'
import { getSupabaseClient, isCloudMode } from '../lib/supabase'
import type { CalendarEvent } from '../types'
import {
  normalizeEvalTerm,
  normalizeEvalWeights,
  recomputeSubjectGradeFromExams,
} from './academicEngine'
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
  getPreviousClosedSundayWeekKey,
  getTodayFixedLoad,
  parseLocalIsoDate,
  runWeeklyQuotaClose,
  settleExam,
  shouldCatchUpWeeklyClose,
  toLocalIsoDate,
  type MorningCheckinInput,
  type MorningCheckinOutcome,
  type SettleExamResult,
} from './engine'
import {
  calculateExamStudyFrozenCredits,
  formatPercentProgress,
  IOAI_DIFFICULTY_CREDITS,
  isReadingNoteValid,
} from './knowledgeEngine'
import { calculateIoaiTaskCredits } from './planningBridge'
import {
  calculateClubSessionCredits,
  calculateGymSessionCredits,
  countGymSessionsThisIsoWeek,
  resolveExerciseSessionOutcome,
} from './physicalEngine'
import {
  MENTAL_DISCIPLINE_REWARD,
  computeMentalAgilityDailyCap,
  isEligibleTypingReward,
  normalizeAccuracyFraction,
} from './mentalAgilityEngine'
import { createInitialGamificationState, createSeedSkillNodes } from './seed'
import {
  checkinFromRow,
  checkinToRow,
  chessSessionFromRow,
  chessSessionToRow,
  clubSessionFromRow,
  clubSessionToRow,
  comebackFromRow,
  comebackToRow,
  ebookFromRow,
  ebookToRow,
  examFromRow,
  examToRow,
  gemFromRow,
  gemToRow,
  gymExerciseFromRow,
  gymExerciseToRow,
  gymSessionFromRow,
  gymSessionToRow,
  ioaiDeliverableFromRow,
  ioaiDeliverableToRow,
  ledgerFromRow,
  ledgerToRow,
  mentalMathFromRow,
  mentalMathToRow,
  parsePlayerRank,
  profileFromRow,
  profileToRow,
  readingNoteFromRow,
  readingNoteToRow,
  shopRewardFromRow,
  shopRewardToRow,
  skillNodeFromRow,
  skillNodeToRow,
  subjectFromRow,
  subjectToRow,
  weeklyCycleFromRow,
  weeklyCycleToRow,
  type RpgAcademicSubjectRow,
  type RpgChessSessionRow,
  type RpgClubSessionRow,
  type RpgComebackRow,
  type RpgCreditLedgerRow,
  type RpgDailyCheckinRow,
  type RpgEbookRow,
  type RpgExamRow,
  type RpgGemTransactionRow,
  type RpgGymExerciseRow,
  type RpgGymSessionRow,
  type RpgIoaiDeliverableRow,
  type RpgMentalMathSessionRow,
  type RpgProfileRow,
  type RpgReadingNoteRow,
  type RpgShopRewardRow,
  type RpgSkillNodeRow,
  type RpgWeeklyCycleRow,
} from './supabaseMapper'
import type {
  AcademicEvalTerm,
  AcademicSubject,
  BodyZone,
  ChessSyncSnapshot,
  ChessTrainingKind,
  ChessTrainingPlatform,
  ChessTrainingSession,
  ClubSessionRecord,
  ComebackContract,
  CreditLedgerEntry,
  DailyCheckin,
  DayActivityType,
  EbookCategory,
  EbookRecord,
  ExamRecord,
  GamificationState,
  GemCategory,
  GemTransaction,
  GymExercise,
  GymMetricType,
  GymSessionEntry,
  GymSessionRecord,
  GymSetLog,
  GymTier,
  IoaiDeliverable,
  IoaiDifficulty,
  MentalMathSession,
  PlayerRank,
  ReadingNoteBlock,
  RpgProfile,
  ShopReward,
  SkillNode,
  SubjectWeightsByEval,
} from './types'
import type { ZetamacConfig } from './zetamacEngine'

export type GamificationLoadStatus = 'loading' | 'ready' | 'error'

function makeClientId(prefix: string): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return `${prefix}-${globalThis.crypto.randomUUID()}`
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

const round2 = (n: number): number => Math.round(n * 100) / 100

const clampGrade = (grade: number): number => round2(Math.max(0, Math.min(10, grade)))

function normalizeWeightOverride(raw: number | null | undefined): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return null
  return round2(Math.min(100, raw))
}

function recomputeSubjectsAfterExamChange(
  subjects: AcademicSubject[],
  nextExams: ExamRecord[],
  prevExams: ExamRecord[],
  affectedSlugs: Set<string>,
): { nextSubjects: AcademicSubject[]; changedSubjects: AcademicSubject[] } {
  const changedSubjects: AcademicSubject[] = []
  const nextSubjects = subjects.map((sub) => {
    if (!affectedSlugs.has(sub.slug)) return sub
    const hadSettledBefore = prevExams.some(
      (e) => e.subjectSlug === sub.slug && e.settledAt !== null && e.grade !== null,
    )
    const recomputed = recomputeSubjectGradeFromExams(sub, nextExams, {
      resetIfEmpty: hadSettledBefore,
    })
    if (recomputed.computedCurrentGrade === sub.currentGrade) return sub
    const updated: AcademicSubject = {
      ...sub,
      currentGrade: recomputed.computedCurrentGrade,
    }
    changedSubjects.push(updated)
    return updated
  })
  return { nextSubjects, changedSubjects }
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
    ioaiDeliverablesRes,
    ebooksRes,
    readingNotesRes,
    mentalMathSessionsRes,
    chessSessionsRes,
    shopRewardsRes,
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
      .from('rpg_ioai_deliverables')
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(150)
      .returns<RpgIoaiDeliverableRow[]>(),
    supabase
      .from('rpg_ebooks')
      .select('*')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .returns<RpgEbookRow[]>(),
    supabase
      .from('rpg_reading_notes')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(200)
      .returns<RpgReadingNoteRow[]>(),
    supabase
      .from('rpg_mental_math_sessions')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(200)
      .returns<RpgMentalMathSessionRow[]>(),
    supabase
      .from('rpg_chess_sessions')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(200)
      .returns<RpgChessSessionRow[]>(),
    supabase
      .from('rpg_shop_rewards')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .returns<RpgShopRewardRow[]>(),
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
    ioaiDeliverablesRes,
    ebooksRes,
    readingNotesRes,
    mentalMathSessionsRes,
    chessSessionsRes,
    shopRewardsRes,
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
      ioaiDeliverables: (ioaiDeliverablesRes.data ?? []).map(ioaiDeliverableFromRow),
      ebooks: (ebooksRes.data ?? []).map(ebookFromRow),
      readingNotes: (readingNotesRes.data ?? []).map(readingNoteFromRow),
      mentalMathSessions: (mentalMathSessionsRes.data ?? []).map(mentalMathFromRow),
      chessSessions: (chessSessionsRes.data ?? []).map(chessSessionFromRow),
      shopRewards: (shopRewardsRes.data ?? []).map(shopRewardFromRow),
    },
  }
}

interface CloudDelta {
  profile?: RpgProfile
  checkin?: DailyCheckin
  newLedger?: CreditLedgerEntry[]
  deleteLedgerIds?: string[]
  newGem?: GemTransaction
  newCycle?: GamificationState['weeklyCycles'][number]
  comebacks?: ComebackContract[]
  deleteComebackIds?: string[]
  subjects?: AcademicSubject[]
  exams?: GamificationState['exams']
  deleteExamId?: string
  skillNodes?: SkillNode[]
  deleteSkillNodeId?: string
  gymExercises?: GymExercise[]
  newGymSession?: GymSessionRecord
  newClubSession?: ClubSessionRecord
  newIoaiDeliverable?: IoaiDeliverable
  ebooks?: EbookRecord[]
  deleteEbookId?: string
  newReadingNote?: ReadingNoteBlock
  newMentalMathSession?: MentalMathSession
  newChessSession?: ChessTrainingSession
  updateChessSession?: ChessTrainingSession
  shopRewards?: ShopReward[]
  deleteShopRewardId?: string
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

  if (delta.deleteLedgerIds && delta.deleteLedgerIds.length > 0) {
    const { error } = await supabase
      .from('rpg_credit_ledger')
      .delete()
      .eq('user_id', userId)
      .in('id', delta.deleteLedgerIds)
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

  if (delta.deleteComebackIds && delta.deleteComebackIds.length > 0) {
    const { error } = await supabase
      .from('rpg_comebacks')
      .delete()
      .eq('user_id', userId)
      .in('id', delta.deleteComebackIds)
    if (error) throw new Error(error.message)
  }

  if (delta.subjects && delta.subjects.length > 0) {
    const { error } = await supabase
      .from('rpg_academic_subjects')
      .upsert(delta.subjects.map((sub) => subjectToRow(userId, sub)), { onConflict: 'id' })
    if (error) throw new Error(error.message)
  }

  if (delta.exams && delta.exams.length > 0) {
    const { error } = await supabase
      .from('rpg_exams')
      .upsert(delta.exams.map((ex) => examToRow(userId, ex)), { onConflict: 'id' })
    if (error) throw new Error(error.message)
  }

  if (delta.deleteExamId) {
    const { error } = await supabase
      .from('rpg_exams')
      .delete()
      .eq('user_id', userId)
      .eq('id', delta.deleteExamId)
    if (error) throw new Error(error.message)
  }

  if (delta.skillNodes && delta.skillNodes.length > 0) {
    const { error } = await supabase
      .from('rpg_skill_nodes')
      .upsert(delta.skillNodes.map((node) => skillNodeToRow(userId, node)), { onConflict: 'id' })
    if (error) throw new Error(error.message)
  }

  if (delta.deleteSkillNodeId) {
    const { error } = await supabase
      .from('rpg_skill_nodes')
      .delete()
      .eq('user_id', userId)
      .eq('id', delta.deleteSkillNodeId)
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

  if (delta.newIoaiDeliverable) {
    const { error } = await supabase
      .from('rpg_ioai_deliverables')
      .insert(ioaiDeliverableToRow(userId, delta.newIoaiDeliverable))
    if (error) throw new Error(error.message)
  }

  if (delta.ebooks && delta.ebooks.length > 0) {
    const { error } = await supabase
      .from('rpg_ebooks')
      .upsert(delta.ebooks.map((book) => ebookToRow(userId, book)), { onConflict: 'id' })
    if (error) throw new Error(error.message)
  }

  if (delta.deleteEbookId) {
    const { error } = await supabase
      .from('rpg_ebooks')
      .delete()
      .eq('user_id', userId)
      .eq('id', delta.deleteEbookId)
    if (error) throw new Error(error.message)
  }

  if (delta.newReadingNote) {
    const { error } = await supabase
      .from('rpg_reading_notes')
      .insert(readingNoteToRow(userId, delta.newReadingNote))
    if (error) throw new Error(error.message)
  }

  if (delta.newMentalMathSession) {
    const { error } = await supabase
      .from('rpg_mental_math_sessions')
      .insert(mentalMathToRow(userId, delta.newMentalMathSession))
    if (error) throw new Error(error.message)
  }

  if (delta.newChessSession) {
    const { error } = await supabase
      .from('rpg_chess_sessions')
      .insert(chessSessionToRow(userId, delta.newChessSession))
    if (error) throw new Error(error.message)
  }

  if (delta.updateChessSession) {
    const { error } = await supabase
      .from('rpg_chess_sessions')
      .upsert(chessSessionToRow(userId, delta.updateChessSession), { onConflict: 'id' })
    if (error) throw new Error(error.message)
  }

  if (delta.shopRewards && delta.shopRewards.length > 0) {
    const { error } = await supabase
      .from('rpg_shop_rewards')
      .upsert(delta.shopRewards.map((reward) => shopRewardToRow(userId, reward)), {
        onConflict: 'id',
      })
    if (error) throw new Error(error.message)
  }

  if (delta.deleteShopRewardId) {
    const { error } = await supabase
      .from('rpg_shop_rewards')
      .delete()
      .eq('user_id', userId)
      .eq('id', delta.deleteShopRewardId)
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
    profile: raw.profile
      ? {
          ...seed.profile,
          ...raw.profile,
          lastSeenRank: parsePlayerRank(raw.profile.lastSeenRank),
          chessComUsername: raw.profile.chessComUsername ?? '',
          lichessUsername: raw.profile.lichessUsername ?? '',
          chessSnapshot: raw.profile.chessSnapshot ?? null,
        }
      : seed.profile,
    checkins: raw.checkins ?? {},
    ledger: Array.isArray(raw.ledger) ? raw.ledger : [],
    gemTransactions: Array.isArray(raw.gemTransactions) ? raw.gemTransactions : [],
    weeklyCycles: Array.isArray(raw.weeklyCycles) ? raw.weeklyCycles : [],
    comebacks: Array.isArray(raw.comebacks) ? raw.comebacks : [],
    subjects: (Array.isArray(raw.subjects) && raw.subjects.length > 0
      ? raw.subjects
      : seed.subjects
    ).map((sub) => ({
      ...sub,
      evalWeights: normalizeEvalWeights(sub.evalWeights),
    })),
    exams: Array.isArray(raw.exams)
      ? raw.exams.map((ex) => ({
          ...ex,
          evalTerm: normalizeEvalTerm(ex.evalTerm),
          categoryId: ex.categoryId ?? null,
          categoryName: ex.categoryName ?? null,
          weightOverridePct: normalizeWeightOverride(ex.weightOverridePct),
          settledCreditDelta:
            typeof ex.settledCreditDelta === 'number' && Number.isFinite(ex.settledCreditDelta)
              ? Math.round(ex.settledCreditDelta)
              : null,
        }))
      : [],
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
    ioaiDeliverables: Array.isArray(raw.ioaiDeliverables) ? raw.ioaiDeliverables : [],
    ebooks: Array.isArray(raw.ebooks) ? raw.ebooks : [],
    readingNotes: Array.isArray(raw.readingNotes) ? raw.readingNotes : [],
    mentalMathSessions: Array.isArray(raw.mentalMathSessions) ? raw.mentalMathSessions : [],
    chessSessions: Array.isArray(raw.chessSessions) ? raw.chessSessions : [],
    shopRewards: Array.isArray(raw.shopRewards) ? raw.shopRewards : [],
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

      // Auto-resolve expired or duplicate stacked unresolved quota comebacks on hydration.
      const now = new Date()
      const nowIso = now.toISOString()
      const nowMs = now.getTime()
      const unresolvedQuota = loaded.comebacks
        .filter((cb) => cb.kind === 'quota' && !cb.resolvedAt)
        .sort((a, b) => {
          const aMs = Date.parse(a.createdAt)
          const bMs = Date.parse(b.createdAt)
          return (Number.isNaN(bMs) ? 0 : bMs) - (Number.isNaN(aMs) ? 0 : aMs)
        })
      const keepQuotaId = unresolvedQuota.find((cb) => {
        const expMs = Date.parse(cb.expiresAt)
        return Number.isNaN(expMs) || expMs > nowMs
      })?.id ?? null

      const staleComebacks: ComebackContract[] = []
      const cleanedComebacks = loaded.comebacks.map((cb) => {
        if (cb.kind !== 'quota' || cb.resolvedAt) return cb
        if (cb.id === keepQuotaId) return cb
        const resolved: ComebackContract = {
          ...cb,
          status: cb.status === 'active' ? 'failed' : cb.status,
          resolvedAt: nowIso,
        }
        staleComebacks.push(resolved)
        return resolved
      })

      if (staleComebacks.length > 0) {
        loaded = { ...loaded, comebacks: cleanedComebacks }
        if (isCloudMode() && cloudUserIdRef.current) {
          await persistCloudDelta(cloudUserIdRef.current, { comebacks: staleComebacks })
        } else {
          await writeFile('gamification', 'json', loaded)
        }
      }

      // Auto-run idempotent Sunday 23:59 catch-up close if behind.
      const catchUpWeekKey = shouldCatchUpWeeklyClose(loaded.profile, loaded.weeklyCycles, now)
      if (catchUpWeekKey) {
        const prevLedgerIds = new Set(loaded.ledger.map((l) => l.id))
        const prevComebacksById = new Map(loaded.comebacks.map((c) => [c.id, c]))
        const closed = runWeeklyQuotaClose(loaded, catchUpWeekKey, nowIso)
        if (!closed.skipped) {
          loaded = closed.state
          const newLedger = loaded.ledger.filter((l) => !prevLedgerIds.has(l.id))
          const changedComebacks = loaded.comebacks.filter((c) => {
            const prev = prevComebacksById.get(c.id)
            return !prev || prev.resolvedAt !== c.resolvedAt || prev.status !== c.status
          })
          if (isCloudMode() && cloudUserIdRef.current) {
            await persistCloudDelta(cloudUserIdRef.current, {
              profile: loaded.profile,
              newCycle: closed.cycle ?? undefined,
              newLedger,
              comebacks: changedComebacks.length > 0 ? changedComebacks : undefined,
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

  const createExam = useCallback(
    async (input: {
      subjectSlug: string
      title: string
      examDate: string
      evalTerm?: AcademicEvalTerm
      categoryId?: string | null
      categoryName?: string | null
      weightOverridePct?: number | null
    }) => {
      const current = stateRef.current
      const cleanTitle = input.title.trim()
      if (!cleanTitle) throw new Error('Exam title is required')
      if (!/^\d{4}-\d{2}-\d{2}$/.test(input.examDate)) {
        throw new Error('Exam date must be YYYY-MM-DD')
      }

      const newExam: ExamRecord = {
        id: makeClientId('exam'),
        subjectSlug: input.subjectSlug,
        title: cleanTitle,
        examDate: input.examDate,
        frozenCredits: 0,
        usedAsQuotaCollateral: 0,
        grade: null,
        settledAt: null,
        riskTag: null,
        evalTerm: normalizeEvalTerm(input.evalTerm ?? 2),
        categoryId: input.categoryId ?? null,
        categoryName: input.categoryName ?? null,
        weightOverridePct: normalizeWeightOverride(input.weightOverridePct),
        settledCreditDelta: null,
      }

      const nextExams = [...current.exams, newExam].sort((a, b) =>
        a.examDate.localeCompare(b.examDate),
      )

      const nextState: GamificationState = {
        ...current,
        exams: nextExams,
      }

      await commitState(nextState, { exams: [newExam] })
      return newExam
    },
    [commitState],
  )

  const deleteExam = useCallback(
    async (examId: string) => {
      const current = stateRef.current
      const target = current.exams.find((e) => e.id === examId)
      if (!target) return false

      const nowIso = new Date().toISOString()
      const date = toLocalIsoDate()
      const nextExams = current.exams.filter((e) => e.id !== examId)
      const removedLedgerIds = current.ledger
        .filter((entry) => entry.meta?.examId === target.id)
        .map((entry) => entry.id)
      const removedLedgerIdSet = new Set(removedLedgerIds)
      const remainingLedger =
        removedLedgerIds.length > 0
          ? current.ledger.filter((entry) => !removedLedgerIdSet.has(entry.id))
          : current.ledger

      if (!target.settledAt) {
        let nextProfile = current.profile
        const newLedger: CreditLedgerEntry[] = []

        if (target.usedAsQuotaCollateral > 0) {
          const reversal = -target.usedAsQuotaCollateral
          nextProfile = {
            ...current.profile,
            creditsBalance: current.profile.creditsBalance + reversal,
            updatedAt: nowIso,
          }
          newLedger.push({
            id: makeClientId('led'),
            createdAt: nowIso,
            date,
            amount: reversal,
            kind: 'exam_settlement',
            label: `Open exam deleted (collateral reversed): ${target.title}`,
            meta: {
              examId: target.id,
              subjectSlug: target.subjectSlug,
              reversedCollateral: target.usedAsQuotaCollateral,
            },
          })
        }

        const nextState: GamificationState = {
          ...current,
          profile: nextProfile,
          exams: nextExams,
          ledger: newLedger.length > 0 ? [...newLedger, ...remainingLedger] : remainingLedger,
        }

        await commitState(nextState, {
          profile: newLedger.length > 0 ? nextProfile : undefined,
          newLedger: newLedger.length > 0 ? newLedger : undefined,
          deleteLedgerIds: removedLedgerIds.length > 0 ? removedLedgerIds : undefined,
          deleteExamId: examId,
        })
        return true
      }

      const prevGrade = target.grade ?? 0
      const prevDelta =
        target.settledCreditDelta ??
        settleExam(target, prevGrade, target.settledAt).totalCreditDelta

      let nextProfile = current.profile
      const newLedger: CreditLedgerEntry[] = []
      if (prevDelta !== 0) {
        nextProfile = {
          ...current.profile,
          creditsBalance: current.profile.creditsBalance - prevDelta,
          updatedAt: nowIso,
        }
        newLedger.push({
          id: makeClientId('led'),
          createdAt: nowIso,
          date,
          amount: -prevDelta,
          kind: 'exam_settlement',
          label: `Settled exam deleted: ${target.title}`,
          meta: {
            examId: target.id,
            subjectSlug: target.subjectSlug,
            previousGrade: prevGrade,
            reversedCreditDelta: -prevDelta,
          },
        })
      }

      const removedComebacks = current.comebacks.filter((cb) => cb.examId === target.id)
      const deleteComebackIds = removedComebacks.map((cb) => cb.id)
      const nextComebacks =
        deleteComebackIds.length > 0
          ? current.comebacks.filter((cb) => cb.examId !== target.id)
          : current.comebacks

      const { nextSubjects, changedSubjects } = recomputeSubjectsAfterExamChange(
        current.subjects,
        nextExams,
        current.exams,
        new Set([target.subjectSlug]),
      )

      const nextState: GamificationState = {
        ...current,
        profile: nextProfile,
        subjects: nextSubjects,
        exams: nextExams,
        comebacks: nextComebacks,
        ledger: newLedger.length > 0 ? [...newLedger, ...remainingLedger] : remainingLedger,
      }

      await commitState(nextState, {
        profile: newLedger.length > 0 ? nextProfile : undefined,
        subjects: changedSubjects.length > 0 ? changedSubjects : undefined,
        newLedger: newLedger.length > 0 ? newLedger : undefined,
        deleteLedgerIds: removedLedgerIds.length > 0 ? removedLedgerIds : undefined,
        deleteExamId: examId,
        deleteComebackIds: deleteComebackIds.length > 0 ? deleteComebackIds : undefined,
      })
      return true
    },
    [commitState],
  )

  const updateExam = useCallback(
    async (
      examId: string,
      patch: {
        title?: string
        examDate?: string
        subjectSlug?: string
        evalTerm?: AcademicEvalTerm
        categoryId?: string | null
        categoryName?: string | null
        weightOverridePct?: number | null
        grade?: number
      },
    ) => {
      const current = stateRef.current
      const target = current.exams.find((e) => e.id === examId)
      if (!target) return null

      const nextTitle = patch.title !== undefined ? patch.title.trim() : target.title
      if (!nextTitle) throw new Error('Exam title is required')

      const nextExamDate = patch.examDate !== undefined ? patch.examDate : target.examDate
      if (!/^\d{4}-\d{2}-\d{2}$/.test(nextExamDate)) {
        throw new Error('Exam date must be YYYY-MM-DD')
      }

      const nextSubjectSlug =
        patch.subjectSlug !== undefined ? patch.subjectSlug : target.subjectSlug
      const nextEvalTerm =
        patch.evalTerm !== undefined ? normalizeEvalTerm(patch.evalTerm) : target.evalTerm
      const nextCategoryId =
        patch.categoryId !== undefined ? patch.categoryId : target.categoryId
      const nextCategoryName =
        patch.categoryName !== undefined ? patch.categoryName : target.categoryName
      const nextWeightOverridePct =
        patch.weightOverridePct !== undefined
          ? normalizeWeightOverride(patch.weightOverridePct)
          : target.weightOverridePct

      const updatedBase: ExamRecord = {
        ...target,
        title: nextTitle,
        examDate: nextExamDate,
        subjectSlug: nextSubjectSlug,
        evalTerm: nextEvalTerm,
        categoryId: nextCategoryId,
        categoryName: nextCategoryName,
        weightOverridePct: nextWeightOverridePct,
      }

      if (!target.settledAt) {
        const nextExams = current.exams
          .map((e) => (e.id === examId ? updatedBase : e))
          .sort((a, b) => a.examDate.localeCompare(b.examDate))

        const nextState: GamificationState = {
          ...current,
          exams: nextExams,
        }

        await commitState(nextState, { exams: [updatedBase] })
        return updatedBase
      }

      const nowIso = new Date().toISOString()
      const date = toLocalIsoDate()
      const prevGrade = target.grade ?? 0
      const nextGrade =
        patch.grade !== undefined && Number.isFinite(patch.grade)
          ? clampGrade(patch.grade)
          : prevGrade

      const prevDelta =
        target.settledCreditDelta ??
        settleExam(target, prevGrade, target.settledAt).totalCreditDelta
      const nextSettlement = settleExam(updatedBase, nextGrade, target.settledAt)
      const finalExam: ExamRecord = {
        ...nextSettlement.exam,
        settledCreditDelta: nextSettlement.totalCreditDelta,
      }

      const creditDiff = nextSettlement.totalCreditDelta - prevDelta
      let nextProfile = current.profile
      const newLedger: CreditLedgerEntry[] = []
      if (creditDiff !== 0) {
        nextProfile = {
          ...current.profile,
          creditsBalance: current.profile.creditsBalance + creditDiff,
          updatedAt: nowIso,
        }
        newLedger.push({
          id: makeClientId('led'),
          createdAt: nowIso,
          date,
          amount: creditDiff,
          kind: 'exam_settlement',
          label: `Exam grade adjusted (${prevGrade} -> ${finalExam.grade}): ${finalExam.title}`,
          meta: {
            examId: target.id,
            subjectSlug: finalExam.subjectSlug,
            previousGrade: prevGrade,
            newGrade: finalExam.grade,
            previousCreditDelta: prevDelta,
            newCreditDelta: nextSettlement.totalCreditDelta,
            creditDiff,
          },
        })
      }

      const existingComeback = current.comebacks.find(
        (cb) => cb.kind === 'exam' && cb.examId === target.id,
      )
      let nextComebacks = current.comebacks
      const changedComebacks: ComebackContract[] = []
      const deleteComebackIds: string[] = []

      if (nextSettlement.needsComeback) {
        const createdMs = Date.parse(nowIso)
        const expiresIso = new Date(
          (Number.isNaN(createdMs) ? Date.now() : createdMs) + 48 * 3_600_000,
        ).toISOString()

        if (!existingComeback) {
          const newComeback: ComebackContract = {
            id: makeClientId('cb'),
            kind: 'exam',
            status: 'active',
            createdAt: nowIso,
            expiresAt: expiresIso,
            cleanDaysLogged: 0,
            cleanDates: [],
            examId: target.id,
            mistakes: [],
            redoneExercise: false,
            resolvedAt: null,
          }
          nextComebacks = [newComeback, ...current.comebacks]
          changedComebacks.push(newComeback)
        } else if (prevGrade >= 7 && existingComeback.status !== 'active') {
          const reopened: ComebackContract = {
            ...existingComeback,
            status: 'active',
            expiresAt: expiresIso,
            resolvedAt: null,
          }
          nextComebacks = current.comebacks.map((cb) =>
            cb.id === existingComeback.id ? reopened : cb,
          )
          changedComebacks.push(reopened)
        }
      } else if (existingComeback && existingComeback.status === 'active') {
        nextComebacks = current.comebacks.filter((cb) => cb.id !== existingComeback.id)
        deleteComebackIds.push(existingComeback.id)
      }

      const nextExams = current.exams
        .map((e) => (e.id === examId ? finalExam : e))
        .sort((a, b) => a.examDate.localeCompare(b.examDate))

      const affectedSlugs = new Set<string>([target.subjectSlug, finalExam.subjectSlug])
      const { nextSubjects, changedSubjects } = recomputeSubjectsAfterExamChange(
        current.subjects,
        nextExams,
        current.exams,
        affectedSlugs,
      )

      const nextState: GamificationState = {
        ...current,
        profile: nextProfile,
        subjects: nextSubjects,
        exams: nextExams,
        comebacks: nextComebacks,
        ledger: newLedger.length > 0 ? [...newLedger, ...current.ledger] : current.ledger,
      }

      await commitState(nextState, {
        profile: newLedger.length > 0 ? nextProfile : undefined,
        subjects: changedSubjects.length > 0 ? changedSubjects : undefined,
        exams: [finalExam],
        comebacks: changedComebacks.length > 0 ? changedComebacks : undefined,
        deleteComebackIds: deleteComebackIds.length > 0 ? deleteComebackIds : undefined,
        newLedger: newLedger.length > 0 ? newLedger : undefined,
      })

      return finalExam
    },
    [commitState],
  )

  const logExamStudySession = useCallback(
    async (input: { examId: string; minutes: number; note?: string; date?: string }) => {
      const current = stateRef.current
      const target = current.exams.find((e) => e.id === input.examId)
      if (!target || target.settledAt) return null

      const frozenDelta = calculateExamStudyFrozenCredits(input.minutes)
      if (frozenDelta <= 0) return null

      const nowIso = new Date().toISOString()
      const date = input.date ?? toLocalIsoDate()
      const cleanNote = (input.note ?? '').trim()

      const updatedExam: ExamRecord = {
        ...target,
        frozenCredits: target.frozenCredits + frozenDelta,
      }

      // Exam study freezes credits inside the exam pool without adding spendable credits yet.
      const ledgerEntry: CreditLedgerEntry = {
        id: makeClientId('led'),
        createdAt: nowIso,
        date,
        amount: 0,
        kind: 'collateral',
        label: `Exam study frozen (+${frozenDelta} cr): ${target.title}`,
        meta: {
          examId: target.id,
          frozenDelta,
          minutes: Math.round(input.minutes),
          ...(cleanNote ? { note: cleanNote } : {}),
        },
      }

      const nextState: GamificationState = {
        ...current,
        exams: current.exams.map((e) => (e.id === target.id ? updatedExam : e)),
        ledger: [ledgerEntry, ...current.ledger],
      }

      await commitState(nextState, {
        exams: [updatedExam],
        newLedger: [ledgerEntry],
      })

      return { exam: updatedExam, frozenDelta }
    },
    [commitState],
  )

  const settleExamGrade = useCallback(
    async (input: {
      examId: string
      grade: number
      evalTerm?: AcademicEvalTerm
      categoryId?: string | null
      categoryName?: string | null
      weightOverridePct?: number | null
      updateSubjectGrade?: boolean
    }): Promise<SettleExamResult | null> => {
      const current = stateRef.current
      const target = current.exams.find((e) => e.id === input.examId)
      if (!target || target.settledAt) return null

      const nowIso = new Date().toISOString()
      const date = toLocalIsoDate()
      const baseExam: ExamRecord = {
        ...target,
        evalTerm:
          input.evalTerm !== undefined ? normalizeEvalTerm(input.evalTerm) : target.evalTerm,
        categoryId: input.categoryId !== undefined ? input.categoryId : target.categoryId,
        categoryName:
          input.categoryName !== undefined ? input.categoryName : target.categoryName,
        weightOverridePct:
          input.weightOverridePct !== undefined
            ? normalizeWeightOverride(input.weightOverridePct)
            : target.weightOverridePct,
      }

      const rawResult = settleExam(baseExam, input.grade, nowIso)
      const settledExam: ExamRecord = {
        ...rawResult.exam,
        settledCreditDelta: rawResult.totalCreditDelta,
      }
      const result: SettleExamResult = {
        ...rawResult,
        exam: settledExam,
      }

      const nextProfile: RpgProfile = {
        ...current.profile,
        creditsBalance: current.profile.creditsBalance + result.totalCreditDelta,
        updatedAt: nowIso,
      }

      const nextExams = current.exams.map((e) => (e.id === target.id ? settledExam : e))

      let updatedSubjects: AcademicSubject[] | undefined
      let nextSubjects = current.subjects
      if (input.updateSubjectGrade !== false) {
        const recomputed = recomputeSubjectsAfterExamChange(
          current.subjects,
          nextExams,
          current.exams,
          new Set([settledExam.subjectSlug]),
        )
        nextSubjects = recomputed.nextSubjects
        if (recomputed.changedSubjects.length > 0) {
          updatedSubjects = recomputed.changedSubjects
        }
      }

      let newComeback: ComebackContract | undefined
      let nextComebacks = current.comebacks
      if (result.needsComeback) {
        const createdMs = Date.parse(nowIso)
        const expiresIso = new Date(
          (Number.isNaN(createdMs) ? Date.now() : createdMs) + 48 * 3_600_000,
        ).toISOString()
        newComeback = {
          id: makeClientId('cb'),
          kind: 'exam',
          status: 'active',
          createdAt: nowIso,
          expiresAt: expiresIso,
          cleanDaysLogged: 0,
          cleanDates: [],
          examId: target.id,
          mistakes: [],
          redoneExercise: false,
          resolvedAt: null,
        }
        nextComebacks = [newComeback, ...current.comebacks]
      }

      const ledgerEntry: CreditLedgerEntry = {
        id: makeClientId('led'),
        createdAt: nowIso,
        date,
        amount: result.totalCreditDelta,
        kind: 'exam_settlement',
        label: `Exam settled (${settledExam.grade}/10): ${settledExam.title}`,
        meta: {
          examId: target.id,
          subjectSlug: settledExam.subjectSlug,
          evalTerm: settledExam.evalTerm,
          categoryId: settledExam.categoryId,
          grade: settledExam.grade,
          releaseRate: result.releaseRate,
          grossReleased: result.grossReleased,
          collateralDeducted: result.collateralDeducted,
          creditsReturned: result.creditsReturned,
          bonusCredits: result.bonusCredits,
          totalCreditDelta: result.totalCreditDelta,
          needsComeback: result.needsComeback,
          riskTag: result.riskTag,
        },
      }

      const nextState: GamificationState = {
        ...current,
        profile: nextProfile,
        subjects: nextSubjects,
        exams: nextExams,
        comebacks: nextComebacks,
        ledger: [ledgerEntry, ...current.ledger],
      }

      await commitState(nextState, {
        profile: nextProfile,
        subjects: updatedSubjects,
        exams: [settledExam],
        comebacks: newComeback ? [newComeback] : undefined,
        newLedger: [ledgerEntry],
      })

      return result
    },
    [commitState],
  )

  const updateSubjectDetails = useCallback(
    async (
      subjectId: string,
      patch: {
        evalWeights?: SubjectWeightsByEval
        isBoss?: boolean
        eval1Grade?: number
        currentGrade?: number
      },
    ) => {
      const current = stateRef.current
      const target = current.subjects.find((s) => s.id === subjectId)
      if (!target) return null

      const nextWeights =
        patch.evalWeights !== undefined
          ? normalizeEvalWeights(patch.evalWeights)
          : target.evalWeights
      const nextIsBoss = patch.isBoss !== undefined ? patch.isBoss : target.isBoss
      const nextEval1 =
        patch.eval1Grade !== undefined && Number.isFinite(patch.eval1Grade)
          ? clampGrade(patch.eval1Grade)
          : target.eval1Grade
      let nextCurrent =
        patch.currentGrade !== undefined && Number.isFinite(patch.currentGrade)
          ? clampGrade(patch.currentGrade)
          : target.currentGrade

      const draftSubject: AcademicSubject = {
        ...target,
        evalWeights: nextWeights,
        isBoss: nextIsBoss,
        eval1Grade: nextEval1,
        currentGrade: nextCurrent,
      }

      if (patch.evalWeights !== undefined && patch.currentGrade === undefined) {
        const recomputed = recomputeSubjectGradeFromExams(draftSubject, current.exams)
        if (recomputed.hasSettledExams) {
          nextCurrent = recomputed.computedCurrentGrade
        }
      }

      const updatedSubject: AcademicSubject = {
        ...draftSubject,
        currentGrade: nextCurrent,
      }

      const nextState: GamificationState = {
        ...current,
        subjects: current.subjects.map((s) => (s.id === subjectId ? updatedSubject : s)),
      }

      await commitState(nextState, { subjects: [updatedSubject] })
      return updatedSubject
    },
    [commitState],
  )

  const updateSubjectWeights = useCallback(
    async (subjectId: string, evalWeights: SubjectWeightsByEval) =>
      updateSubjectDetails(subjectId, { evalWeights }),
    [updateSubjectDetails],
  )

  const updateSubjectGrade = useCallback(
    async (subjectId: string, grade: number) =>
      updateSubjectDetails(subjectId, { currentGrade: grade }),
    [updateSubjectDetails],
  )

  const toggleSubjectBoss = useCallback(
    async (subjectId: string) => {
      const current = stateRef.current
      const target = current.subjects.find((s) => s.id === subjectId)
      if (!target) return null
      return updateSubjectDetails(subjectId, { isBoss: !target.isBoss })
    },
    [updateSubjectDetails],
  )

  const addSkillNode = useCallback(
    async (input: {
      tree: 'gam' | 'ioai'
      branch: string
      title: string
      metricNote?: string
      isWeakPoint?: boolean
    }) => {
      const current = stateRef.current
      const cleanBranch = input.branch.trim()
      const cleanTitle = input.title.trim()
      if (!cleanBranch || !cleanTitle) {
        throw new Error('Branch and title are required')
      }

      const baseSlug =
        `${input.tree}-${cleanBranch}-${cleanTitle}`
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '') || `${input.tree}-node`

      const existingSlugs = new Set(current.skillNodes.map((n) => n.slug))
      let slug = baseSlug
      let suffix = 2
      while (existingSlugs.has(slug)) {
        slug = `${baseSlug}-${suffix}`
        suffix += 1
      }

      const newNode: SkillNode = {
        id: makeClientId(input.tree),
        tree: input.tree,
        branch: cleanBranch,
        slug,
        title: cleanTitle,
        level: 0,
        isWeakPoint: Boolean(input.isWeakPoint),
        isMonthlyBoss: false,
        masteredRewardClaimed: false,
        metricNote: (input.metricNote ?? '').trim(),
      }

      const nextState: GamificationState = {
        ...current,
        skillNodes: [...current.skillNodes, newNode],
      }

      await commitState(nextState, { skillNodes: [newNode] })
      return newNode
    },
    [commitState],
  )

  const deleteSkillNode = useCallback(
    async (nodeId: string) => {
      const current = stateRef.current
      const exists = current.skillNodes.some((n) => n.id === nodeId)
      if (!exists) return false

      const nextState: GamificationState = {
        ...current,
        skillNodes: current.skillNodes.filter((n) => n.id !== nodeId),
      }

      await commitState(nextState, { deleteSkillNodeId: nodeId })
      return true
    },
    [commitState],
  )

  const logIoaiDeliverable = useCallback(
    async (input: {
      title: string
      nodeId?: string | null
      metricObtained: string
      linkUrl?: string
      durationMinutes?: number
      difficulty: IoaiDifficulty
      notes?: string
      date?: string
    }) => {
      const current = stateRef.current
      const cleanTitle = input.title.trim()
      const cleanMetric = input.metricObtained.trim()
      if (!cleanTitle || !cleanMetric) {
        throw new Error('Deliverable title and metric obtained are required')
      }

      const nowIso = new Date().toISOString()
      const date = input.date ?? toLocalIsoDate()
      const creditsAwarded = IOAI_DIFFICULTY_CREDITS[input.difficulty]

      const deliverable: IoaiDeliverable = {
        id: makeClientId('ioai-del'),
        externalId: null,
        date,
        createdAt: nowIso,
        title: cleanTitle,
        nodeId: input.nodeId ?? null,
        metricObtained: cleanMetric,
        linkUrl: (input.linkUrl ?? '').trim(),
        durationMinutes: Math.max(0, Math.round(input.durationMinutes ?? 0)),
        difficulty: input.difficulty,
        creditsAwarded,
        notes: (input.notes ?? '').trim(),
      }

      const nextProfile: RpgProfile = {
        ...current.profile,
        creditsBalance: current.profile.creditsBalance + creditsAwarded,
        updatedAt: nowIso,
      }

      const ledgerEntry: CreditLedgerEntry = {
        id: makeClientId('led'),
        createdAt: nowIso,
        date,
        amount: creditsAwarded,
        kind: 'ioai_deliverable',
        label: `IOAI deliverable (${input.difficulty}): ${cleanTitle}`,
        meta: {
          deliverableId: deliverable.id,
          nodeId: deliverable.nodeId,
          difficulty: input.difficulty,
          metricObtained: cleanMetric,
        },
      }

      const nextState: GamificationState = {
        ...current,
        profile: nextProfile,
        ioaiDeliverables: [deliverable, ...current.ioaiDeliverables],
        ledger: [ledgerEntry, ...current.ledger],
      }

      await commitState(nextState, {
        profile: nextProfile,
        newIoaiDeliverable: deliverable,
        newLedger: [ledgerEntry],
      })

      return deliverable
    },
    [commitState],
  )

  const logLinkedStudyCredits = useCallback(
    async (input: { title: string; minutes: number; date?: string; taskId: string }) => {
      const current = stateRef.current
      if (current.ledger.some((e) => e.meta?.taskId === input.taskId)) {
        return { awarded: 0, alreadySynced: true }
      }

      const cleanTitle = input.title.trim() || 'Study task'
      const cleanMinutes = Math.max(0, Math.round(input.minutes))
      const awarded = calculateIoaiTaskCredits(cleanMinutes)
      const nowIso = new Date().toISOString()
      const date = input.date ?? toLocalIsoDate()

      const nextProfile: RpgProfile = {
        ...current.profile,
        creditsBalance: current.profile.creditsBalance + awarded,
        updatedAt: nowIso,
      }

      const ledgerEntry: CreditLedgerEntry = {
        id: makeClientId('led'),
        createdAt: nowIso,
        date,
        amount: awarded,
        kind: 'earn',
        label: `IOAI study task: ${cleanTitle}`,
        meta: {
          taskId: input.taskId,
          minutes: cleanMinutes,
          source: 'planning',
        },
      }

      const nextState: GamificationState = {
        ...current,
        profile: nextProfile,
        ledger: [ledgerEntry, ...current.ledger],
      }

      await commitState(nextState, {
        profile: nextProfile,
        newLedger: [ledgerEntry],
      })

      return { awarded, alreadySynced: false, ledgerEntry }
    },
    [commitState],
  )

  const logIoaiPracticeMinutes = useCallback(
    async (input: {
      title: string
      minutes: number
      category: 'ioai' | 'algorithms'
      drillId?: string
      date?: string
    }) => {
      const cleanTitle = input.title.trim() || 'Timed practice'
      const cleanMinutes = Math.max(0, Math.round(input.minutes))
      if (cleanMinutes <= 0) {
        return { creditsAwarded: 0, minutes: 0, ledgerEntry: null }
      }

      const current = stateRef.current
      const creditsAwarded = Math.max(5, calculateIoaiTaskCredits(cleanMinutes))
      const nowIso = new Date().toISOString()
      const date = input.date ?? toLocalIsoDate()

      const nextProfile: RpgProfile = {
        ...current.profile,
        creditsBalance: current.profile.creditsBalance + creditsAwarded,
        updatedAt: nowIso,
      }

      const ledgerEntry: CreditLedgerEntry = {
        id: makeClientId('led'),
        createdAt: nowIso,
        date,
        amount: creditsAwarded,
        kind: 'earn',
        label: `IOAI timed practice (${input.category.toUpperCase()}): ${cleanTitle}`,
        meta: {
          source: 'timed_practice',
          category: input.category,
          minutes: cleanMinutes,
          drillId: input.drillId ?? null,
        },
      }

      const nextState: GamificationState = {
        ...current,
        profile: nextProfile,
        ledger: [ledgerEntry, ...current.ledger],
      }

      await commitState(nextState, {
        profile: nextProfile,
        newLedger: [ledgerEntry],
      })

      return { creditsAwarded, minutes: cleanMinutes, ledgerEntry }
    },
    [commitState],
  )

  const addEbook = useCallback(
    async (input: { title: string; author?: string; category: EbookCategory }) => {
      const current = stateRef.current
      const cleanTitle = input.title.trim()
      if (!cleanTitle) throw new Error('Book title is required')

      const nowIso = new Date().toISOString()
      const todayIso = toLocalIsoDate()

      const ebook: EbookRecord = {
        id: makeClientId('book'),
        title: cleanTitle,
        author: (input.author ?? '').trim(),
        category: input.category,
        progressPercent: 0,
        status: 'reading',
        startedAt: todayIso,
        completedAt: null,
        updatedAt: nowIso,
      }

      const nextState: GamificationState = {
        ...current,
        ebooks: [ebook, ...current.ebooks],
      }

      await commitState(nextState, { ebooks: [ebook] })
      return ebook
    },
    [commitState],
  )

  const updateEbookProgress = useCallback(
    async (ebookId: string, progressPercent: number) => {
      const current = stateRef.current
      const target = current.ebooks.find((b) => b.id === ebookId)
      if (!target) return null

      const clamped = formatPercentProgress(progressPercent)
      const nowIso = new Date().toISOString()
      const todayIso = toLocalIsoDate()
      const completed = clamped === 100

      const updatedEbook: EbookRecord = {
        ...target,
        progressPercent: clamped,
        status: completed ? 'completed' : 'reading',
        startedAt: target.startedAt ?? todayIso,
        completedAt: completed ? todayIso : null,
        updatedAt: nowIso,
      }

      const nextState: GamificationState = {
        ...current,
        ebooks: current.ebooks.map((b) => (b.id === ebookId ? updatedEbook : b)),
      }

      await commitState(nextState, { ebooks: [updatedEbook] })
      return updatedEbook
    },
    [commitState],
  )

  const deleteEbook = useCallback(
    async (ebookId: string) => {
      const current = stateRef.current
      const exists = current.ebooks.some((b) => b.id === ebookId)
      if (!exists) return false

      const nextState: GamificationState = {
        ...current,
        ebooks: current.ebooks.filter((b) => b.id !== ebookId),
      }

      await commitState(nextState, { deleteEbookId: ebookId })
      return true
    },
    [commitState],
  )

  const logReadingNote = useCallback(
    async (input: {
      ebookId: string
      chapterLabel?: string
      authorIdea: string
      whyDefended: string
      exampleConnection: string
      date?: string
    }) => {
      const current = stateRef.current
      if (!isReadingNoteValid(input)) {
        throw new Error('All three reading note reflection blocks are required')
      }

      const ebook = current.ebooks.find((b) => b.id === input.ebookId)
      if (!ebook) throw new Error('Ebook not found')

      const nowIso = new Date().toISOString()
      const date = input.date ?? toLocalIsoDate()
      const creditsAwarded = 6

      const noteBlock: ReadingNoteBlock = {
        id: makeClientId('rnote'),
        ebookId: ebook.id,
        date,
        createdAt: nowIso,
        chapterLabel: (input.chapterLabel ?? '').trim(),
        authorIdea: input.authorIdea.trim(),
        whyDefended: input.whyDefended.trim(),
        exampleConnection: input.exampleConnection.trim(),
        creditsAwarded,
      }

      const nextProfile: RpgProfile = {
        ...current.profile,
        creditsBalance: current.profile.creditsBalance + creditsAwarded,
        updatedAt: nowIso,
      }

      const ledgerEntry: CreditLedgerEntry = {
        id: makeClientId('led'),
        createdAt: nowIso,
        date,
        amount: creditsAwarded,
        kind: 'reading_note',
        label: `Reading note: ${ebook.title}`,
        meta: {
          noteId: noteBlock.id,
          ebookId: ebook.id,
          chapterLabel: noteBlock.chapterLabel,
        },
      }

      const nextState: GamificationState = {
        ...current,
        profile: nextProfile,
        readingNotes: [noteBlock, ...current.readingNotes],
        ledger: [ledgerEntry, ...current.ledger],
      }

      await commitState(nextState, {
        profile: nextProfile,
        newReadingNote: noteBlock,
        newLedger: [ledgerEntry],
      })

      return noteBlock
    },
    [commitState],
  )

  const logMentalMathSession = useCallback(
    async (input: {
      durationSec: number
      score: number
      mistakes: number
      accuracy: number
      config: ZetamacConfig
      date?: string
    }) => {
      const current = stateRef.current
      const nowIso = new Date().toISOString()
      const date = input.date ?? toLocalIsoDate()
      const cleanDurationSec = Math.max(0, Math.round(input.durationSec))
      const cleanScore = Math.max(0, Math.round(input.score))
      const cleanMistakes = Math.max(0, Math.round(input.mistakes))
      const cleanAccuracy = Math.round(Math.max(0, Math.min(100, input.accuracy)) * 100) / 100

      const cap = computeMentalAgilityDailyCap(current.ledger, date)
      const creditsAwarded =
        !cap.zetamacClaimed && cleanScore > 0 && cleanDurationSec >= 60
          ? Math.min(MENTAL_DISCIPLINE_REWARD, cap.remainingCr)
          : 0

      const previousPr = current.mentalMathSessions.reduce(
        (max, s) => Math.max(max, s.score),
        0,
      )
      const isNewPr = cleanScore > previousPr && cleanScore > 0

      const session: MentalMathSession = {
        id: makeClientId('zm'),
        date,
        createdAt: nowIso,
        durationSec: cleanDurationSec,
        score: cleanScore,
        mistakes: cleanMistakes,
        accuracy: cleanAccuracy,
        config: input.config,
        creditsAwarded,
      }

      const nextProfile: RpgProfile =
        creditsAwarded > 0
          ? {
              ...current.profile,
              creditsBalance: current.profile.creditsBalance + creditsAwarded,
              updatedAt: nowIso,
            }
          : current.profile

      const newLedgerEntries: CreditLedgerEntry[] =
        creditsAwarded > 0
          ? [
              {
                id: makeClientId('led'),
                createdAt: nowIso,
                date,
                amount: creditsAwarded,
                kind: 'mental_math',
                label: `Zetamac sprint (${cleanScore} pts)`,
                meta: {
                  sessionId: session.id,
                  score: cleanScore,
                  mistakes: cleanMistakes,
                  accuracy: cleanAccuracy,
                  durationSec: cleanDurationSec,
                },
              },
            ]
          : []

      const nextState: GamificationState = {
        ...current,
        profile: nextProfile,
        mentalMathSessions: [session, ...current.mentalMathSessions],
        ledger: [...newLedgerEntries, ...current.ledger],
      }

      await commitState(nextState, {
        profile: creditsAwarded > 0 ? nextProfile : undefined,
        newMentalMathSession: session,
        newLedger: newLedgerEntries,
      })

      return { session, creditsAwarded, isNewPr }
    },
    [commitState],
  )

  const logTypingSessionReward = useCallback(
    async (input: { wpm: number; accuracy: number; date?: string }) => {
      if (!isEligibleTypingReward(input.accuracy)) {
        return { validated: false, creditsAwarded: 0, alreadyClaimed: false }
      }

      const current = stateRef.current
      const date = input.date ?? toLocalIsoDate()
      const cap = computeMentalAgilityDailyCap(current.ledger, date)
      if (cap.typingClaimed) {
        return { validated: true, creditsAwarded: 0, alreadyClaimed: true }
      }

      const creditsAwarded = Math.min(MENTAL_DISCIPLINE_REWARD, cap.remainingCr)
      if (creditsAwarded <= 0) {
        return { validated: true, creditsAwarded: 0, alreadyClaimed: false }
      }

      const nowIso = new Date().toISOString()
      const cleanWpm = Math.max(0, Math.round(input.wpm))
      const accFrac = normalizeAccuracyFraction(input.accuracy)
      const accPct = Math.round(accFrac * 1000) / 10

      const nextProfile: RpgProfile = {
        ...current.profile,
        creditsBalance: current.profile.creditsBalance + creditsAwarded,
        updatedAt: nowIso,
      }

      const ledgerEntry: CreditLedgerEntry = {
        id: makeClientId('led'),
        createdAt: nowIso,
        date,
        amount: creditsAwarded,
        kind: 'typing',
        label: `Typing drill (${cleanWpm} WPM · ${accPct}%)`,
        meta: {
          wpm: cleanWpm,
          accuracy: accFrac,
        },
      }

      const nextState: GamificationState = {
        ...current,
        profile: nextProfile,
        ledger: [ledgerEntry, ...current.ledger],
      }

      await commitState(nextState, {
        profile: nextProfile,
        newLedger: [ledgerEntry],
      })

      return { validated: true, creditsAwarded, alreadyClaimed: false }
    },
    [commitState],
  )

  const updateChessUsernames = useCallback(
    async (input: { chessComUsername?: string; lichessUsername?: string }) => {
      const current = stateRef.current
      const nowIso = new Date().toISOString()

      const nextProfile: RpgProfile = {
        ...current.profile,
        chessComUsername:
          input.chessComUsername !== undefined
            ? input.chessComUsername.trim()
            : (current.profile.chessComUsername ?? ''),
        lichessUsername:
          input.lichessUsername !== undefined
            ? input.lichessUsername.trim()
            : (current.profile.lichessUsername ?? ''),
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

  const syncChessAccounts = useCallback(
    async (overrides?: { chessComUsername?: string; lichessUsername?: string }) => {
      const current = stateRef.current
      const chessComUsername =
        overrides?.chessComUsername !== undefined
          ? overrides.chessComUsername.trim()
          : (current.profile.chessComUsername ?? '').trim()
      const lichessUsername =
        overrides?.lichessUsername !== undefined
          ? overrides.lichessUsername.trim()
          : (current.profile.lichessUsername ?? '').trim()
      const todayIso = toLocalIsoDate()

      const res = await fetch('/api/gamification/chess-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chessComUsername,
          lichessUsername,
          todayIso,
          previousLichessPuzzleGames:
            current.profile.chessSnapshot?.lichess?.puzzleGamesTotal ?? null,
          previousSyncedDate: current.profile.chessSnapshot?.syncedAt?.slice(0, 10) ?? null,
        }),
      })

      if (!res.ok) {
        const msg = await res.text().catch(() => '')
        throw new Error(msg || `Chess sync failed (${res.status})`)
      }

      const snapshot = (await res.json()) as ChessSyncSnapshot
      const latest = stateRef.current
      const nowIso = new Date().toISOString()

      let nextCreditsBalance = latest.profile.creditsBalance
      let nextChessSessions = latest.chessSessions
      let nextLedger = latest.ledger
      const cloudDelta: CloudDelta = {}

      const lichessPuzzlesToday = snapshot.lichessPuzzlesToday ?? 0
      if (lichessPuzzlesToday > 0) {
        const existingAuto = latest.chessSessions.find(
          (s) =>
            s.date === todayIso &&
            s.platform === 'lichess' &&
            s.kind === 'puzzles' &&
            typeof s.notes === 'string' &&
            s.notes.startsWith('Lichess · auto-synced'),
        )

        if (existingAuto) {
          const nextCount = Math.max(existingAuto.puzzlesSolved, lichessPuzzlesToday)
          if (nextCount > existingAuto.puzzlesSolved) {
            const updatedSession: ChessTrainingSession = {
              ...existingAuto,
              puzzlesSolved: nextCount,
            }
            nextChessSessions = latest.chessSessions.map((s) =>
              s.id === existingAuto.id ? updatedSession : s,
            )
            cloudDelta.updateChessSession = updatedSession
          }
        } else {
          const cap = computeMentalAgilityDailyCap(latest.ledger, todayIso)
          const creditsAwarded =
            !cap.chessClaimed && cap.remainingCr > 0
              ? Math.min(MENTAL_DISCIPLINE_REWARD, cap.remainingCr)
              : 0

          const autoSession: ChessTrainingSession = {
            id: makeClientId('chess'),
            date: todayIso,
            createdAt: nowIso,
            kind: 'puzzles',
            platform: 'lichess',
            puzzlesSolved: lichessPuzzlesToday,
            notes: 'Lichess · auto-synced daily puzzles',
            creditsAwarded,
          }

          nextChessSessions = [autoSession, ...latest.chessSessions]
          cloudDelta.newChessSession = autoSession

          if (creditsAwarded > 0) {
            nextCreditsBalance += creditsAwarded
            const autoLedger: CreditLedgerEntry = {
              id: makeClientId('led'),
              createdAt: nowIso,
              date: todayIso,
              amount: creditsAwarded,
              kind: 'chess_training',
              label: 'Chess training (puzzles)',
              meta: {
                sessionId: autoSession.id,
                kind: 'puzzles',
                platform: 'lichess',
                puzzlesSolved: lichessPuzzlesToday,
              },
            }
            nextLedger = [autoLedger, ...latest.ledger]
            cloudDelta.newLedger = [autoLedger]
          }
        }
      }

      const nextProfile: RpgProfile = {
        ...latest.profile,
        creditsBalance: nextCreditsBalance,
        chessComUsername:
          overrides?.chessComUsername !== undefined
            ? chessComUsername
            : (latest.profile.chessComUsername ?? ''),
        lichessUsername:
          overrides?.lichessUsername !== undefined
            ? lichessUsername
            : (latest.profile.lichessUsername ?? ''),
        chessSnapshot: snapshot,
        updatedAt: nowIso,
      }

      cloudDelta.profile = nextProfile

      const nextState: GamificationState = {
        ...latest,
        profile: nextProfile,
        chessSessions: nextChessSessions,
        ledger: nextLedger,
      }

      await commitState(nextState, cloudDelta)
      return snapshot
    },
    [commitState],
  )

  const logChessTrainingSession = useCallback(
    async (input: {
      kind: ChessTrainingKind
      platform: ChessTrainingPlatform
      puzzlesSolved?: number
      notes?: string
      date?: string
    }) => {
      const current = stateRef.current
      const nowIso = new Date().toISOString()
      const date = input.date ?? toLocalIsoDate()
      const cap = computeMentalAgilityDailyCap(current.ledger, date)
      const creditsAwarded = !cap.chessClaimed
        ? Math.min(MENTAL_DISCIPLINE_REWARD, cap.remainingCr)
        : 0

      const puzzlesSolved = Math.max(0, Math.round(input.puzzlesSolved ?? 0))
      const notes = (input.notes ?? '').trim()

      const session: ChessTrainingSession = {
        id: makeClientId('chess'),
        date,
        createdAt: nowIso,
        kind: input.kind,
        platform: input.platform,
        puzzlesSolved,
        notes,
        creditsAwarded,
      }

      const nextProfile: RpgProfile =
        creditsAwarded > 0
          ? {
              ...current.profile,
              creditsBalance: current.profile.creditsBalance + creditsAwarded,
              updatedAt: nowIso,
            }
          : current.profile

      const newLedgerEntries: CreditLedgerEntry[] =
        creditsAwarded > 0
          ? [
              {
                id: makeClientId('led'),
                createdAt: nowIso,
                date,
                amount: creditsAwarded,
                kind: 'chess_training',
                label: `Chess training (${input.kind.replace('_', ' ')})`,
                meta: {
                  sessionId: session.id,
                  kind: input.kind,
                  platform: input.platform,
                  puzzlesSolved,
                },
              },
            ]
          : []

      const nextState: GamificationState = {
        ...current,
        profile: nextProfile,
        chessSessions: [session, ...current.chessSessions],
        ledger: [...newLedgerEntries, ...current.ledger],
      }

      await commitState(nextState, {
        profile: creditsAwarded > 0 ? nextProfile : undefined,
        newChessSession: session,
        newLedger: newLedgerEntries,
      })

      return { session, creditsAwarded }
    },
    [commitState],
  )

  const createShopReward = useCallback(
    async (input: { title: string; costCredits: number }) => {
      const current = stateRef.current
      const cleanTitle = input.title.trim()
      if (!cleanTitle) throw new Error('Reward title is required')

      const cleanCost = Math.round(input.costCredits)
      if (!Number.isFinite(input.costCredits) || cleanCost <= 0) {
        throw new Error('Reward cost must be a positive integer')
      }

      const nowIso = new Date().toISOString()
      const reward: ShopReward = {
        id: makeClientId('shop'),
        title: cleanTitle,
        costCredits: cleanCost,
        createdAt: nowIso,
      }

      const nextState: GamificationState = {
        ...current,
        shopRewards: [reward, ...current.shopRewards],
      }

      await commitState(nextState, { shopRewards: [reward] })
      return reward
    },
    [commitState],
  )

  const deleteShopReward = useCallback(
    async (id: string) => {
      const current = stateRef.current
      const exists = current.shopRewards.some((r) => r.id === id)
      if (!exists) return false

      const nextState: GamificationState = {
        ...current,
        shopRewards: current.shopRewards.filter((r) => r.id !== id),
      }

      await commitState(nextState, { deleteShopRewardId: id })
      return true
    },
    [commitState],
  )

  const purchaseShopReward = useCallback(
    async (id: string) => {
      const current = stateRef.current
      const reward = current.shopRewards.find((r) => r.id === id)
      if (!reward) throw new Error('Shop reward not found')

      if (current.profile.creditsBalance < reward.costCredits) {
        throw new Error(
          `Insufficient credits: need ${reward.costCredits} cr, have ${current.profile.creditsBalance} cr`,
        )
      }

      const nowIso = new Date().toISOString()
      const date = toLocalIsoDate()

      const nextProfile: RpgProfile = {
        ...current.profile,
        creditsBalance: current.profile.creditsBalance - reward.costCredits,
        updatedAt: nowIso,
      }

      const ledgerEntry: CreditLedgerEntry = {
        id: makeClientId('led'),
        createdAt: nowIso,
        date,
        amount: -reward.costCredits,
        kind: 'spend',
        label: `Shop reward: ${reward.title}`,
        meta: {
          source: 'shop',
          rewardId: reward.id,
          description: reward.title,
          costCredits: reward.costCredits,
        },
      }

      const nextState: GamificationState = {
        ...current,
        profile: nextProfile,
        ledger: [ledgerEntry, ...current.ledger],
      }

      await commitState(nextState, {
        profile: nextProfile,
        newLedger: [ledgerEntry],
      })

      return {
        reward,
        ledgerEntry,
        creditsBalance: nextProfile.creditsBalance,
      }
    },
    [commitState],
  )

  const acknowledgeRank = useCallback(
    async (rank: PlayerRank) => {
      const current = stateRef.current
      if (current.profile.lastSeenRank === rank) {
        return current.profile
      }

      const nowIso = new Date().toISOString()
      const nextProfile: RpgProfile = {
        ...current.profile,
        lastSeenRank: rank,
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

  const syncFinancialBalances = useCallback(
    async (input: {
      freeBalance: number
      interrailVault: number
      interrailGoal?: number
    }): Promise<void> => {
      const current = stateRef.current
      const nextFree = round2(Math.max(0, input.freeBalance))
      const nextVault = round2(Math.max(0, input.interrailVault))
      const nextGoal =
        input.interrailGoal !== undefined
          ? round2(Math.max(0, input.interrailGoal))
          : undefined

      if (
        Math.abs(nextFree - current.profile.freeBalance) < 0.01 &&
        Math.abs(nextVault - current.profile.interrailVault) < 0.01 &&
        (nextGoal === undefined || Math.abs(nextGoal - current.profile.interrailGoal) < 0.01)
      ) {
        return
      }

      const nowIso = new Date().toISOString()
      const nextProfile: RpgProfile = {
        ...current.profile,
        freeBalance: nextFree,
        interrailVault: nextVault,
        ...(nextGoal !== undefined ? { interrailGoal: nextGoal } : {}),
        updatedAt: nowIso,
      }

      const nextState: GamificationState = {
        ...current,
        profile: nextProfile,
      }

      await commitState(nextState, { profile: nextProfile })
    },
    [commitState],
  )

  const resetStats = useCallback(async (): Promise<void> => {
    const current = stateRef.current
    const now = new Date()
    const nowIso = now.toISOString()
    const freshSkillNodes = createSeedSkillNodes()

    const resetProfile: RpgProfile = {
      ...current.profile,
      creditsBalance: 0,
      quotaStreak: 0,
      isDebtor: false,
      physicalBattery: 85,
      mentalBattery: 85,
      lastSeenRank: null,
      lastClosedWeekKey: getPreviousClosedSundayWeekKey(now),
      chessSnapshot: null,
      updatedAt: nowIso,
    }

    const resetExams: ExamRecord[] = current.exams.map((ex) => ({
      ...ex,
      frozenCredits: 0,
      usedAsQuotaCollateral: 0,
    }))

    const nextState: GamificationState = {
      ...current,
      profile: resetProfile,
      checkins: {},
      ledger: [],
      weeklyCycles: [],
      comebacks: [],
      exams: resetExams,
      skillNodes: freshSkillNodes,
      gymSessions: [],
      clubSessions: [],
      ioaiDeliverables: [],
      readingNotes: [],
      mentalMathSessions: [],
      chessSessions: [],
    }

    if (isCloudMode()) {
      const userId = cloudUserIdRef.current
      if (!userId) throw new Error('Not authenticated')
      const supabase = getSupabaseClient()
      if (!supabase) throw new Error('Supabase client is not configured')

      const deleteTables = [
        'rpg_daily_checkins',
        'rpg_credit_ledger',
        'rpg_weekly_cycles',
        'rpg_comebacks',
        'rpg_gym_sessions',
        'rpg_club_sessions',
        'rpg_ioai_deliverables',
        'rpg_reading_notes',
        'rpg_mental_math_sessions',
        'rpg_chess_sessions',
      ] as const

      const deleteResults = await Promise.all(
        deleteTables.map((table) => supabase.from(table).delete().eq('user_id', userId)),
      )
      for (const res of deleteResults) {
        if (res.error) throw new Error(res.error.message)
      }

      if (resetExams.length > 0) {
        const { error: examsErr } = await supabase
          .from('rpg_exams')
          .update({ frozen_credits: 0, used_as_quota_collateral: 0 })
          .eq('user_id', userId)
        if (examsErr) throw new Error(examsErr.message)
      }

      const { error: profileErr } = await supabase
        .from('rpg_profiles')
        .upsert(profileToRow(userId, resetProfile), { onConflict: 'user_id' })
      if (profileErr) throw new Error(profileErr.message)

      const { error: delSkillsErr } = await supabase
        .from('rpg_skill_nodes')
        .delete()
        .eq('user_id', userId)
      if (delSkillsErr) throw new Error(delSkillsErr.message)

      const { error: upsertSkillsErr } = await supabase
        .from('rpg_skill_nodes')
        .upsert(freshSkillNodes.map((node) => skillNodeToRow(userId, node)), {
          onConflict: 'user_id,slug',
        })
      if (upsertSkillsErr) throw new Error(upsertSkillsErr.message)
    } else {
      await writeFile('gamification', 'json', nextState)
    }

    stateRef.current = nextState
    setState(nextState)
  }, [])

  const logSimpleGymSession = useCallback(
    async (input: {
      date?: string
      splitName: string
      splitId?: string
    }): Promise<{ creditsAwarded: number; alreadyLoggedToday: boolean }> => {
      const current = stateRef.current
      const nowIso = new Date().toISOString()
      const date = input.date ?? toLocalIsoDate()
      const cleanName = input.splitName.trim() || 'Workout'

      const alreadyLoggedToday =
        current.gymSessions.some((s) => s.date === date && s.totalCredits > 0) ||
        current.ledger.some((e) => e.date === date && e.kind === 'gym_session' && e.amount > 0)

      const creditsAwarded = alreadyLoggedToday ? 0 : 20

      const session: GymSessionRecord = {
        id: makeClientId('gym'),
        date,
        startedAt: nowIso,
        finishedAt: nowIso,
        isFourthOptionalDay: false,
        entries: [],
        baseCredits: creditsAwarded,
        tierCredits: 0,
        prCredits: 0,
        optionalDayBonus: 0,
        totalCredits: creditsAwarded,
        notes: cleanName,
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

      const nextProfile: RpgProfile =
        creditsAwarded > 0
          ? {
              ...current.profile,
              creditsBalance: current.profile.creditsBalance + creditsAwarded,
              updatedAt: nowIso,
            }
          : current.profile

      const newLedgerEntries: CreditLedgerEntry[] =
        creditsAwarded > 0
          ? [
              {
                id: makeClientId('led'),
                createdAt: nowIso,
                date,
                amount: creditsAwarded,
                kind: 'gym_session',
                label: `Workout logged (${cleanName})`,
                meta: {
                  sessionId: session.id,
                  splitName: cleanName,
                  ...(input.splitId ? { splitId: input.splitId } : {}),
                  simple: true,
                },
              },
            ]
          : []

      const nextState: GamificationState = {
        ...current,
        profile: nextProfile,
        checkins: { ...current.checkins, [date]: updatedCheckin },
        ledger: [...newLedgerEntries, ...current.ledger],
        gymSessions: [session, ...current.gymSessions],
      }

      await commitState(nextState, {
        profile: creditsAwarded > 0 ? nextProfile : undefined,
        checkin: updatedCheckin,
        newLedger: newLedgerEntries,
        newGymSession: session,
      })

      return { creditsAwarded, alreadyLoggedToday }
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
    createExam,
    deleteExam,
    updateExam,
    logExamStudySession,
    settleExamGrade,
    updateSubjectDetails,
    updateSubjectWeights,
    updateSubjectGrade,
    toggleSubjectBoss,
    addSkillNode,
    deleteSkillNode,
    logIoaiDeliverable,
    logLinkedStudyCredits,
    logIoaiPracticeMinutes,
    addEbook,
    updateEbookProgress,
    deleteEbook,
    logReadingNote,
    logMentalMathSession,
    logTypingSessionReward,
    updateChessUsernames,
    syncChessAccounts,
    logChessTrainingSession,
    createShopReward,
    deleteShopReward,
    purchaseShopReward,
    acknowledgeRank,
    syncFinancialBalances,
    resetStats,
    logSimpleGymSession,
    refresh: load,
  }
}

export type UseGamificationReturn = ReturnType<typeof useGamification>
