// Shared Chess.com & Lichess public API sync client used by Vercel serverless and local Vite middleware.

import { classifyChessTimeClass } from './mentalAgilityEngine.ts'
import type {
  ChessGameSummary,
  ChessPlatformSnapshot,
  ChessSyncSnapshot,
} from './types.ts'

const USER_AGENT = 'DailyOS-PersonalStats/1.0 (https://vlocsmentalhealth.vercel.app)'
const FETCH_TIMEOUT_MS = 8000
const MAX_GAMES_PER_PLATFORM = 12
const MAX_COMBINED_GAMES = 15

export interface SyncChessProfilesInput {
  chessComUsername?: string
  lichessUsername?: string
  todayIso?: string
  timeZone?: string
  previousLichessPuzzleGames?: number | null
  previousSyncedDate?: string | null
}

function formatDateInTimeZone(date: Date, timeZone?: string): string {
  if (timeZone) {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date)
  }
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function finiteNumberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function estimateChessComDurationMinutes(
  startTime: unknown,
  endTime: unknown,
  timeControl: unknown,
): number | null {
  if (
    typeof startTime === 'number' &&
    typeof endTime === 'number' &&
    Number.isFinite(startTime) &&
    Number.isFinite(endTime) &&
    endTime >= startTime
  ) {
    return Math.max(1, Math.round((endTime - startTime) / 60))
  }
  if (typeof timeControl === 'string' && !timeControl.includes('/')) {
    const [baseRaw, incRaw] = timeControl.split('+')
    const baseSec = Number(baseRaw)
    const incSec = incRaw !== undefined ? Number(incRaw) : 0
    if (Number.isFinite(baseSec) && baseSec > 0 && baseSec < 7200) {
      const safeInc = Number.isFinite(incSec) && incSec >= 0 ? incSec : 0
      return Math.max(1, Math.round((baseSec + safeInc * 30) / 60))
    }
  }
  return null
}

function mapChessComResult(resultRaw: unknown): ChessGameSummary['result'] {
  if (typeof resultRaw !== 'string') return 'unknown'
  const r = resultRaw.trim().toLowerCase()
  if (r === 'win') return 'win'
  if (
    r === 'checkmated' ||
    r === 'timeout' ||
    r === 'resigned' ||
    r === 'abandoned' ||
    r === 'lose' ||
    r === 'bughousepartnerlose'
  ) {
    return 'loss'
  }
  if (
    r === 'agreed' ||
    r === 'repetition' ||
    r === 'stalemate' ||
    r === 'insufficient' ||
    r === '50move' ||
    r === 'timevsinsufficient'
  ) {
    return 'draw'
  }
  return 'unknown'
}

interface ChessComStatsPayload {
  chess_rapid?: { last?: { rating?: unknown } }
  chess_blitz?: { last?: { rating?: unknown } }
  chess_bullet?: { last?: { rating?: unknown } }
  tactics?: { highest?: { rating?: unknown } }
  puzzle_rush?: { best?: { score?: unknown } }
}

interface ChessComGamePayload {
  uuid?: unknown
  url?: unknown
  time_class?: unknown
  time_control?: unknown
  start_time?: unknown
  end_time?: unknown
  white?: { username?: unknown; result?: unknown }
  black?: { username?: unknown; result?: unknown }
}

