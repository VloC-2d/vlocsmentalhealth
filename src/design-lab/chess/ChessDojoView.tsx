import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Chess, type Square } from 'chess.js'
import { computeMentalAgilityDailyCap } from '../../gamification/mentalAgilityEngine'
import type { UseGamificationReturn } from '../../gamification/useGamification'
import { todayISO, uid } from '../../lib/dates'
import { getInitialDocument } from '../../lib/defaultSeed'
import { useDiskFile } from '../../lib/useDiskFile'
import type { ChessDojoCoordsRecord, ChessDojoFile } from '../../types'
import { ChessBoardSvg } from './ChessBoardSvg'
import curatedPuzzlesRaw from './curatedPuzzles.json'
import { ENDGAME_POSITIONS, type EndgameScenario } from './endgamePositions'
import type { ChessPuzzleTheme, CuratedChessPuzzle } from './puzzleTypes'
import { StockfishClient } from './stockfishClient'
import './chess-dojo.css'

export interface ChessDojoViewProps {
  gamification: UseGamificationReturn
  onSessionReward?: (message: string) => void
  dojoFile?: ReturnType<typeof useDiskFile<ChessDojoFile>>
}

type DojoSubMode = 'puzzles' | 'coordinates' | 'endgames'
type PuzzleSource = 'curated' | 'daily' | 'mistakes'
type ThemeFilter = 'all' | ChessPuzzleTheme
type CoordPhase = 'idle' | 'running' | 'finished'
type EndgameStatus = 'playing' | 'won' | 'draw' | 'lost'
type EngineBootState = 'idle' | 'booting' | 'ready' | 'error'

interface LoadedDailyPuzzle {
  puzzle: CuratedChessPuzzle
  initialLastMove: { from: string; to: string } | null
}

interface LichessDailyResponse {
  game?: {
    id?: string
    pgn?: string
  }
  puzzle?: {
    id?: string
    rating?: number
    initialPly?: number
    solution?: string[]
    themes?: string[]
  }
}

const EMPTY_CHESS_DOJO: ChessDojoFile = getInitialDocument<ChessDojoFile>('chess-dojo')
const CURATED_PUZZLES: readonly CuratedChessPuzzle[] = curatedPuzzlesRaw as CuratedChessPuzzle[]
const CURATED_BY_ID = new Map<string, CuratedChessPuzzle>(
  CURATED_PUZZLES.map((puzzle) => [puzzle.id, puzzle]),
)

const COORDS_STANDARD_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const COORDS_EMPTY_FEN = '8/8/8/8/8/8/8/8 w - - 0 1'

const ALL_SQUARES: readonly Square[] = (() => {
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
  const list: Square[] = []
  for (const f of files) {
    for (let r = 1; r <= 8; r += 1) {
      list.push(`${f}${r}` as Square)
    }
  }
  return list
})()

const THEME_FILTERS: ReadonlyArray<{ id: ThemeFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'pin', label: 'Pins' },
  { id: 'fork', label: 'Forks' },
  { id: 'double_attack', label: 'Double Attack' },
  { id: 'mate', label: 'Checkmates' },
  { id: 'endgame', label: 'Endgames' },
]

const THEME_LABEL: Record<ChessPuzzleTheme, string> = {
  pin: 'Pin',
  fork: 'Fork',
  double_attack: 'Double Attack',
  mate: 'Checkmate',
  endgame: 'Endgame',
}

const SKILL_LEVELS: ReadonlyArray<{ level: number; label: string }> = [
  { level: 5, label: '5 · Easy' },
  { level: 10, label: '10 · Club' },
  { level: 15, label: '15 · Strong' },
  { level: 20, label: '20 · Max' },
]

function pickRandomSquare(exclude?: Square | null): Square {
  if (ALL_SQUARES.length <= 1) return 'e4'
  let next: Square = ALL_SQUARES[Math.floor(Math.random() * ALL_SQUARES.length)] ?? 'e4'
  let guard = 0
  while (next === exclude && guard < 12) {
    next = ALL_SQUARES[Math.floor(Math.random() * ALL_SQUARES.length)] ?? 'e4'
    guard += 1
  }
  return next
}

function getTurnFromFen(fen: string): 'w' | 'b' {
  try {
    return new Chess(fen).turn()
  } catch {
    return 'w'
  }
}

function parseLichessDailyPayload(payload: LichessDailyResponse): LoadedDailyPuzzle | null {
  const pgn = payload.game?.pgn
  const solution = payload.puzzle?.solution
  const puzzleId = payload.puzzle?.id
  if (!pgn || !Array.isArray(solution) || solution.length === 0 || !puzzleId) {
    return null
  }

  const firstExpected = solution[0]
  if (!firstExpected) return null

  const fullGame = new Chess()
  fullGame.loadPgn(pgn)
  const history = fullGame.history({ verbose: true })
  const rawInitialPly =
    typeof payload.puzzle?.initialPly === 'number' && Number.isFinite(payload.puzzle.initialPly)
      ? Math.max(0, Math.round(payload.puzzle.initialPly))
      : 0

  const candidatePlies = [
    Math.min(history.length, rawInitialPly),
    Math.min(history.length, rawInitialPly + 1),
    Math.max(0, Math.min(history.length, rawInitialPly - 1)),
  ]

  for (const plyCount of candidatePlies) {
    const replay = new Chess()
    for (let i = 0; i < plyCount; i += 1) {
      const m = history[i]
      if (!m) break
      replay.move({ from: m.from, to: m.to, promotion: m.promotion })
    }
    const isLegalFirst = replay
      .moves({ verbose: true })
      .some((m) => `${m.from}${m.to}${m.promotion ?? ''}` === firstExpected)
    if (isLegalFirst) {
      const lastReplayed = plyCount > 0 ? history[plyCount - 1] : undefined
      return {
        puzzle: {
          id: `lichess-daily-${puzzleId}`,
          fen: replay.fen(),
          moves: solution,
          rating:
            typeof payload.puzzle?.rating === 'number' && Number.isFinite(payload.puzzle.rating)
              ? Math.round(payload.puzzle.rating)
              : 1500,
          theme: 'endgame',
          title: 'Daily Tactical Puzzle',
        },
        initialLastMove: lastReplayed ? { from: lastReplayed.from, to: lastReplayed.to } : null,
      }
    }
  }

  return null
}

function hasPromotedPiece(chess: Chess, color: 'w' | 'b'): boolean {
  const board = chess.board()
  for (const row of board) {
    for (const cell of row) {
      if (cell && cell.color === color && cell.type === 'q') {
        return true
      }
    }
  }
  return false
}

function computeMaterialAdvantage(chess: Chess, playerColor: 'w' | 'b'): number {
  const values: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
  let score = 0
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell) continue
      const val = values[cell.type] ?? 0
      score += cell.color === playerColor ? val : -val
    }
  }
  return score
}

