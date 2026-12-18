// Pure bidirectional mappers between Supabase `rpg_*` rows and GamificationState types.

import {
  createEmptyEvalWeights,
  normalizeEvalTerm,
  normalizeEvalWeights,
} from './academicEngine'
import type {
  AcademicEvalTerm,
  AcademicSubject,
  BodyState,
  BodyZone,
  ChessSyncSnapshot,
  ChessTrainingKind,
  ChessTrainingPlatform,
  ChessTrainingSession,
  ClubSessionRecord,
  ComebackContract,
  CreditLedgerEntry,
  CreditLedgerKind,
  DailyCheckin,
  DayActivityType,
  EbookCategory,
  EbookRecord,
  EbookStatus,
  ExamRecord,
  GemCategory,
  GemTransaction,
  GymExercise,
  GymMetricType,
  GymSessionEntry,
  GymSessionRecord,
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
  WeeklyCycleRecord,
} from './types'
import { DEFAULT_ZETAMAC_CONFIG, type ZetamacConfig } from './zetamacEngine'

export interface RpgProfileRow {
  user_id: string
  credits_balance: number
  weekly_quota: number
  quota_streak: number
  is_debtor: boolean
  free_balance: number | string
  free_cap: number | string
  interrail_vault: number | string
  interrail_goal: number | string
  interrail_target_date: string
  physical_battery: number
  mental_battery: number
  last_closed_week_key: string | null
  last_seen_rank?: string | null
  chess_com_username?: string | null
  lichess_username?: string | null
  chess_snapshot?: ChessSyncSnapshot | Record<string, unknown> | null
  seeded_at: string
  updated_at: string
}

export interface RpgDailyCheckinRow {
  id?: string
  user_id: string
  date: string
  sleep_hours: number | string | null
  body_state: BodyState | null
  injured_zones: BodyZone[]
  physical_battery: number
  mental_battery: number
  social_minutes: number
  social_burned_credits: number
  gaming_hours: number | string
  reading_done: boolean
  day_type: DayActivityType | null
  micro_mission_done: boolean
  night_closed: boolean
  discipline_score: number | null
  notes: string
  updated_at: string
}

export interface RpgCreditLedgerRow {
  id: string
  user_id: string
  created_at: string
  date: string
  amount: number
  kind: CreditLedgerKind
  label: string
  meta: Record<string, unknown>
}

export interface RpgGemTransactionRow {
  id: string
  user_id: string
  created_at: string
  date: string
  amount: number | string
  category: GemCategory
  to_free: number | string
  to_vault: number | string
  note: string
}

export interface RpgWeeklyCycleRow {
  id: string
  user_id: string
  week_key: string
  closed_at: string
  quota: number
  balance_before: number
  collateral_used: number
  balance_after: number
  rollover_kept: number
  expired_surplus: number
  passed: boolean
  streak_after: number
}

export interface RpgComebackRow {
  id: string
  user_id: string
  kind: 'quota' | 'exam'
  status: 'active' | 'completed' | 'failed'
  created_at: string
  expires_at: string
  clean_days_logged: number
  clean_dates: string[]
  exam_id: string | null
  mistakes: string[]
  redone_exercise: boolean
  resolved_at: string | null
}

export interface RpgAcademicSubjectRow {
  id: string
  user_id: string
  slug: string
  name: string
  eval1_grade: number | string
  current_grade: number | string
  is_boss: boolean
  eval_weights?: SubjectWeightsByEval | Record<string, unknown> | null
}

export interface RpgExamRow {
  id: string
  user_id: string
  subject_slug: string
  title: string
  exam_date: string
  frozen_credits: number
  used_as_quota_collateral: number
  grade: number | string | null
  settled_at: string | null
  risk_tag: string | null
  eval_term?: AcademicEvalTerm | number | null
  category_id?: string | null
  category_name?: string | null
  weight_override_pct?: number | string | null
  settled_credit_delta?: number | null
}

export interface RpgSkillNodeRow {
  id: string
  user_id: string
  tree: 'gam' | 'ioai'
  branch: string
  slug: string
  title: string
  level: number
  is_weak_point: boolean
  is_monthly_boss: boolean
  mastered_reward_claimed?: boolean
  metric_note: string
}