async function fetchJsonWithTimeout<T>(url: string, accept = 'application/json'): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: accept,
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  })
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}${res.status === 404 ? ' (user not found)' : ''}`)
  }
  return (await res.json()) as T
}

async function fetchChessCom(
  username: string,
): Promise<{ snapshot: ChessPlatformSnapshot; games: ChessGameSummary[] }> {
  const cleanUser = username.trim()
  const lowerUser = cleanUser.toLowerCase()
  const encoded = encodeURIComponent(lowerUser)

  try {
    const stats = await fetchJsonWithTimeout<ChessComStatsPayload>(
      `https://api.chess.com/pub/player/${encoded}/stats`,
    )

    const snapshot: ChessPlatformSnapshot = {
      username: cleanUser,
      rapid: finiteNumberOrNull(stats.chess_rapid?.last?.rating),
      blitz: finiteNumberOrNull(stats.chess_blitz?.last?.rating),
      bullet: finiteNumberOrNull(stats.chess_bullet?.last?.rating),
      puzzles:
        finiteNumberOrNull(stats.tactics?.highest?.rating) ??
        finiteNumberOrNull(stats.puzzle_rush?.best?.score),
    }

    let games: ChessGameSummary[] = []
    try {
      const archivesPayload = await fetchJsonWithTimeout<{ archives?: unknown }>(
        `https://api.chess.com/pub/player/${encoded}/games/archives`,
      )
      const archives = Array.isArray(archivesPayload.archives)
        ? archivesPayload.archives.filter((u): u is string => typeof u === 'string' && u.length > 0)
        : []
      const latestArchiveUrl = archives.length > 0 ? archives[archives.length - 1] : undefined
      if (latestArchiveUrl) {
        const archiveData = await fetchJsonWithTimeout<{ games?: unknown }>(latestArchiveUrl)
        const rawGames = Array.isArray(archiveData.games)
          ? (archiveData.games as ChessComGamePayload[]).slice(-MAX_GAMES_PER_PLATFORM)
          : []
        games = rawGames.map((g, idx) => {
          const timeClass =
            typeof g.time_class === 'string' && g.time_class.trim()
              ? g.time_class.trim().toLowerCase()
              : 'blitz'
          const whiteUser =
            typeof g.white?.username === 'string' ? g.white.username.trim().toLowerCase() : ''
          const blackUser =
            typeof g.black?.username === 'string' ? g.black.username.trim().toLowerCase() : ''
          const playerResult =
            whiteUser === lowerUser
              ? g.white?.result
              : blackUser === lowerUser
                ? g.black?.result
                : undefined
          const playedAt =
            typeof g.end_time === 'number' && Number.isFinite(g.end_time)
              ? new Date(g.end_time * 1000).toISOString()
              : new Date().toISOString()
          const id =
            typeof g.uuid === 'string' && g.uuid
              ? `cc-${g.uuid}`
              : typeof g.url === 'string' && g.url
                ? `cc-${g.url.split('/').pop() ?? idx}`
                : `cc-${idx}-${playedAt}`

          return {
            id,
            platform: 'chess_com',
            timeClass,
            classification: classifyChessTimeClass(timeClass),
            result: mapChessComResult(playerResult),
            playedAt,
            durationMinutes: estimateChessComDurationMinutes(
              g.start_time,
              g.end_time,
              g.time_control,
            ),
            url: typeof g.url === 'string' ? g.url : `https://www.chess.com/member/${encoded}`,
          }
        })
      }
    } catch (err) {
      snapshot.error = `Ratings synced; games unavailable (${
        err instanceof Error ? err.message : String(err)
      })`
    }

    return { snapshot, games }
  } catch (err) {
    return {
      snapshot: {
        username: cleanUser,
        rapid: null,
        blitz: null,
        bullet: null,
        puzzles: null,
        error: err instanceof Error ? err.message : String(err),
      },
      games: [],
    }
  }
}

interface LichessUserPayload {
  perfs?: {
    rapid?: { rating?: unknown }
    blitz?: { rating?: unknown }
    bullet?: { rating?: unknown }
    puzzle?: { rating?: unknown; games?: unknown }
  }
}

interface LichessActivityEntry {
  interval?: { start?: unknown; end?: unknown }
  puzzles?: { score?: { win?: unknown; loss?: unknown } }
}

interface LichessGamePayload {
  id?: unknown
  speed?: unknown
  status?: unknown
  winner?: unknown
  createdAt?: unknown
  lastMoveAt?: unknown
  clock?: { initial?: unknown; increment?: unknown }
  players?: {
    white?: { user?: { id?: unknown; name?: unknown } }
    black?: { user?: { id?: unknown; name?: unknown } }
  }
}

function mapLichessResult(g: LichessGamePayload, lowerUser: string): ChessGameSummary['result'] {
  const status = typeof g.status === 'string' ? g.status.trim().toLowerCase() : ''
  if (
    status === 'draw' ||
    status === 'stalemate' ||
    status === 'insufficientmaterial' ||
    status === 'repetition'
  ) {
    return 'draw'
  }
  const whiteId = String(
    g.players?.white?.user?.id ?? g.players?.white?.user?.name ?? '',
  ).toLowerCase()
  const blackId = String(
    g.players?.black?.user?.id ?? g.players?.black?.user?.name ?? '',
  ).toLowerCase()
  const playerColor = whiteId === lowerUser ? 'white' : blackId === lowerUser ? 'black' : null
  if ((g.winner === 'white' || g.winner === 'black') && playerColor) {
    return g.winner === playerColor ? 'win' : 'loss'
  }
  return 'unknown'
}

