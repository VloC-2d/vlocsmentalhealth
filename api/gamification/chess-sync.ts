import { syncChessProfiles } from '../../src/gamification/chessSyncShared.ts'

export { syncChessProfiles }

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}

export async function POST(req: Request): Promise<Response> {
  let payload: {
    chessComUsername?: unknown
    lichessUsername?: unknown
    todayIso?: unknown
    previousLichessPuzzleGames?: unknown
    previousSyncedDate?: unknown
  }
  try {
    const raw = await req.text()
    payload = raw.trim() ? (JSON.parse(raw) as typeof payload) : {}
  } catch {
    return jsonResponse(400, { error: 'Invalid JSON request body' })
  }

  const chessComUsername =
    typeof payload.chessComUsername === 'string' ? payload.chessComUsername.trim() : undefined
  const lichessUsername =
    typeof payload.lichessUsername === 'string' ? payload.lichessUsername.trim() : undefined
  const todayIso =
    typeof payload.todayIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(payload.todayIso)
      ? payload.todayIso
      : undefined
  const previousLichessPuzzleGames =
    typeof payload.previousLichessPuzzleGames === 'number' &&
    Number.isFinite(payload.previousLichessPuzzleGames)
      ? payload.previousLichessPuzzleGames
      : undefined
  const previousSyncedDate =
    typeof payload.previousSyncedDate === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(payload.previousSyncedDate)
      ? payload.previousSyncedDate
      : undefined

  const snapshot = await syncChessProfiles({
    chessComUsername,
    lichessUsername,
    todayIso,
    timeZone: 'Europe/Madrid',
    previousLichessPuzzleGames,
    previousSyncedDate,
  })

  return jsonResponse(200, snapshot)
}