export interface RpgGymExerciseRow {
  id: string
  user_id: string
  slug: string
  name: string
  tier: GymTier
  metric_type: GymMetricType
  affected_zones: BodyZone[]
  default_rest_sec: number
  pr_weight_kg: number | string | null
  pr_reps: number | null
  pr_seconds: number | string | null
  pr_cm: number | string | null
  pr_display: string
  is_custom: boolean
  updated_at: string
}

export interface RpgGymSessionRow {
  id: string
  user_id: string
  date: string
  started_at: string
  finished_at: string
  is_fourth_optional_day: boolean
  entries: GymSessionEntry[]
  base_credits: number
  tier_credits: number | string
  pr_credits: number
  optional_day_bonus: number
  total_credits: number
  notes: string
}

export interface RpgClubSessionRow {
  id: string
  user_id: string
  date: string
  created_at: string
  node_ids: string[]
  weak_point_node_ids: string[]
  base_credits: number
  weak_point_bonus: number
  total_credits: number
  notes: string
}

export interface RpgIoaiDeliverableRow {
  id: string
  user_id: string
  external_id: string | null
  date: string
  created_at: string
  title: string
  node_id: string | null
  metric_obtained: string
  link_url: string
  duration_minutes: number
  difficulty: IoaiDifficulty
  credits_awarded: number
  notes: string
}

export interface RpgEbookRow {
  id: string
  user_id: string
  title: string
  author: string
  category: EbookCategory
  progress_percent: number
  status: EbookStatus
  started_at: string | null
  completed_at: string | null
  updated_at: string
}

export interface RpgReadingNoteRow {
  id: string
  user_id: string
  ebook_id: string
  date: string
  created_at: string
  chapter_label: string
  author_idea: string
  why_defended: string
  example_connection: string
  credits_awarded: number
}

export interface RpgMentalMathSessionRow {
  id: string
  user_id: string
  date: string
  created_at: string
  duration_sec: number
  score: number
  mistakes: number
  accuracy: number | string
  config: ZetamacConfig | null
  credits_awarded: number
}

export interface RpgChessSessionRow {
  id: string
  user_id: string
  date: string
  created_at: string
  kind: ChessTrainingKind
  platform: ChessTrainingPlatform
  puzzles_solved: number
  notes: string
  credits_awarded: number
}

export interface RpgShopRewardRow {
  id: string
  user_id: string
  title: string
  cost_credits: number
  created_at: string
}

const num = (v: number | string | null | undefined, fallback = 0): number => {
  if (v === null || v === undefined) return fallback
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : fallback
}

const VALID_PLAYER_RANKS: ReadonlySet<string> = new Set<PlayerRank>(['E', 'D', 'C', 'B', 'A', 'S'])

export function parsePlayerRank(raw: unknown): PlayerRank | null {
  return typeof raw === 'string' && VALID_PLAYER_RANKS.has(raw) ? (raw as PlayerRank) : null
}

function parseChessSnapshot(raw: unknown): ChessSyncSnapshot | null {
  if (!raw || typeof raw !== 'object') return null
  const candidate = raw as Partial<ChessSyncSnapshot>
  if (typeof candidate.syncedAt !== 'string' || !candidate.syncedAt) return null
  return {
    chessCom: candidate.chessCom ?? null,
    lichess: candidate.lichess ?? null,
    recentGames: Array.isArray(candidate.recentGames) ? candidate.recentGames : [],
    blitzBulletTodayCount:
      typeof candidate.blitzBulletTodayCount === 'number' ? candidate.blitzBulletTodayCount : 0,
    blitzBulletTodayMinutes:
      typeof candidate.blitzBulletTodayMinutes === 'number' ? candidate.blitzBulletTodayMinutes : 0,
    syncedAt: candidate.syncedAt,
  }
}