async function fetchLichess(
  username: string,
  opts: {
    todayIso: string
    timeZone?: string
    previousLichessPuzzleGames?: number | null
    previousSyncedDate?: string | null
  },
): Promise<{ snapshot: ChessPlatformSnapshot; games: ChessGameSummary[] }> {
  const cleanUser = username.trim()
  const lowerUser = cleanUser.toLowerCase()
  const encoded = encodeURIComponent(cleanUser)

  try {
    const userPayload = await fetchJsonWithTimeout<LichessUserPayload>(
      `https://lichess.org/api/user/${encoded}`,
    )

    const puzzleGamesTotal = finiteNumberOrNull(userPayload.perfs?.puzzle?.games)
    let puzzlesToday = 0
    let activityFailed = false

    try {
      const activity = await fetchJsonWithTimeout<LichessActivityEntry[]>(
        `https://lichess.org/api/user/${encoded}/activity`,
      )
      if (Array.isArray(activity)) {
        for (const entry of activity) {
          const startMs =
            typeof entry.interval?.start === 'number' && Number.isFinite(entry.interval.start)
              ? entry.interval.start
              : null
          const endMs =
            typeof entry.interval?.end === 'number' && Number.isFinite(entry.interval.end)
              ? entry.interval.end
              : null
          const startDate =
            startMs !== null ? formatDateInTimeZone(new Date(startMs), opts.timeZone) : null
          const endDate =
            endMs !== null ? formatDateInTimeZone(new Date(endMs - 1), opts.timeZone) : null

          if (startDate === opts.todayIso || endDate === opts.todayIso) {
            const win = finiteNumberOrNull(entry.puzzles?.score?.win) ?? 0
            const loss = finiteNumberOrNull(entry.puzzles?.score?.loss) ?? 0
            puzzlesToday += Math.max(0, Math.round(win)) + Math.max(0, Math.round(loss))
          }
        }
      }
    } catch {
      activityFailed = true
    }

    if (
      puzzlesToday === 0 &&
      typeof opts.previousLichessPuzzleGames === 'number' &&
      Number.isFinite(opts.previousLichessPuzzleGames) &&
      puzzleGamesTotal !== null &&
      puzzleGamesTotal > opts.previousLichessPuzzleGames &&
      (opts.previousSyncedDate === opts.todayIso || activityFailed)
    ) {
      const delta = Math.round(puzzleGamesTotal - opts.previousLichessPuzzleGames)
      if (delta > 0 && delta <= 200) {
        puzzlesToday = delta
      }
    }

    const snapshot: ChessPlatformSnapshot = {
      username: cleanUser,
      rapid: finiteNumberOrNull(userPayload.perfs?.rapid?.rating),
      blitz: finiteNumberOrNull(userPayload.perfs?.blitz?.rating),
      bullet: finiteNumberOrNull(userPayload.perfs?.bullet?.rating),
      puzzles: finiteNumberOrNull(userPayload.perfs?.puzzle?.rating),
      puzzlesToday,
      puzzleGamesTotal,
    }

    let games: ChessGameSummary[] = []
    try {
      const gamesRes = await fetch(
        `https://lichess.org/api/games/user/${encoded}?max=${MAX_GAMES_PER_PLATFORM}&pgnInJson=false`,
        {
          headers: {
            'User-Agent': USER_AGENT,
            Accept: 'application/x-ndjson',
          },
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        },
      )
      if (!gamesRes.ok) {
        throw new Error(`HTTP ${gamesRes.status}`)
      }
      const ndjson = await gamesRes.text()
      const lines = ndjson
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)

      for (const [idx, line] of lines.entries()) {
        try {
          const g = JSON.parse(line) as LichessGamePayload
          const timeClass =
            typeof g.speed === 'string' && g.speed.trim()
              ? g.speed.trim().toLowerCase()
              : 'blitz'
          const tsMs =
            typeof g.lastMoveAt === 'number' && Number.isFinite(g.lastMoveAt)
              ? g.lastMoveAt
              : typeof g.createdAt === 'number' && Number.isFinite(g.createdAt)
                ? g.createdAt
                : Date.now()
          const playedAt = new Date(tsMs).toISOString()

          let durationMinutes: number | null = null
          if (
            typeof g.lastMoveAt === 'number' &&
            typeof g.createdAt === 'number' &&
            Number.isFinite(g.lastMoveAt) &&
            Number.isFinite(g.createdAt) &&
            g.lastMoveAt >= g.createdAt
          ) {
            durationMinutes = Math.max(1, Math.round((g.lastMoveAt - g.createdAt) / 60000))
          } else if (typeof g.clock?.initial === 'number' && Number.isFinite(g.clock.initial)) {
            const inc =
              typeof g.clock.increment === 'number' && Number.isFinite(g.clock.increment)
                ? g.clock.increment
                : 0
            durationMinutes = Math.max(1, Math.round((g.clock.initial + inc * 30) / 60))
          }

          const gameId = typeof g.id === 'string' && g.id ? g.id : `li-${idx}-${tsMs}`
          games.push({
            id: `li-${gameId}`,
            platform: 'lichess',
            timeClass,
            classification: classifyChessTimeClass(timeClass),
            result: mapLichessResult(g, lowerUser),
            playedAt,
            durationMinutes,
            url: typeof g.id === 'string' && g.id ? `https://lichess.org/${g.id}` : 'https://lichess.org',
          })
        } catch {
          // Skip malformed NDJSON line without failing the rest of the stream.
        }
      }
    } catch (err) {
      snapshot.error = `Ratings synced; games unavailable (${
        err instanceof Error ? err.message : String(err)
      })`
    }

    return { snapshot, games }
  } catch (err) {
    return {
      snapshot: {
        username: cleanUser,
        rapid: null,
        blitz: null,
        bullet: null,
        puzzles: null,
        error: err instanceof Error ? err.message : String(err),
      },
      games: [],
    }
  }
}

