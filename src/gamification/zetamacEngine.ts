// Pure Zetamac mental arithmetic trainer and rolling 30-day statistics helpers.

import { addLocalDays, toLocalIsoDate } from './engine'
import type { MentalMathSession } from './types'

export type ZetamacOp = 'add' | 'sub' | 'mul' | 'div'

export interface ZetamacConfig {
  durationSec: number
  ops: Record<ZetamacOp, boolean>
  addRange: [number, number]
  mulLeftRange: [number, number]
  mulRightRange: [number, number]
}

export const DEFAULT_ZETAMAC_CONFIG: ZetamacConfig = {
  durationSec: 120,
  ops: { add: true, sub: true, mul: true, div: true },
  addRange: [2, 100],
  mulLeftRange: [2, 12],
  mulRightRange: [2, 100],
}

export interface ZetamacQuestion {
  prompt: string
  answer: number
  op: ZetamacOp
}

export interface ZetamacStatsSummary {
  prScore: number
  avg30d: number
  avgAccuracy30d: number
  totalSessions: number
  sessionsToday: number
  dailyCreditsClaimedToday: boolean
}

const OP_ORDER: readonly ZetamacOp[] = ['add', 'sub', 'mul', 'div']

function sanitizeRange(range: [number, number], minFloor = 0): [number, number] {
  const rawA = Number.isFinite(range[0]) ? Math.trunc(range[0]) : minFloor
  const rawB = Number.isFinite(range[1]) ? Math.trunc(range[1]) : minFloor
  const lo = Math.max(minFloor, Math.min(rawA, rawB))
  const hi = Math.max(lo, Math.max(rawA, rawB))
  return [lo, hi]
}

function randomIntInclusive(min: number, max: number, rng: () => number): number {
  const u = rng()
  const clamped = Number.isFinite(u) ? Math.max(0, Math.min(0.999999999999, u)) : 0
  return min + Math.floor(clamped * (max - min + 1))
}

/**
 * Generates a single Zetamac arithmetic question with exact integer answers.
 * Subtraction uses sum − a = b (non-negative), and division uses (a * b) ÷ a = b (zero remainder).
 */
export function generateZetamacQuestion(
  config: ZetamacConfig,
  rng: () => number = Math.random,
): ZetamacQuestion {
  const enabledOps = OP_ORDER.filter((op) => Boolean(config.ops?.[op]))
  const pool: readonly ZetamacOp[] = enabledOps.length > 0 ? enabledOps : ['add']
  const op = pool[randomIntInclusive(0, pool.length - 1, rng)] ?? 'add'

  const [addMin, addMax] = sanitizeRange(config.addRange, 0)
  const [mulLMin, mulLMax] = sanitizeRange(config.mulLeftRange, 0)
  const [mulRMin, mulRMax] = sanitizeRange(config.mulRightRange, 0)

  switch (op) {
    case 'add': {
      const a = randomIntInclusive(addMin, addMax, rng)
      const b = randomIntInclusive(addMin, addMax, rng)
      return {
        prompt: `${a} + ${b} =`,
        answer: a + b,
        op,
      }
    }
    case 'sub': {
      const a = randomIntInclusive(addMin, addMax, rng)
      const b = randomIntInclusive(addMin, addMax, rng)
      const sum = a + b
      return {
        prompt: `${sum} − ${a} =`,
        answer: b,
        op,
      }
    }
    case 'mul': {
      const a = randomIntInclusive(mulLMin, mulLMax, rng)
      const b = randomIntInclusive(mulRMin, mulRMax, rng)
      return {
        prompt: `${a} × ${b} =`,
        answer: a * b,
        op,
      }
    }
    case 'div': {
      const rawA = randomIntInclusive(mulLMin, mulLMax, rng)
      const a = Math.max(1, rawA)
      const b = randomIntInclusive(mulRMin, mulRMax, rng)
      const prod = a * b
      return {
        prompt: `${prod} ÷ ${a} =`,
        answer: b,
        op,
      }
    }
  }
}

/**
 * Summarizes lifetime PR, 30-day rolling averages, and today's sprint/credit status.
 */
export function computeZetamacStats(
  sessions: MentalMathSession[],
  now: Date = new Date(),
): ZetamacStatsSummary {
  const todayIso = toLocalIsoDate(now)
  const windowStartIso = toLocalIsoDate(addLocalDays(now, -29))

  let prScore = 0
  let sum30dScore = 0
  let sum30dAcc = 0
  let count30d = 0
  let sessionsToday = 0
  let dailyCreditsClaimedToday = false

  for (const session of sessions) {
    if (session.score > prScore) {
      prScore = session.score
    }
    if (session.date >= windowStartIso && session.date <= todayIso) {
      sum30dScore += session.score
      sum30dAcc += session.accuracy
      count30d += 1
    }
    if (session.date === todayIso) {
      sessionsToday += 1
      if (session.creditsAwarded > 0) {
        dailyCreditsClaimedToday = true
      }
    }
  }

  return {
    prScore,
    avg30d: count30d > 0 ? Math.round(sum30dScore / count30d) : 0,
    avgAccuracy30d: count30d > 0 ? Math.round(sum30dAcc / count30d) : 0,
    totalSessions: sessions.length,
    sessionsToday,
    dailyCreditsClaimedToday,
  }
}