export function profileFromRow(row: RpgProfileRow): RpgProfile {
  return {
    creditsBalance: row.credits_balance,
    weeklyQuota: row.weekly_quota,
    quotaStreak: row.quota_streak,
    isDebtor: row.is_debtor,
    freeBalance: num(row.free_balance, 0),
    freeCap: num(row.free_cap, 20),
    interrailVault: num(row.interrail_vault, 65),
    interrailGoal: num(row.interrail_goal, 850),
    interrailTargetDate: row.interrail_target_date,
    physicalBattery: row.physical_battery,
    mentalBattery: row.mental_battery,
    lastClosedWeekKey: row.last_closed_week_key,
    lastSeenRank: parsePlayerRank(row.last_seen_rank),
    chessComUsername: row.chess_com_username ?? '',
    lichessUsername: row.lichess_username ?? '',
    chessSnapshot: parseChessSnapshot(row.chess_snapshot),
    seededAt: row.seeded_at,
    updatedAt: row.updated_at,
  }
}

export function profileToRow(userId: string, p: RpgProfile): RpgProfileRow {
  return {
    user_id: userId,
    credits_balance: p.creditsBalance,
    weekly_quota: p.weeklyQuota,
    quota_streak: p.quotaStreak,
    is_debtor: p.isDebtor,
    free_balance: p.freeBalance,
    free_cap: p.freeCap,
    interrail_vault: p.interrailVault,
    interrail_goal: p.interrailGoal,
    interrail_target_date: p.interrailTargetDate,
    physical_battery: p.physicalBattery,
    mental_battery: p.mentalBattery,
    last_closed_week_key: p.lastClosedWeekKey,
    last_seen_rank: p.lastSeenRank ?? null,
    chess_com_username: p.chessComUsername?.trim() || null,
    lichess_username: p.lichessUsername?.trim() || null,
    chess_snapshot: p.chessSnapshot ?? {},
    seeded_at: p.seededAt,
    updated_at: p.updatedAt,
  }
}

export function checkinFromRow(row: RpgDailyCheckinRow): DailyCheckin {
  return {
    id: row.id ?? `chk-${row.date}`,
    date: row.date,
    sleepHours: row.sleep_hours === null ? null : num(row.sleep_hours, 0),
    bodyState: row.body_state,
    injuredZones: Array.isArray(row.injured_zones) ? row.injured_zones : [],
    physicalBattery: row.physical_battery,
    mentalBattery: row.mental_battery,
    socialMinutes: row.social_minutes,
    socialBurnedCredits: row.social_burned_credits,
    gamingHours: num(row.gaming_hours, 0),
    readingDone: row.reading_done,
    dayType: row.day_type,
    microMissionDone: row.micro_mission_done,
    nightClosed: row.night_closed,
    disciplineScore: row.discipline_score,
    notes: row.notes ?? '',
    updatedAt: row.updated_at,
  }
}

export function checkinToRow(userId: string, c: DailyCheckin): Omit<RpgDailyCheckinRow, 'id'> {
  return {
    user_id: userId,
    date: c.date,
    sleep_hours: c.sleepHours,
    body_state: c.bodyState,
    injured_zones: c.injuredZones,
    physical_battery: c.physicalBattery,
    mental_battery: c.mentalBattery,
    social_minutes: c.socialMinutes,
    social_burned_credits: c.socialBurnedCredits,
    gaming_hours: c.gamingHours,
    reading_done: c.readingDone,
    day_type: c.dayType,
    micro_mission_done: c.microMissionDone,
    night_closed: c.nightClosed,
    discipline_score: c.disciplineScore,
    notes: c.notes,
    updated_at: c.updatedAt,
  }
}

export function ledgerFromRow(row: RpgCreditLedgerRow): CreditLedgerEntry {
  return {
    id: row.id,
    createdAt: row.created_at,
    date: row.date,
    amount: row.amount,
    kind: row.kind,
    label: row.label,
    meta: row.meta ?? {},
  }
}

export function ledgerToRow(userId: string, e: CreditLedgerEntry): RpgCreditLedgerRow {
  return {
    id: e.id,
    user_id: userId,
    created_at: e.createdAt,
    date: e.date,
    amount: e.amount,
    kind: e.kind,
    label: e.label,
    meta: e.meta ?? {},
  }
}

export function gemFromRow(row: RpgGemTransactionRow): GemTransaction {
  return {
    id: row.id,
    createdAt: row.created_at,
    date: row.date,
    amount: num(row.amount, 0),
    category: row.category,
    toFree: num(row.to_free, 0),
    toVault: num(row.to_vault, 0),
    note: row.note ?? '',
  }
}

