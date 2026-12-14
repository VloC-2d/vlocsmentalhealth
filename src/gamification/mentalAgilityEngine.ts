// Pure deterministic engine for Mental Agility disciplines (Typing, Zetamac, Chess).

import { addLocalDays, parseLocalIsoDate, toLocalIsoDate } from './engine.ts'
import type { ChessTimeClassification, CreditLedgerEntry } from './types.ts'

export const MENTAL_AGILITY_DAILY_CAP = 15
export const MENTAL_DISCIPLINE_REWARD = 5
export const TYPING_MIN_ACCURACY = 0.96

const LEISURE_CHESS_TIME_CLASSES = new Set(['blitz', 'bullet', 'ultrabullet'])
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export interface MentalAgilityDailyCapSummary {
  typingCr: number
  zetamacCr: number
  chessCr: number
  totalCr: number
  remainingCr: number
  cap: number
  typingClaimed: boolean
  zetamacClaimed: boolean
  chessClaimed: boolean
}

export interface TypingSessionInput {
  date?: string
  createdAt?: string
  at?: string
  wpm: number
  accuracy: number
}

export interface TypingStats30dSummary {
  bestWpm: number
  bestWpm30d: number
  avgWpm30d: number
  validSessions30d: number
  totalSessions30d: number
  avgAccuracy30d: number
  dailyClaimed: boolean
}

/**
 * Normalizes accuracy stored either as a 0..1 fraction or a 0..100 percentage into 0..1.
 */
export function normalizeAccuracyFraction(accuracy: number): number {
  if (!Number.isFinite(accuracy)) return 0
  const fraction = accuracy > 1 ? accuracy / 100 : accuracy
  return Math.max(0, Math.min(1, fraction))
}

/**
 * Typing drills qualify for daily RPG credits only when accuracy is strictly >= 96%.
 */
export function isEligibleTypingReward(accuracy: number): boolean {
  return normalizeAccuracyFraction(accuracy) >= TYPING_MIN_ACCURACY
}

/**
 * Classifies Chess.com / Lichess speeds into leisure (blitz/bullet/ultrabullet) vs standard.
 * Leisure speeds never award RPG credits.
 */
export function classifyChessTimeClass(timeClass: string): ChessTimeClassification {
  const normalized = (timeClass ?? '').trim().toLowerCase()
  if (LEISURE_CHESS_TIME_CLASSES.has(normalized)) {
    return 'leisure'
  }
  return 'standard'
}

/**
 * Computes today's Mental Agility credit breakdown across Typing, Zetamac, and Chess Training
 * under the shared 15 cr/day cap.
 */
export function computeMentalAgilityDailyCap(
  ledger: CreditLedgerEntry[],
  today: string = toLocalIsoDate(),
): MentalAgilityDailyCapSummary {
  let typingCr = 0
  let zetamacCr = 0
  let chessCr = 0

  for (const entry of ledger) {
    if (entry.date !== today || entry.amount <= 0) continue
    switch (entry.kind) {
      case 'typing':
        typingCr += entry.amount
        break
      case 'mental_math':
        zetamacCr += entry.amount
        break
      case 'chess_training':
        chessCr += entry.amount
        break
    }
  }

  const totalCr = Math.min(MENTAL_AGILITY_DAILY_CAP, typingCr + zetamacCr + chessCr)
  const remainingCr = Math.max(0, MENTAL_AGILITY_DAILY_CAP - totalCr)

  return {
    typingCr,
    zetamacCr,
    chessCr,
    totalCr,
    remainingCr,
    cap: MENTAL_AGILITY_DAILY_CAP,
    typingClaimed: typingCr > 0,
    zetamacClaimed: zetamacCr > 0,
    chessClaimed: chessCr > 0,
  }
}

function resolveSessionLocalDate(session: TypingSessionInput): string | null {
  if (session.date && ISO_DATE_RE.test(session.date)) {
    return session.date
  }
  const timestamp = session.createdAt ?? session.at
  if (!timestamp) return null
  const parsed = new Date(timestamp)
  if (!Number.isNaN(parsed.getTime())) {
    return toLocalIsoDate(parsed)
  }
  const prefix = timestamp.slice(0, 10)
  return ISO_DATE_RE.test(prefix) ? prefix : null
}

/**
 * Computes 30-day rolling Typing telemetry relative to `today` plus today's ledger claim flag.
 */
export function computeTypingStats30d(
  sessions: TypingSessionInput[],
  ledger: CreditLedgerEntry[],
  today: string = toLocalIsoDate(),
): TypingStats30dSummary {
  const todayDate = parseLocalIsoDate(today)
  const windowStartIso = toLocalIsoDate(addLocalDays(todayDate, -29))

  let bestWpm = 0
  let bestWpm30d = 0
  let sumWpm30d = 0
  let sumAccFrac30d = 0
  let validSessions30d = 0
  let totalSessions30d = 0

  for (const session of sessions) {
    const cleanWpm = Number.isFinite(session.wpm) ? Math.max(0, session.wpm) : 0
    if (cleanWpm > bestWpm) {
      bestWpm = cleanWpm
    }

    const sessionDate = resolveSessionLocalDate(session)
    if (!sessionDate || sessionDate < windowStartIso || sessionDate > today) {
      continue
    }

    totalSessions30d += 1
    sumWpm30d += cleanWpm
    if (cleanWpm > bestWpm30d) {
      bestWpm30d = cleanWpm
    }

    const accFrac = normalizeAccuracyFraction(session.accuracy)
    sumAccFrac30d += accFrac
    if (isEligibleTypingReward(session.accuracy)) {
      validSessions30d += 1
    }
  }

  const dailyClaimed = ledger.some(
    (entry) => entry.kind === 'typing' && entry.date === today && entry.amount > 0,
  )

  return {
    bestWpm: Math.round(bestWpm),
    bestWpm30d: Math.round(bestWpm30d),
    avgWpm30d: totalSessions30d > 0 ? Math.round(sumWpm30d / totalSessions30d) : 0,
    validSessions30d,
    totalSessions30d,
    avgAccuracy30d:
      totalSessions30d > 0 ? Math.round((sumAccFrac30d / totalSessions30d) * 1000) / 10 : 0,
    dailyClaimed,
  }
}