/**
 * Fetches ratings and recent games from Chess.com and Lichess independently,
 * classifies blitz/bullet as leisure, and counts today's leisure volume.
 */
export async function syncChessProfiles(
  input: SyncChessProfilesInput,
): Promise<ChessSyncSnapshot> {
  const chessComUser = input.chessComUsername?.trim() ?? ''
  const lichessUser = input.lichessUsername?.trim() ?? ''

  const todayIso =
    input.todayIso && /^\d{4}-\d{2}-\d{2}$/.test(input.todayIso)
      ? input.todayIso
      : formatDateInTimeZone(new Date(), input.timeZone)

  const [chessComRes, lichessRes] = await Promise.all([
    chessComUser ? fetchChessCom(chessComUser) : Promise.resolve(null),
    lichessUser
      ? fetchLichess(lichessUser, {
          todayIso,
          timeZone: input.timeZone,
          previousLichessPuzzleGames: input.previousLichessPuzzleGames,
          previousSyncedDate: input.previousSyncedDate,
        })
      : Promise.resolve(null),
  ])

  const combinedGames = [
    ...(chessComRes?.games ?? []),
    ...(lichessRes?.games ?? []),
  ]
    .sort((a, b) => Date.parse(b.playedAt) - Date.parse(a.playedAt))
    .slice(0, MAX_COMBINED_GAMES)

  let blitzBulletTodayCount = 0
  let blitzBulletTodayMinutes = 0

  for (const game of combinedGames) {
    if (game.classification !== 'leisure') continue
    const parsed = new Date(game.playedAt)
    const gameDate = Number.isNaN(parsed.getTime())
      ? game.playedAt.slice(0, 10)
      : formatDateInTimeZone(parsed, input.timeZone)
    if (gameDate === todayIso) {
      blitzBulletTodayCount += 1
      blitzBulletTodayMinutes += game.durationMinutes ?? 0
    }
  }

  return {
    chessCom: chessComRes?.snapshot ?? null,
    lichess: lichessRes?.snapshot ?? null,
    recentGames: combinedGames,
    blitzBulletTodayCount,
    blitzBulletTodayMinutes,
    lichessPuzzlesToday: lichessRes?.snapshot.puzzlesToday ?? 0,
    syncedAt: new Date().toISOString(),
  }
}