export function gemToRow(userId: string, t: GemTransaction): RpgGemTransactionRow {
  return {
    id: t.id,
    user_id: userId,
    created_at: t.createdAt,
    date: t.date,
    amount: t.amount,
    category: t.category,
    to_free: t.toFree,
    to_vault: t.toVault,
    note: t.note,
  }
}

export function weeklyCycleFromRow(row: RpgWeeklyCycleRow): WeeklyCycleRecord {
  return {
    id: row.id,
    weekKey: row.week_key,
    closedAt: row.closed_at,
    quota: row.quota,
    balanceBefore: row.balance_before,
    collateralUsed: row.collateral_used,
    balanceAfter: row.balance_after,
    rolloverKept: row.rollover_kept,
    expiredSurplus: row.expired_surplus,
    passed: row.passed,
    streakAfter: row.streak_after,
  }
}

export function weeklyCycleToRow(userId: string, w: WeeklyCycleRecord): RpgWeeklyCycleRow {
  return {
    id: w.id,
    user_id: userId,
    week_key: w.weekKey,
    closed_at: w.closedAt,
    quota: w.quota,
    balance_before: w.balanceBefore,
    collateral_used: w.collateralUsed,
    balance_after: w.balanceAfter,
    rollover_kept: w.rolloverKept,
    expired_surplus: w.expiredSurplus,
    passed: w.passed,
    streak_after: w.streakAfter,
  }
}

export function comebackFromRow(row: RpgComebackRow): ComebackContract {
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    cleanDaysLogged: row.clean_days_logged,
    cleanDates: Array.isArray(row.clean_dates) ? row.clean_dates : [],
    examId: row.exam_id,
    mistakes: Array.isArray(row.mistakes) ? row.mistakes : [],
    redoneExercise: row.redone_exercise,
    resolvedAt: row.resolved_at,
  }
}

export function comebackToRow(userId: string, c: ComebackContract): RpgComebackRow {
  return {
    id: c.id,
    user_id: userId,
    kind: c.kind,
    status: c.status,
    created_at: c.createdAt,
    expires_at: c.expiresAt,
    clean_days_logged: c.cleanDaysLogged,
    clean_dates: c.cleanDates,
    exam_id: c.examId,
    mistakes: c.mistakes,
    redone_exercise: c.redoneExercise,
    resolved_at: c.resolvedAt,
  }
}

export function subjectFromRow(row: RpgAcademicSubjectRow): AcademicSubject {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    eval1Grade: num(row.eval1_grade, 0),
    currentGrade: num(row.current_grade, 0),
    isBoss: row.is_boss,
    evalWeights: normalizeEvalWeights(row.eval_weights),
  }
}

export function subjectToRow(userId: string, s: AcademicSubject): RpgAcademicSubjectRow {
  return {
    id: s.id,
    user_id: userId,
    slug: s.slug,
    name: s.name,
    eval1_grade: s.eval1Grade,
    current_grade: s.currentGrade,
    is_boss: s.isBoss,
    eval_weights: s.evalWeights ?? createEmptyEvalWeights(),
  }
}

export function examFromRow(row: RpgExamRow): ExamRecord {
  const rawWeightOverride =
    row.weight_override_pct === null || row.weight_override_pct === undefined
      ? null
      : num(row.weight_override_pct, 0)
  const rawSettledDelta =
    row.settled_credit_delta === null || row.settled_credit_delta === undefined
      ? null
      : Math.round(num(row.settled_credit_delta, 0))

  return {
    id: row.id,
    subjectSlug: row.subject_slug,
    title: row.title,
    examDate: row.exam_date,
    frozenCredits: row.frozen_credits,
    usedAsQuotaCollateral: row.used_as_quota_collateral,
    grade: row.grade === null ? null : num(row.grade, 0),
    settledAt: row.settled_at,
    riskTag: row.risk_tag,
    evalTerm: normalizeEvalTerm(row.eval_term),
    categoryId: row.category_id ?? null,
    categoryName: row.category_name ?? null,
    weightOverridePct: rawWeightOverride && rawWeightOverride > 0 ? rawWeightOverride : null,
    settledCreditDelta: rawSettledDelta,
  }
}