export function ChessDojoView({
  gamification,
  onSessionReward,
  dojoFile: externalDojoFile,
}: ChessDojoViewProps) {
  const internalDojoFile = useDiskFile<ChessDojoFile>('chess-dojo', 'json', EMPTY_CHESS_DOJO)
  const dojoFile = externalDojoFile ?? internalDojoFile
  const dojoData = dojoFile.data

  const dailyCap = useMemo(
    () => computeMentalAgilityDailyCap(gamification.state.ledger),
    [gamification.state.ledger],
  )

  const [subMode, setSubMode] = useState<DojoSubMode>('puzzles')

  // ── Sub-mode 1: Puzzles State ──────────────────────────────────────────────────────────────
  const [puzzleSource, setPuzzleSource] = useState<PuzzleSource>('curated')
  const [themeFilter, setThemeFilter] = useState<ThemeFilter>('all')
  const [curatedPuzzleId, setCuratedPuzzleId] = useState<string>(
    () => CURATED_PUZZLES[0]?.id ?? '',
  )
  const [mistakeIndex, setMistakeIndex] = useState<number>(0)

  const [dailyPuzzle, setDailyPuzzle] = useState<LoadedDailyPuzzle | null>(null)
  const [dailyLoading, setDailyLoading] = useState<boolean>(false)
  const [dailyError, setDailyError] = useState<string | null>(null)
  const dailyFetchAttemptedRef = useRef<boolean>(false)
  const dailyReqSeqRef = useRef<number>(0)
  const isMountedRef = useRef<boolean>(true)

  const [puzzleFen, setPuzzleFen] = useState<string>(() => CURATED_PUZZLES[0]?.fen ?? '')
  const [puzzleMoveIndex, setPuzzleMoveIndex] = useState<number>(0)
  const [puzzleStatus, setPuzzleStatus] = useState<'playing' | 'solved'>('playing')
  const [puzzleFeedback, setPuzzleFeedback] = useState<{
    text: string
    tone: 'neutral' | 'good' | 'bad'
  } | null>(null)
  const [puzzleLastMove, setPuzzleLastMove] = useState<{ from: string; to: string } | null>(null)
  const [puzzleHintMove, setPuzzleHintMove] = useState<{ from: string; to: string } | null>(null)
  const [puzzleFlash, setPuzzleFlash] = useState<{
    square: string
    tone: 'good' | 'bad'
  } | null>(null)
  const [isOpponentReplying, setIsOpponentReplying] = useState<boolean>(false)

  const [sessionSolved, setSessionSolved] = useState<number>(0)
  const [sessionAttempted, setSessionAttempted] = useState<number>(0)
  const [mistakesInSession, setMistakesInSession] = useState<number>(0)
  const [sessionCreditAwarded, setSessionCreditAwarded] = useState<boolean>(false)

  const sessionSolvedRef = useRef<number>(0)
  const sessionAttemptedRef = useRef<number>(0)
  const sessionCreditAwardedRef = useRef<boolean>(false)
  const puzzleGenRef = useRef<number>(0)
  const puzzleReplyTimerRef = useRef<number | null>(null)
  const puzzleFlashTimerRef = useRef<number | null>(null)

  const solvedSet = useMemo(
    () => new Set<string>(dojoData.solvedPuzzleIds),
    [dojoData.solvedPuzzleIds],
  )

  const filteredCurated = useMemo(() => {
    const base =
      themeFilter === 'all'
        ? CURATED_PUZZLES
        : CURATED_PUZZLES.filter((p) => p.theme === themeFilter)
    return [...base].sort((a, b) => a.rating - b.rating)
  }, [themeFilter])

  const resolvedMistakePuzzles = useMemo(() => {
    const items: CuratedChessPuzzle[] = []
    for (const entry of dojoData.mistakeQueue) {
      const found = CURATED_BY_ID.get(entry.puzzleId)
      if (found) {
        items.push(found)
      } else if (dailyPuzzle && dailyPuzzle.puzzle.id === entry.puzzleId) {
        items.push(dailyPuzzle.puzzle)
      }
    }
    return items
  }, [dojoData.mistakeQueue, dailyPuzzle])

  const activePuzzle = useMemo<CuratedChessPuzzle | null>(() => {
    if (puzzleSource === 'daily') {
      return dailyPuzzle?.puzzle ?? null
    }
    if (puzzleSource === 'mistakes') {
      if (resolvedMistakePuzzles.length === 0) return null
      const safeIdx = Math.min(mistakeIndex, resolvedMistakePuzzles.length - 1)
      return resolvedMistakePuzzles[safeIdx] ?? null
    }
    const found = filteredCurated.find((p) => p.id === curatedPuzzleId)
    if (found) return found
    return filteredCurated.find((p) => !solvedSet.has(p.id)) ?? filteredCurated[0] ?? null
  }, [
    puzzleSource,
    dailyPuzzle,
    resolvedMistakePuzzles,
    mistakeIndex,
    filteredCurated,
    curatedPuzzleId,
    solvedSet,
  ])

  const clearPuzzleTimers = useCallback(() => {
    if (puzzleReplyTimerRef.current !== null) {
      window.clearTimeout(puzzleReplyTimerRef.current)
      puzzleReplyTimerRef.current = null
    }
    if (puzzleFlashTimerRef.current !== null) {
      window.clearTimeout(puzzleFlashTimerRef.current)
      puzzleFlashTimerRef.current = null
    }
  }, [])

  const syncBoardToPuzzle = useCallback(
    (puzzle: CuratedChessPuzzle | null, initialLastMove: { from: string; to: string } | null) => {
      puzzleGenRef.current += 1
      clearPuzzleTimers()
      setIsOpponentReplying(false)
      setPuzzleMoveIndex(0)
      setPuzzleStatus('playing')
      setPuzzleFeedback(null)
      setPuzzleHintMove(null)
      setPuzzleFlash(null)
      setPuzzleLastMove(initialLastMove)
      setPuzzleFen(puzzle?.fen ?? COORDS_EMPTY_FEN)
    },
    [clearPuzzleTimers],
  )

  useEffect(() => {
    const initialMove =
      puzzleSource === 'daily' && dailyPuzzle && activePuzzle?.id === dailyPuzzle.puzzle.id
        ? dailyPuzzle.initialLastMove
        : null
    syncBoardToPuzzle(activePuzzle, initialMove)
  }, [activePuzzle?.id, puzzleSource, dailyPuzzle, syncBoardToPuzzle, activePuzzle])

  // Ensure curatedPuzzleId points inside filteredCurated when themeFilter changes
  useEffect(() => {
    if (puzzleSource !== 'curated') return
    if (filteredCurated.some((p) => p.id === curatedPuzzleId)) return
    const nextCandidate =
      filteredCurated.find((p) => !solvedSet.has(p.id)) ?? filteredCurated[0] ?? null
    if (nextCandidate) {
      setCuratedPuzzleId(nextCandidate.id)
    }
  }, [puzzleSource, filteredCurated, curatedPuzzleId, solvedSet])

  const fetchDailyPuzzle = useCallback(async (signal?: AbortSignal) => {
    const seq = ++dailyReqSeqRef.current
    setDailyLoading(true)
    setDailyError(null)
    try {
      const response = await fetch('https://lichess.org/api/puzzle/daily', {
        headers: { Accept: 'application/json' },
        signal,
      })
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      const data = (await response.json()) as LichessDailyResponse
      const parsed = parseLichessDailyPayload(data)
      if (!parsed) {
        throw new Error('Invalid daily puzzle payload')
      }
      if (!isMountedRef.current || seq !== dailyReqSeqRef.current) return
      setDailyPuzzle(parsed)
      setDailyLoading(false)
    } catch (err) {
      if (!isMountedRef.current || seq !== dailyReqSeqRef.current) return
      const isAbortError =
        Boolean(signal?.aborted) || (err instanceof DOMException && err.name === 'AbortError')
      setDailyLoading(false)
      if (!isAbortError) {
        setDailyError('Daily puzzle unavailable offline — Curated Pack ready')
      }
    }
  }, [])

  useEffect(() => {
    if (subMode !== 'puzzles' || puzzleSource !== 'daily') return
    if (dailyPuzzle || dailyFetchAttemptedRef.current) return
    dailyFetchAttemptedRef.current = true
    const controller = new AbortController()
    let settled = false
    void fetchDailyPuzzle(controller.signal).finally(() => {
      settled = true
    })
    return () => {
      controller.abort()
      if (!settled) {
        dailyFetchAttemptedRef.current = false
      }
    }
  }, [subMode, puzzleSource, dailyPuzzle, fetchDailyPuzzle])

  const triggerPuzzleFlash = useCallback((square: string, tone: 'good' | 'bad', durationMs: number) => {
    if (puzzleFlashTimerRef.current !== null) {
      window.clearTimeout(puzzleFlashTimerRef.current)
    }
    setPuzzleFlash({ square, tone })
    puzzleFlashTimerRef.current = window.setTimeout(() => {
      setPuzzleFlash(null)
      puzzleFlashTimerRef.current = null
    }, durationMs)
  }, [])

  const completePuzzleSolve = useCallback(
    (solvedPuzzle: CuratedChessPuzzle) => {
      setPuzzleStatus('solved')
      setPuzzleFeedback({ text: 'Solved!', tone: 'good' })
      setPuzzleHintMove(null)

      const today = todayISO()
      dojoFile.update((prev) => {
        const alreadySolved = prev.solvedPuzzleIds.includes(solvedPuzzle.id)
        return {
          ...prev,
          solvedPuzzleIds: alreadySolved
            ? prev.solvedPuzzleIds
            : [...prev.solvedPuzzleIds, solvedPuzzle.id],
          dailyPuzzleSolvedDate:
            puzzleSource === 'daily' ? today : prev.dailyPuzzleSolvedDate,
          mistakeQueue: prev.mistakeQueue.filter((item) => item.puzzleId !== solvedPuzzle.id),
          totalPuzzlesSolved: prev.totalPuzzlesSolved + 1,
          totalPuzzlesAttempted: prev.totalPuzzlesAttempted + 1,
        }
      })

      const nextSolved = sessionSolvedRef.current + 1
      const nextAttempted = sessionAttemptedRef.current + 1
      sessionSolvedRef.current = nextSolved
      sessionAttemptedRef.current = nextAttempted
      setSessionSolved(nextSolved)
      setSessionAttempted(nextAttempted)

      const ratio = nextSolved / Math.max(1, nextAttempted)
      if (nextSolved >= 5 && ratio >= 0.8 && !sessionCreditAwardedRef.current) {
        sessionCreditAwardedRef.current = true
        setSessionCreditAwarded(true)
        void gamification
          .logChessTrainingSession({
            kind: 'puzzles',
            platform: 'dojo',
            puzzlesSolved: nextSolved,
            notes: 'Chess Dojo tactics session',
          })
          .then(({ creditsAwarded }) => {
            if (creditsAwarded > 0) {
              onSessionReward?.('+5 cr · Chess Dojo Puzzles')
            } else {
              onSessionReward?.('Tactics session logged (daily cap claimed)')
            }
          })
          .catch(() => undefined)
      }
    },
    [dojoFile, gamification, onSessionReward, puzzleSource],
  )

  const handlePuzzleMove = useCallback(
    (from: string, to: string, promotion?: string): boolean => {
      if (!activePuzzle || puzzleStatus !== 'playing' || isOpponentReplying) {
        return false
      }

      const expectedUci = activePuzzle.moves[puzzleMoveIndex]
      if (!expectedUci) return false

      let testChess: Chess
      try {
        testChess = new Chess(puzzleFen)
        testChess.move({
          from: from as Square,
          to: to as Square,
          promotion: promotion as 'q' | 'r' | 'b' | 'n' | undefined,
        })
      } catch {
        return false
      }

      const actualUci = `${from}${to}${promotion ?? ''}`
      const isFinalPlayerMove = puzzleMoveIndex >= activePuzzle.moves.length - 1
      const isExactMatch = actualUci === expectedUci
      const isAlternativeMate = isFinalPlayerMove && testChess.isCheckmate()

      if (!isExactMatch && !isAlternativeMate) {
        triggerPuzzleFlash(to, 'bad', 550)
        setMistakesInSession((m) => m + 1)
        const nextAttempted = sessionAttemptedRef.current + 1
        sessionAttemptedRef.current = nextAttempted
        setSessionAttempted(nextAttempted)
        setPuzzleFeedback({
          text: 'Incorrect move — Try again or use Hint',
          tone: 'bad',
        })

        const today = todayISO()
        dojoFile.update((prev) => {
          const existingIdx = prev.mistakeQueue.findIndex(
            (item) => item.puzzleId === activePuzzle.id,
          )
          const nextQueue = [...prev.mistakeQueue]
          if (existingIdx >= 0) {
            const existing = nextQueue[existingIdx]
            if (existing) {
              nextQueue[existingIdx] = {
                ...existing,
                failedAt: today,
                attempts: existing.attempts + 1,
              }
            }
          } else {
            nextQueue.unshift({
              puzzleId: activePuzzle.id,
              failedAt: today,
              attempts: 1,
            })
          }
          return {
            ...prev,
            mistakeQueue: nextQueue,
            totalPuzzlesAttempted: prev.totalPuzzlesAttempted + 1,
          }
        })
        return false
      }

      // Correct move
      const afterPlayerFen = testChess.fen()
      setPuzzleFen(afterPlayerFen)
      setPuzzleLastMove({ from, to })
      setPuzzleHintMove(null)
      setPuzzleFeedback(null)
      triggerPuzzleFlash(to, 'good', 280)

      const nextIndex = puzzleMoveIndex + 1
      if (nextIndex >= activePuzzle.moves.length || testChess.isCheckmate()) {
        completePuzzleSolve(activePuzzle)
        return true
      }

      const replyUci = activePuzzle.moves[nextIndex]
      if (!replyUci) {
        completePuzzleSolve(activePuzzle)
        return true
      }

      const genSnapshot = puzzleGenRef.current
      setIsOpponentReplying(true)
      setPuzzleMoveIndex(nextIndex)

      puzzleReplyTimerRef.current = window.setTimeout(() => {
        puzzleReplyTimerRef.current = null
        if (puzzleGenRef.current !== genSnapshot) return

        const replyChess = new Chess(afterPlayerFen)
        const replyFrom = replyUci.slice(0, 2) as Square
        const replyTo = replyUci.slice(2, 4) as Square
        const replyPromo = replyUci.length > 4 ? (replyUci[4] as 'q' | 'r' | 'b' | 'n') : undefined

        try {
          replyChess.move({ from: replyFrom, to: replyTo, promotion: replyPromo })
        } catch {
          setIsOpponentReplying(false)
          completePuzzleSolve(activePuzzle)
          return
        }

        const afterReplyIndex = nextIndex + 1
        setPuzzleFen(replyChess.fen())
        setPuzzleLastMove({ from: replyFrom, to: replyTo })
        setIsOpponentReplying(false)

        if (afterReplyIndex >= activePuzzle.moves.length) {
          completePuzzleSolve(activePuzzle)
        } else {
          setPuzzleMoveIndex(afterReplyIndex)
        }
      }, 220)

      return true
    },
    [
      activePuzzle,
      puzzleStatus,
      isOpponentReplying,
      puzzleMoveIndex,
      puzzleFen,
      triggerPuzzleFlash,
      dojoFile,
      completePuzzleSolve,
    ],
  )

  const handlePuzzleHint = useCallback(() => {
    if (!activePuzzle || puzzleStatus !== 'playing' || isOpponentReplying) return
    const expectedUci = activePuzzle.moves[puzzleMoveIndex]
    if (!expectedUci || expectedUci.length < 4) return
    setPuzzleHintMove({
      from: expectedUci.slice(0, 2),
      to: expectedUci.slice(2, 4),
    })
  }, [activePuzzle, puzzleStatus, isOpponentReplying, puzzleMoveIndex])

  const handleNextPuzzle = useCallback(() => {
    if (puzzleSource === 'daily') {
      setPuzzleSource('curated')
      return
    }
    if (puzzleSource === 'mistakes') {
      if (resolvedMistakePuzzles.length === 0) {
        setPuzzleSource('curated')
        return
      }
      setMistakeIndex((idx) => (idx + 1) % resolvedMistakePuzzles.length)
      return
    }
    if (filteredCurated.length === 0) return
    const currentIdx = filteredCurated.findIndex((p) => p.id === activePuzzle?.id)
    // Prefer next unsolved puzzle in list, otherwise wrap sequentially
    for (let offset = 1; offset <= filteredCurated.length; offset += 1) {
      const candidate = filteredCurated[(currentIdx + offset) % filteredCurated.length]
      if (candidate && candidate.id !== activePuzzle?.id && !solvedSet.has(candidate.id)) {
        setCuratedPuzzleId(candidate.id)
        return
      }
    }
    const fallback = filteredCurated[(currentIdx + 1) % filteredCurated.length]
    if (fallback) {
      setCuratedPuzzleId(fallback.id)
    }
  }, [puzzleSource, resolvedMistakePuzzles.length, filteredCurated, activePuzzle?.id, solvedSet])

  const puzzlePlayerColor = useMemo<'w' | 'b'>(
    () => (activePuzzle ? getTurnFromFen(activePuzzle.fen) : 'w'),
    [activePuzzle],
  )

  const sessionAccuracyPct = useMemo(() => {
    if (sessionAttempted === 0) return 100
    return Math.round((sessionSolved / sessionAttempted) * 100)
  }, [sessionSolved, sessionAttempted])

  // ── Sub-mode 2: Coordinates Sprint State ───────────────────────────────────────────────────
  const [coordDuration, setCoordDuration] = useState<30 | 60>(30)
  const [coordOrientation, setCoordOrientation] = useState<'white' | 'black'>('white')
  const [coordShowPieces, setCoordShowPieces] = useState<boolean>(true)
  const [coordPhase, setCoordPhase] = useState<CoordPhase>('idle')
  const [coordTarget, setCoordTarget] = useState<Square>(() => pickRandomSquare())
  const [coordRemainingMs, setCoordRemainingMs] = useState<number>(30_000)
  const [coordScore, setCoordScore] = useState<number>(0)
  const [coordMistakes, setCoordMistakes] = useState<number>(0)
  const [coordFlash, setCoordFlash] = useState<{
    square: string
    tone: 'good' | 'bad'
  } | null>(null)
  const [lastCoordSummary, setLastCoordSummary] = useState<{
    score: number
    mistakes: number
    accuracy: number
    durationSec: 30 | 60
    isNewPr: boolean
  } | null>(null)

  const coordEndTimeRef = useRef<number>(0)
  const coordScoreRef = useRef<number>(0)
  const coordMistakesRef = useRef<number>(0)
  const coordDurationRef = useRef<30 | 60>(30)
  const coordFinishedGuardRef = useRef<boolean>(false)
  const coordFlashTimerRef = useRef<number | null>(null)

  coordDurationRef.current = coordDuration

  const finishCoordSprint = useCallback(() => {
    if (coordFinishedGuardRef.current) return
    coordFinishedGuardRef.current = true
    setCoordPhase('finished')
    setCoordRemainingMs(0)

    const finalScore = coordScoreRef.current
    const finalMistakes = coordMistakesRef.current
    const durationSec = coordDurationRef.current
    const total = finalScore + finalMistakes
    const accuracy = total > 0 ? Math.round((finalScore / total) * 100) : 0
    const prevPr = durationSec === 30 ? dojoData.coordsBest30 : dojoData.coordsBest60
    const isNewPr = finalScore > prevPr

    setLastCoordSummary({
      score: finalScore,
      mistakes: finalMistakes,
      accuracy,
      durationSec,
      isNewPr,
    })

    if (finalScore <= 0) return

    void gamification
      .logChessTrainingSession({
        kind: 'coordinates',
        platform: 'dojo',
        puzzlesSolved: finalScore,
        notes: `Coordinates sprint (${durationSec}s · ${finalScore} hits)`,
      })
      .then(({ creditsAwarded }) => {
        const record: ChessDojoCoordsRecord = {
          id: uid(),
          date: todayISO(),
          createdAt: new Date().toISOString(),
          durationSec,
          score: finalScore,
          mistakes: finalMistakes,
          accuracy,
          creditsAwarded,
        }
        dojoFile.update((prev) => ({
          ...prev,
          coordsBest30:
            durationSec === 30 ? Math.max(prev.coordsBest30, finalScore) : prev.coordsBest30,
          coordsBest60:
            durationSec === 60 ? Math.max(prev.coordsBest60, finalScore) : prev.coordsBest60,
          coordsHistory: [record, ...prev.coordsHistory].slice(0, 60),
        }))
        if (creditsAwarded > 0) {
          onSessionReward?.(`+${creditsAwarded} cr · Chess Dojo Coordinates`)
        }
      })
      .catch(() => undefined)
  }, [dojoData.coordsBest30, dojoData.coordsBest60, dojoFile, gamification, onSessionReward])

  const startCoordSprint = useCallback(() => {
    coordFinishedGuardRef.current = false
    coordScoreRef.current = 0
    coordMistakesRef.current = 0
    const totalMs = coordDuration * 1000
    coordEndTimeRef.current = Date.now() + totalMs
    setCoordScore(0)
    setCoordMistakes(0)
    setCoordRemainingMs(totalMs)
    setCoordFlash(null)
    setLastCoordSummary(null)
    setCoordTarget(pickRandomSquare())
    setCoordPhase('running')
  }, [coordDuration])

  const stopCoordSprint = useCallback(() => {
    coordFinishedGuardRef.current = true
    setCoordPhase('idle')
    setCoordRemainingMs(coordDuration * 1000)
  }, [coordDuration])

  useEffect(() => {
    if (coordPhase !== 'running') return
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, coordEndTimeRef.current - Date.now())
      setCoordRemainingMs(remaining)
      if (remaining <= 0) {
        window.clearInterval(timer)
        finishCoordSprint()
      }
    }, 50)
    return () => window.clearInterval(timer)
  }, [coordPhase, finishCoordSprint])

  const handleCoordClick = useCallback(
    (square: string) => {
      if (coordPhase !== 'running') return
      if (coordFlashTimerRef.current !== null) {
        window.clearTimeout(coordFlashTimerRef.current)
      }

      if (square === coordTarget) {
        coordScoreRef.current += 1
        setCoordScore(coordScoreRef.current)
        setCoordFlash({ square, tone: 'good' })
      } else {
        coordMistakesRef.current += 1
        setCoordMistakes(coordMistakesRef.current)
        setCoordFlash({ square, tone: 'bad' })
      }

      coordFlashTimerRef.current = window.setTimeout(() => {
        setCoordFlash(null)
        coordFlashTimerRef.current = null
      }, 240)

      setCoordTarget(pickRandomSquare(coordTarget))
    },
    [coordPhase, coordTarget],
  )

  const coordAccuracyPct = useMemo(() => {
    const total = coordScore + coordMistakes
    if (total === 0) return 100
    return Math.round((coordScore / total) * 100)
  }, [coordScore, coordMistakes])

  const coordProgressPct = useMemo(() => {
    const totalMs = coordDuration * 1000
    if (coordPhase === 'idle') return 100
    if (coordPhase === 'finished') return 0
    return Math.max(0, Math.min(100, (coordRemainingMs / totalMs) * 100))
  }, [coordDuration, coordPhase, coordRemainingMs])

  // ── Sub-mode 3: Endgame Lab (Stockfish WASM) ───────────────────────────────────────────────
  const [selectedScenarioId, setSelectedScenarioId] = useState<EndgameScenario['id']>(
    ENDGAME_POSITIONS[0]?.id ?? 'kq_vs_k',
  )
  const [skillLevel, setSkillLevel] = useState<number>(10)
  const [engineBootState, setEngineBootState] = useState<EngineBootState>('idle')
  const [engineError, setEngineError] = useState<string | null>(null)
  const [engineThinking, setEngineThinking] = useState<boolean>(false)

  const selectedScenario = useMemo<EndgameScenario>(
    () =>
      ENDGAME_POSITIONS.find((s) => s.id === selectedScenarioId) ??
      (ENDGAME_POSITIONS[0] as EndgameScenario),
    [selectedScenarioId],
  )

  const [endgameFen, setEndgameFen] = useState<string>(selectedScenario.fen)
  const [endgameLastMove, setEndgameLastMove] = useState<{ from: string; to: string } | null>(null)
  const [endgameHintMove, setEndgameHintMove] = useState<{ from: string; to: string } | null>(null)
  const [endgameStatus, setEndgameStatus] = useState<EndgameStatus>('playing')
  const [endgameBanner, setEndgameBanner] = useState<string | null>(null)
  const [playerMovesMade, setPlayerMovesMade] = useState<number>(0)

  const stockfishRef = useRef<StockfishClient | null>(null)
  const engineBootStateRef = useRef<EngineBootState>('idle')
  const endgameGenRef = useRef<number>(0)
  const playerPromotedRef = useRef<boolean>(false)

  useEffect(() => {
    if (subMode !== 'endgames') return
    if (engineBootStateRef.current === 'ready' || engineBootStateRef.current === 'booting') return

    if (!stockfishRef.current) {
      stockfishRef.current = new StockfishClient()
    }

    const client = stockfishRef.current
    engineBootStateRef.current = 'booting'
    setEngineBootState('booting')
    setEngineError(null)

    client
      .init()
      .then(() => {
        if (!isMountedRef.current || stockfishRef.current !== client) return
        engineBootStateRef.current = 'ready'
        setEngineBootState('ready')
      })
      .catch((err: unknown) => {
        if (!isMountedRef.current || stockfishRef.current !== client) return
        engineBootStateRef.current = 'error'
        setEngineBootState('error')
        setEngineError(err instanceof Error ? err.message : 'Stockfish worker unavailable')
      })
  }, [subMode])

  // Terminate worker + clear timers on unmount
  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      clearPuzzleTimers()
      if (coordFlashTimerRef.current !== null) {
        window.clearTimeout(coordFlashTimerRef.current)
      }
      if (stockfishRef.current) {
        stockfishRef.current.terminate()
        stockfishRef.current = null
      }
      engineBootStateRef.current = 'idle'
    }
  }, [clearPuzzleTimers])

  const resetEndgameBoard = useCallback((scenario: EndgameScenario) => {
    endgameGenRef.current += 1
    playerPromotedRef.current = false
    setEngineThinking(false)
    setEndgameFen(scenario.fen)
    setEndgameLastMove(null)
    setEndgameHintMove(null)
    setEndgameStatus('playing')
    setEndgameBanner(null)
    setPlayerMovesMade(0)
  }, [])

  useEffect(() => {
    resetEndgameBoard(selectedScenario)
  }, [selectedScenario, resetEndgameBoard])

  const recordEndgameWin = useCallback(
    (scenario: EndgameScenario, message: string) => {
      setEndgameStatus('won')
      setEndgameBanner(message)
      setEngineThinking(false)

      dojoFile.update((prev) => ({
        ...prev,
        endgamesWon: {
          ...prev.endgamesWon,
          [scenario.id]: (prev.endgamesWon[scenario.id] ?? 0) + 1,
        },
      }))

      void gamification
        .logChessTrainingSession({
          kind: 'endgames',
          platform: 'dojo',
          puzzlesSolved: 1,
          notes: `Endgame Lab: ${scenario.title}`,
        })
        .then(({ creditsAwarded }) => {
          if (creditsAwarded > 0) {
            onSessionReward?.(`+${creditsAwarded} cr · Endgame Lab`)
          }
        })
        .catch(() => undefined)
    },
    [dojoFile, gamification, onSessionReward],
  )

  const handleEndgameMove = useCallback(
    (from: string, to: string, promotion?: string): boolean => {
      if (endgameStatus !== 'playing' || engineThinking) return false
      const client = stockfishRef.current
      if (!client || engineBootState !== 'ready') return false

      const chess = new Chess(endgameFen)
      if (chess.turn() !== selectedScenario.playerColor) return false

      let playedMove
      try {
        playedMove = chess.move({
          from: from as Square,
          to: to as Square,
          promotion: promotion as 'q' | 'r' | 'b' | 'n' | undefined,
        })
      } catch {
        return false
      }

      if (playedMove.promotion) {
        playerPromotedRef.current = true
      }

      const afterPlayerFen = chess.fen()
      const nextMovesCount = playerMovesMade + 1
      setEndgameFen(afterPlayerFen)
      setEndgameLastMove({ from, to })
      setEndgameHintMove(null)
      setPlayerMovesMade(nextMovesCount)

      // Check immediate terminal conditions after player's move
      if (chess.isCheckmate()) {
        recordEndgameWin(selectedScenario, `Checkmate! ${selectedScenario.title} mastered.`)
        return true
      }

      const oppColor: 'w' | 'b' = selectedScenario.playerColor === 'w' ? 'b' : 'w'

      if (selectedScenario.winCondition === 'hold_12_moves') {
        const oppPromoted = hasPromotedPiece(chess, oppColor)
        if (!oppPromoted && (nextMovesCount >= 12 || chess.isDraw())) {
          recordEndgameWin(
            selectedScenario,
            'Philidor Defense held for 12 moves — Draw secured!',
          )
          return true
        }
      } else if (chess.isDraw() || chess.isStalemate() || chess.isInsufficientMaterial()) {
        setEndgameStatus('draw')
        setEndgameBanner('Draw / Stalemate — Reset to convert the win.')
        return true
      }

      if (
        selectedScenario.winCondition === 'promote_or_mate' &&
        playedMove.promotion &&
        !chess.isDraw() &&
        !chess.isAttacked(to as Square, oppColor)
      ) {
        recordEndgameWin(selectedScenario, 'Pawn promoted cleanly — Goal complete!')
        return true
      }

      // Query Stockfish for engine reply
      const genSnapshot = endgameGenRef.current
      setEngineThinking(true)

      void client
        .getBestMove(afterPlayerFen, { skillLevel, movetimeMs: 450 })
        .then((bestUci) => {
          if (endgameGenRef.current !== genSnapshot) return
          setEngineThinking(false)
          if (!bestUci || bestUci.length < 4) return

          const replyChess = new Chess(afterPlayerFen)
          const sfFrom = bestUci.slice(0, 2) as Square
          const sfTo = bestUci.slice(2, 4) as Square
          const sfPromo =
            bestUci.length > 4 ? (bestUci[4] as 'q' | 'r' | 'b' | 'n') : undefined

          try {
            replyChess.move({ from: sfFrom, to: sfTo, promotion: sfPromo })
          } catch {
            return
          }

          setEndgameFen(replyChess.fen())
          setEndgameLastMove({ from: sfFrom, to: sfTo })

          if (replyChess.isCheckmate()) {
            setEndgameStatus('lost')
            setEndgameBanner('Checkmate — Stockfish prevailed. Reset to try again.')
            return
          }

          if (selectedScenario.winCondition === 'hold_12_moves') {
            if (hasPromotedPiece(replyChess, oppColor)) {
              setEndgameStatus('lost')
              setEndgameBanner('Opponent promoted a queen — Reset to defend again.')
              return
            }
            if (replyChess.isDraw() || nextMovesCount >= 12) {
              recordEndgameWin(
                selectedScenario,
                'Philidor Defense held — Draw secured!',
              )
              return
            }
          }

          if (replyChess.isDraw() || replyChess.isStalemate() || replyChess.isInsufficientMaterial()) {
            setEndgameStatus('draw')
            setEndgameBanner('Draw / Stalemate — Reset to convert the win.')
            return
          }

          if (
            selectedScenario.winCondition === 'promote_or_mate' &&
            playerPromotedRef.current &&
            (hasPromotedPiece(replyChess, selectedScenario.playerColor) ||
              computeMaterialAdvantage(replyChess, selectedScenario.playerColor) >= 7)
          ) {
            recordEndgameWin(selectedScenario, 'Pawn promoted cleanly — Goal complete!')
          }
        })
        .catch(() => {
          if (endgameGenRef.current !== genSnapshot) return
          setEngineThinking(false)
        })

      return true
    },
    [
      endgameStatus,
      engineThinking,
      engineBootState,
      endgameFen,
      selectedScenario,
      playerMovesMade,
      skillLevel,
      recordEndgameWin,
    ],
  )

  const handleEndgameHint = useCallback(() => {
    if (endgameStatus !== 'playing' || engineThinking || engineBootState !== 'ready') return
    const client = stockfishRef.current
    if (!client) return
    const genSnapshot = endgameGenRef.current
    setEngineThinking(true)
    void client
      .getBestMove(endgameFen, { skillLevel: 20, movetimeMs: 400 })
      .then((bestUci) => {
        if (endgameGenRef.current !== genSnapshot) return
        setEngineThinking(false)
        if (!bestUci || bestUci.length < 4) return
        setEndgameHintMove({
          from: bestUci.slice(0, 2),
          to: bestUci.slice(2, 4),
        })
      })
      .catch(() => {
        if (endgameGenRef.current !== genSnapshot) return
        setEngineThinking(false)
      })
  }, [endgameStatus, engineThinking, engineBootState, endgameFen])

  const engineStatusLabel = useMemo(() => {
    if (engineBootState === 'error') return engineError ?? 'Engine Error'
    if (engineThinking) return 'Thinking…'
    if (engineBootState === 'booting' || engineBootState === 'idle') return 'Booting Engine…'
    return 'Stockfish WASM Ready'
  }, [engineBootState, engineError, engineThinking])

  return (
    <section className="dlab-chess-dojo" aria-label="Chess Dojo">
      {/* Top Bar */}
      <header className="dlab-chess-topbar">
        <div className="dlab-chess-topbar__left">
          <span className="dlab-chess-glyph" aria-hidden="true" />
          <h2 className="dlab-chess-title">Chess Dojo</h2>
        </div>

        <nav className="dlab-chess-tabs" aria-label="Chess Dojo sub-modes">
          <button
            type="button"
            className={`dlab-chess-tab${subMode === 'puzzles' ? ' is-active' : ''}`}
            onClick={() => setSubMode('puzzles')}
          >
            Puzzles
          </button>
          <button
            type="button"
            className={`dlab-chess-tab${subMode === 'coordinates' ? ' is-active' : ''}`}
            onClick={() => setSubMode('coordinates')}
          >
            Coordinates
          </button>
          <button
            type="button"
            className={`dlab-chess-tab${subMode === 'endgames' ? ' is-active' : ''}`}
            onClick={() => setSubMode('endgames')}
          >
            Endgame Lab
          </button>
        </nav>

        <div className="dlab-chess-topbar__right">
          <span
            className={`dlab-chess-daily-pill${dailyCap.chessClaimed ? ' is-claimed' : ''}`}
          >
            {dailyCap.chessClaimed ? 'CHESS DAILY · 5/5 CR' : 'CHESS DAILY · 0/5 CR'}
          </span>
        </div>
      </header>

      {/* Sub-mode 1: Puzzles */}
      {subMode === 'puzzles' && (
        <div className="dlab-chess-workspace">
          <div className="dlab-chess-board-col">
            <div className="dlab-chess-source-bar" role="tablist" aria-label="Puzzle source">
              <button
                type="button"
                role="tab"
                aria-selected={puzzleSource === 'curated'}
                className={`dlab-chess-chip${puzzleSource === 'curated' ? ' is-active' : ''}`}
                onClick={() => setPuzzleSource('curated')}
              >
                Curated Pack ({CURATED_PUZZLES.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={puzzleSource === 'daily'}
                className={`dlab-chess-chip${puzzleSource === 'daily' ? ' is-active' : ''}`}
                onClick={() => setPuzzleSource('daily')}
              >
                Daily (Lichess)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={puzzleSource === 'mistakes'}
                className={`dlab-chess-chip${puzzleSource === 'mistakes' ? ' is-active' : ''}`}
                onClick={() => setPuzzleSource('mistakes')}
              >
                Mistake Queue ({resolvedMistakePuzzles.length})
              </button>
            </div>

            {puzzleSource === 'curated' && (
              <div className="dlab-chess-filter-bar" aria-label="Puzzle theme filters">
                {THEME_FILTERS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`dlab-chess-pill-btn${themeFilter === item.id ? ' is-active' : ''}`}
                    onClick={() => setThemeFilter(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}

            {puzzleSource === 'daily' && dailyError && (
              <div className="dlab-chess-banner is-warn" role="status">
                <span>{dailyError}</span>
                <button
                  type="button"
                  className="dlab-chess-btn is-ghost"
                  onClick={() => {
                    dailyFetchAttemptedRef.current = true
                    void fetchDailyPuzzle()
                  }}
                >
                  Retry
                </button>
              </div>
            )}

            {puzzleSource === 'daily' && dailyLoading && (
              <div className="dlab-chess-banner" role="status">
                Loading Lichess Daily Puzzle…
              </div>
            )}

            <ChessBoardSvg
              fen={puzzleFen}
              orientation={puzzlePlayerColor === 'w' ? 'white' : 'black'}
              interactive={Boolean(activePuzzle) && puzzleStatus === 'playing' && !isOpponentReplying}
              lastMove={puzzleLastMove}
              hintMove={puzzleHintMove}
              flashSquare={puzzleFlash}
              allowedColor={puzzlePlayerColor}
              onMove={handlePuzzleMove}
            />
          </div>

          <aside className="dlab-chess-side-col">
            <div className="dlab-chess-panel">
              <div className="dlab-chess-panel__head">
                <span className="dlab-chess-panel__title">
                  {activePuzzle ? activePuzzle.title : 'No Puzzle Selected'}
                </span>
                {activePuzzle && (
                  <span className="dlab-chess-meta-tag">
                    {puzzleSource === 'daily' ? 'Daily' : THEME_LABEL[activePuzzle.theme]} · {activePuzzle.rating}
                  </span>
                )}
              </div>

              <div className="dlab-chess-panel__body">
                {activePuzzle ? (
                  <>
                    <div className="dlab-chess-turn-row">
                      <span
                        className={`dlab-chess-turn-dot ${puzzlePlayerColor === 'w' ? 'is-white' : 'is-black'}`}
                        aria-hidden="true"
                      />
                      <span className="dlab-chess-turn-text">
                        {puzzlePlayerColor === 'w' ? 'White to move' : 'Black to move'}
                      </span>
                      <span className="dlab-chess-step-tag">
                        Step {Math.min(Math.floor(puzzleMoveIndex / 2) + 1, Math.ceil(activePuzzle.moves.length / 2))} / {Math.ceil(activePuzzle.moves.length / 2)}
                      </span>
                    </div>

                    {puzzleFeedback && (
                      <div
                        className={`dlab-chess-feedback is-${puzzleFeedback.tone}`}
                        role="status"
                      >
                        {puzzleFeedback.text}
                      </div>
                    )}

                    <div className="dlab-chess-actions">
                      <button
                        type="button"
                        className="dlab-chess-btn"
                        disabled={puzzleStatus !== 'playing' || isOpponentReplying}
                        onClick={handlePuzzleHint}
                      >
                        Hint
                      </button>
                      <button
                        type="button"
                        className="dlab-chess-btn is-ghost"
                        onClick={() => syncBoardToPuzzle(activePuzzle, null)}
                      >
                        Reset
                      </button>
                      <button
                        type="button"
                        className={`dlab-chess-btn${puzzleStatus === 'solved' ? ' is-accent' : ''}`}
                        onClick={handleNextPuzzle}
                      >
                        Next Puzzle →
                      </button>
                    </div>
                  </>
                ) : (
                  <p className="dlab-chess-empty-note">
                    {puzzleSource === 'mistakes'
                      ? 'Mistake Queue is empty. Switch to Curated Pack or Daily to train.'
                      : 'Select Curated Pack to begin solving tactical puzzles.'}
                  </p>
                )}
              </div>
            </div>

            <div className="dlab-chess-panel">
              <div className="dlab-chess-panel__head">
                <span className="dlab-chess-panel__title">Session Progress</span>
                <span className="dlab-chess-meta-tag">
                  {sessionCreditAwarded ? 'Reward Claimed' : '5 Solves · 80%+ Acc → +5 CR'}
                </span>
              </div>
              <div className="dlab-chess-kpi-grid">
                <div className="dlab-chess-kpi">
                  <span className="dlab-chess-kpi__label">Session Solved</span>
                  <span className="dlab-chess-kpi__value">{sessionSolved} / 5</span>
                </div>
                <div className="dlab-chess-kpi">
                  <span className="dlab-chess-kpi__label">Accuracy</span>
                  <span className="dlab-chess-kpi__value">{sessionAccuracyPct}%</span>
                </div>
                <div className="dlab-chess-kpi">
                  <span className="dlab-chess-kpi__label">Mistakes</span>
                  <span className="dlab-chess-kpi__value">{mistakesInSession}</span>
                </div>
                <div className="dlab-chess-kpi">
                  <span className="dlab-chess-kpi__label">All-Time Solved</span>
                  <span className="dlab-chess-kpi__value">{dojoData.totalPuzzlesSolved}</span>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Sub-mode 2: Coordinates */}
      {subMode === 'coordinates' && (
        <div className="dlab-chess-workspace">
          <div className="dlab-chess-board-col">
            <div className="dlab-chess-timer-track" aria-hidden="true">
              <div
                className="dlab-chess-timer-fill"
                style={{ width: `${coordProgressPct}%` }}
              />
            </div>

            <ChessBoardSvg
              fen={coordShowPieces ? COORDS_STANDARD_FEN : COORDS_EMPTY_FEN}
              orientation={coordOrientation}
              hideCoordinates={true}
              interactive={false}
              flashSquare={coordFlash}
              onSquareClick={handleCoordClick}
            />
          </div>

          <aside className="dlab-chess-side-col">
            <div className="dlab-chess-panel">
              <div className="dlab-chess-panel__head">
                <span className="dlab-chess-panel__title">Board Vision Sprint</span>
                <span className="dlab-chess-meta-tag">
                  {(coordRemainingMs / 1000).toFixed(1)}s
                </span>
              </div>
              <div className="dlab-chess-panel__body">
                <div className="dlab-chess-coord-prompt" aria-live="polite">
                  <span className="dlab-chess-coord-prompt__label">
                    {coordPhase === 'running' ? 'Tap Square' : 'Target Square'}
                  </span>
                  <span className="dlab-chess-coord-prompt__square">
                    {coordPhase === 'running' ? coordTarget : '—'}
                  </span>
                </div>

                <div className="dlab-chess-control-group">
                  <span className="dlab-chess-label">Duration</span>
                  <div className="dlab-chess-chip-row">
                    {([30, 60] as const).map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        disabled={coordPhase === 'running'}
                        className={`dlab-chess-chip${coordDuration === sec ? ' is-active' : ''}`}
                        onClick={() => {
                          setCoordDuration(sec)
                          setCoordRemainingMs(sec * 1000)
                        }}
                      >
                        {sec}s
                      </button>
                    ))}
                  </div>
                </div>

                <div className="dlab-chess-control-group">
                  <span className="dlab-chess-label">Orientation</span>
                  <div className="dlab-chess-chip-row">
                    {(['white', 'black'] as const).map((side) => (
                      <button
                        key={side}
                        type="button"
                        disabled={coordPhase === 'running'}
                        className={`dlab-chess-chip${coordOrientation === side ? ' is-active' : ''}`}
                        onClick={() => setCoordOrientation(side)}
                      >
                        {side === 'white' ? 'White' : 'Black'}
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={coordPhase === 'running'}
                      className={`dlab-chess-chip${coordShowPieces ? ' is-active' : ''}`}
                      onClick={() => setCoordShowPieces((v) => !v)}
                    >
                      {coordShowPieces ? 'Pieces On' : 'Empty Board'}
                    </button>
                  </div>
                </div>

                <div className="dlab-chess-actions">
                  {coordPhase === 'running' ? (
                    <button
                      type="button"
                      className="dlab-chess-btn is-ghost"
                      onClick={stopCoordSprint}
                    >
                      Abort Sprint
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="dlab-chess-btn is-accent"
                      onClick={startCoordSprint}
                    >
                      Start Sprint
                    </button>
                  )}
                </div>

                {coordPhase === 'finished' && lastCoordSummary && (
                  <div className="dlab-chess-feedback is-good" role="status">
                    Sprint finished: {lastCoordSummary.score} hits · {lastCoordSummary.accuracy}% acc
                    {lastCoordSummary.isNewPr ? ' · New PR!' : ''}
                  </div>
                )}
              </div>
            </div>

            <div className="dlab-chess-panel">
              <div className="dlab-chess-panel__head">
                <span className="dlab-chess-panel__title">Live Telemetry & PRs</span>
              </div>
              <div className="dlab-chess-kpi-grid">
                <div className="dlab-chess-kpi">
                  <span className="dlab-chess-kpi__label">Score</span>
                  <span className="dlab-chess-kpi__value">{coordScore}</span>
                </div>
                <div className="dlab-chess-kpi">
                  <span className="dlab-chess-kpi__label">Acc %</span>
                  <span className="dlab-chess-kpi__value">{coordAccuracyPct}%</span>
                </div>
                <div className="dlab-chess-kpi">
                  <span className="dlab-chess-kpi__label">PR 30s</span>
                  <span className="dlab-chess-kpi__value">{dojoData.coordsBest30}</span>
                </div>
                <div className="dlab-chess-kpi">
                  <span className="dlab-chess-kpi__label">PR 60s</span>
                  <span className="dlab-chess-kpi__value">{dojoData.coordsBest60}</span>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Sub-mode 3: Endgame Lab */}
      {subMode === 'endgames' && (
        <div className="dlab-chess-workspace">
          <div className="dlab-chess-board-col">
            <ChessBoardSvg
              fen={endgameFen}
              orientation={selectedScenario.playerColor === 'w' ? 'white' : 'black'}
              interactive={endgameStatus === 'playing' && !engineThinking && engineBootState === 'ready'}
              lastMove={endgameLastMove}
              hintMove={endgameHintMove}
              allowedColor={selectedScenario.playerColor}
              onMove={handleEndgameMove}
            />
          </div>

          <aside className="dlab-chess-side-col">
            <div className="dlab-chess-panel">
              <div className="dlab-chess-panel__head">
                <span className="dlab-chess-panel__title">{selectedScenario.title}</span>
                <span
                  className={`dlab-chess-status-pill is-${engineBootState}${engineThinking ? ' is-thinking' : ''}`}
                >
                  {engineStatusLabel}
                </span>
              </div>

              <div className="dlab-chess-panel__body">
                <p className="dlab-chess-scenario-sub">{selectedScenario.subtitle}</p>

                <div className="dlab-chess-turn-row">
                  <span
                    className={`dlab-chess-turn-dot ${selectedScenario.playerColor === 'w' ? 'is-white' : 'is-black'}`}
                    aria-hidden="true"
                  />
                  <span className="dlab-chess-turn-text">{selectedScenario.goalLabel}</span>
                  <span className="dlab-chess-step-tag">
                    {selectedScenario.winCondition === 'hold_12_moves'
                      ? `${playerMovesMade} / 12 moves`
                      : `Moves: ${playerMovesMade}`}
                  </span>
                </div>

                {endgameBanner && (
                  <div
                    className={`dlab-chess-feedback is-${endgameStatus === 'won' ? 'good' : endgameStatus === 'lost' ? 'bad' : 'neutral'}`}
                    role="status"
                  >
                    {endgameBanner}
                  </div>
                )}

                <div className="dlab-chess-control-group">
                  <span className="dlab-chess-label">Scenario</span>
                  <div className="dlab-chess-scenario-list">
                    {ENDGAME_POSITIONS.map((scenario) => {
                      const wins = dojoData.endgamesWon[scenario.id] ?? 0
                      return (
                        <button
                          key={scenario.id}
                          type="button"
                          className={`dlab-chess-scenario-btn${selectedScenario.id === scenario.id ? ' is-active' : ''}`}
                          onClick={() => setSelectedScenarioId(scenario.id)}
                        >
                          <span className="dlab-chess-scenario-btn__title">{scenario.title}</span>
                          <span className="dlab-chess-scenario-btn__meta">
                            {wins > 0 ? `Won ×${wins}` : scenario.playerColor === 'w' ? 'White' : 'Black'}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="dlab-chess-control-group">
                  <span className="dlab-chess-label">Stockfish Skill Level</span>
                  <div className="dlab-chess-chip-row">
                    {SKILL_LEVELS.map((opt) => (
                      <button
                        key={opt.level}
                        type="button"
                        className={`dlab-chess-chip${skillLevel === opt.level ? ' is-active' : ''}`}
                        onClick={() => setSkillLevel(opt.level)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="dlab-chess-actions">
                  <button
                    type="button"
                    className="dlab-chess-btn"
                    disabled={endgameStatus !== 'playing' || engineThinking || engineBootState !== 'ready'}
                    onClick={handleEndgameHint}
                  >
                    Hint
                  </button>
                  <button
                    type="button"
                    className="dlab-chess-btn is-ghost"
                    onClick={() => resetEndgameBoard(selectedScenario)}
                  >
                    Reset Position
                  </button>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}
    </section>
  )
}