export function examToRow(userId: string, e: ExamRecord): RpgExamRow {
  return {
    id: e.id,
    user_id: userId,
    subject_slug: e.subjectSlug,
    title: e.title,
    exam_date: e.examDate,
    frozen_credits: e.frozenCredits,
    used_as_quota_collateral: e.usedAsQuotaCollateral,
    grade: e.grade,
    settled_at: e.settledAt,
    risk_tag: e.riskTag,
    eval_term: normalizeEvalTerm(e.evalTerm),
    category_id: e.categoryId ?? null,
    category_name: e.categoryName ?? null,
    weight_override_pct: e.weightOverridePct ?? null,
    settled_credit_delta: e.settledCreditDelta ?? null,
  }
}

export function skillNodeFromRow(row: RpgSkillNodeRow): SkillNode {
  const clamped = Math.max(0, Math.min(3, Math.round(row.level))) as 0 | 1 | 2 | 3
  return {
    id: row.id,
    tree: row.tree,
    branch: row.branch,
    slug: row.slug,
    title: row.title,
    level: clamped,
    isWeakPoint: row.is_weak_point,
    isMonthlyBoss: row.is_monthly_boss,
    masteredRewardClaimed: Boolean(row.mastered_reward_claimed),
    metricNote: row.metric_note ?? '',
  }
}

export function skillNodeToRow(userId: string, n: SkillNode): RpgSkillNodeRow {
  return {
    id: n.id,
    user_id: userId,
    tree: n.tree,
    branch: n.branch,
    slug: n.slug,
    title: n.title,
    level: n.level,
    is_weak_point: n.isWeakPoint,
    is_monthly_boss: n.isMonthlyBoss,
    mastered_reward_claimed: Boolean(n.masteredRewardClaimed),
    metric_note: n.metricNote,
  }
}

export function gymExerciseFromRow(row: RpgGymExerciseRow): GymExercise {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    tier: row.tier,
    metricType: row.metric_type,
    affectedZones: Array.isArray(row.affected_zones) ? row.affected_zones : [],
    defaultRestSec: row.default_rest_sec,
    prWeightKg: row.pr_weight_kg === null ? null : num(row.pr_weight_kg, 0),
    prReps: row.pr_reps,
    prSeconds: row.pr_seconds === null ? null : num(row.pr_seconds, 0),
    prCm: row.pr_cm === null ? null : num(row.pr_cm, 0),
    prDisplay: row.pr_display ?? '—',
    isCustom: Boolean(row.is_custom),
    updatedAt: row.updated_at,
  }
}

export function gymExerciseToRow(userId: string, ex: GymExercise): RpgGymExerciseRow {
  return {
    id: ex.id,
    user_id: userId,
    slug: ex.slug,
    name: ex.name,
    tier: ex.tier,
    metric_type: ex.metricType,
    affected_zones: ex.affectedZones,
    default_rest_sec: ex.defaultRestSec,
    pr_weight_kg: ex.prWeightKg,
    pr_reps: ex.prReps,
    pr_seconds: ex.prSeconds,
    pr_cm: ex.prCm,
    pr_display: ex.prDisplay,
    is_custom: ex.isCustom,
    updated_at: ex.updatedAt,
  }
}

export function gymSessionFromRow(row: RpgGymSessionRow): GymSessionRecord {
  return {
    id: row.id,
    date: row.date,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    isFourthOptionalDay: Boolean(row.is_fourth_optional_day),
    entries: Array.isArray(row.entries) ? row.entries : [],
    baseCredits: row.base_credits,
    tierCredits: num(row.tier_credits, 0),
    prCredits: row.pr_credits,
    optionalDayBonus: row.optional_day_bonus,
    totalCredits: row.total_credits,
    notes: row.notes ?? '',
  }
}

export function gymSessionToRow(userId: string, s: GymSessionRecord): RpgGymSessionRow {
  return {
    id: s.id,
    user_id: userId,
    date: s.date,
    started_at: s.startedAt,
    finished_at: s.finishedAt,
    is_fourth_optional_day: s.isFourthOptionalDay,
    entries: s.entries,
    base_credits: s.baseCredits,
    tier_credits: s.tierCredits,
    pr_credits: s.prCredits,
    optional_day_bonus: s.optionalDayBonus,
    total_credits: s.totalCredits,
    notes: s.notes,
  }
}

export function clubSessionFromRow(row: RpgClubSessionRow): ClubSessionRecord {
  return {
    id: row.id,
    date: row.date,
    createdAt: row.created_at,
    nodeIds: Array.isArray(row.node_ids) ? row.node_ids : [],
    weakPointNodeIds: Array.isArray(row.weak_point_node_ids) ? row.weak_point_node_ids : [],
    baseCredits: row.base_credits,
    weakPointBonus: row.weak_point_bonus,
    totalCredits: row.total_credits,
    notes: row.notes ?? '',
  }
}

export function clubSessionToRow(userId: string, c: ClubSessionRecord): RpgClubSessionRow {
  return {
    id: c.id,
    user_id: userId,
    date: c.date,
    created_at: c.createdAt,
    node_ids: c.nodeIds,
    weak_point_node_ids: c.weakPointNodeIds,
    base_credits: c.baseCredits,
    weak_point_bonus: c.weakPointBonus,
    total_credits: c.totalCredits,
    notes: c.notes,
  }
}

export function ioaiDeliverableFromRow(row: RpgIoaiDeliverableRow): IoaiDeliverable {
  return {
    id: row.id,
    externalId: row.external_id,
    date: row.date,
    createdAt: row.created_at,
    title: row.title,
    nodeId: row.node_id,
    metricObtained: row.metric_obtained,
    linkUrl: row.link_url ?? '',
    durationMinutes: row.duration_minutes ?? 0,
    difficulty: row.difficulty,
    creditsAwarded: row.credits_awarded,
    notes: row.notes ?? '',
  }
}

export function ioaiDeliverableToRow(userId: string, d: IoaiDeliverable): RpgIoaiDeliverableRow {
  return {
    id: d.id,
    user_id: userId,
    external_id: d.externalId,
    date: d.date,
    created_at: d.createdAt,
    title: d.title,
    node_id: d.nodeId,
    metric_obtained: d.metricObtained,
    link_url: d.linkUrl,
    duration_minutes: d.durationMinutes,
    difficulty: d.difficulty,
    credits_awarded: d.creditsAwarded,
    notes: d.notes,
  }
}

export function ebookFromRow(row: RpgEbookRow): EbookRecord {
  return {
    id: row.id,
    title: row.title,
    author: row.author ?? '',
    category: row.category,
    progressPercent: row.progress_percent,
    status: row.status,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    updatedAt: row.updated_at,
  }
}

export function ebookToRow(userId: string, b: EbookRecord): RpgEbookRow {
  return {
    id: b.id,
    user_id: userId,
    title: b.title,
    author: b.author,
    category: b.category,
    progress_percent: b.progressPercent,
    status: b.status,
    started_at: b.startedAt,
    completed_at: b.completedAt,
    updated_at: b.updatedAt,
  }
}

export function readingNoteFromRow(row: RpgReadingNoteRow): ReadingNoteBlock {
  return {
    id: row.id,
    ebookId: row.ebook_id,
    date: row.date,
    createdAt: row.created_at,
    chapterLabel: row.chapter_label ?? '',
    authorIdea: row.author_idea,
    whyDefended: row.why_defended,
    exampleConnection: row.example_connection,
    creditsAwarded: row.credits_awarded,
  }
}

export function readingNoteToRow(userId: string, n: ReadingNoteBlock): RpgReadingNoteRow {
  return {
    id: n.id,
    user_id: userId,
    ebook_id: n.ebookId,
    date: n.date,
    created_at: n.createdAt,
    chapter_label: n.chapterLabel,
    author_idea: n.authorIdea,
    why_defended: n.whyDefended,
    example_connection: n.exampleConnection,
    credits_awarded: n.creditsAwarded,
  }
}

export function mentalMathFromRow(row: RpgMentalMathSessionRow): MentalMathSession {
  const rawConfig = row.config
  const config: ZetamacConfig = rawConfig
    ? {
        durationSec:
          typeof rawConfig.durationSec === 'number'
            ? rawConfig.durationSec
            : DEFAULT_ZETAMAC_CONFIG.durationSec,
        ops: rawConfig.ops
          ? { ...DEFAULT_ZETAMAC_CONFIG.ops, ...rawConfig.ops }
          : { ...DEFAULT_ZETAMAC_CONFIG.ops },
        addRange:
          Array.isArray(rawConfig.addRange) && rawConfig.addRange.length === 2
            ? rawConfig.addRange
            : DEFAULT_ZETAMAC_CONFIG.addRange,
        mulLeftRange:
          Array.isArray(rawConfig.mulLeftRange) && rawConfig.mulLeftRange.length === 2
            ? rawConfig.mulLeftRange
            : DEFAULT_ZETAMAC_CONFIG.mulLeftRange,
        mulRightRange:
          Array.isArray(rawConfig.mulRightRange) && rawConfig.mulRightRange.length === 2
            ? rawConfig.mulRightRange
            : DEFAULT_ZETAMAC_CONFIG.mulRightRange,
      }
    : DEFAULT_ZETAMAC_CONFIG

  return {
    id: row.id,
    date: row.date,
    createdAt: row.created_at,
    durationSec: row.duration_sec,
    score: row.score,
    mistakes: row.mistakes,
    accuracy: num(row.accuracy, 100),
    config,
    creditsAwarded: row.credits_awarded,
  }
}

export function mentalMathToRow(userId: string, s: MentalMathSession): RpgMentalMathSessionRow {
  return {
    id: s.id,
    user_id: userId,
    date: s.date,
    created_at: s.createdAt,
    duration_sec: s.durationSec,
    score: s.score,
    mistakes: s.mistakes,
    accuracy: s.accuracy,
    config: s.config,
    credits_awarded: s.creditsAwarded,
  }
}

const VALID_CHESS_TRAINING_KINDS: ReadonlySet<string> = new Set<ChessTrainingKind>([
  'puzzles',
  'analysis',
  'rapid_study',
  'coordinates',
  'endgames',
])

const VALID_CHESS_TRAINING_PLATFORMS: ReadonlySet<string> = new Set<ChessTrainingPlatform>([
  'chess_com',
  'lichess',
  'both',
  'dojo',
])

function normalizeChessTrainingKind(raw: unknown): ChessTrainingKind {
  return typeof raw === 'string' && VALID_CHESS_TRAINING_KINDS.has(raw)
    ? (raw as ChessTrainingKind)
    : 'puzzles'
}

function normalizeChessTrainingPlatform(raw: unknown): ChessTrainingPlatform {
  return typeof raw === 'string' && VALID_CHESS_TRAINING_PLATFORMS.has(raw)
    ? (raw as ChessTrainingPlatform)
    : 'dojo'
}

export function chessSessionFromRow(row: RpgChessSessionRow): ChessTrainingSession {
  return {
    id: row.id,
    date: row.date,
    createdAt: row.created_at,
    kind: normalizeChessTrainingKind(row.kind),
    platform: normalizeChessTrainingPlatform(row.platform),
    puzzlesSolved: row.puzzles_solved ?? 0,
    notes: row.notes ?? '',
    creditsAwarded: row.credits_awarded ?? 0,
  }
}

export function chessSessionToRow(userId: string, s: ChessTrainingSession): RpgChessSessionRow {
  return {
    id: s.id,
    user_id: userId,
    date: s.date,
    created_at: s.createdAt,
    kind: normalizeChessTrainingKind(s.kind),
    platform: normalizeChessTrainingPlatform(s.platform),
    puzzles_solved: s.puzzlesSolved,
    notes: s.notes,
    credits_awarded: s.creditsAwarded,
  }
}

export function shopRewardFromRow(row: RpgShopRewardRow): ShopReward {
  return {
    id: row.id,
    title: row.title,
    costCredits: Math.max(1, Math.round(num(row.cost_credits, 1))),
    createdAt: row.created_at,
  }
}

export function shopRewardToRow(userId: string, reward: ShopReward): RpgShopRewardRow {
  return {
    id: reward.id,
    user_id: userId,
    title: reward.title,
    cost_credits: Math.max(1, Math.round(reward.costCredits)),
    created_at: reward.createdAt,
  }
}
