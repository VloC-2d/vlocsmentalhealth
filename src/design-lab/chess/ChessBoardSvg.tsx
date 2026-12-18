import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js'

export interface ChessBoardSvgProps {
  fen: string
  orientation?: 'white' | 'black'
  interactive?: boolean
  hideCoordinates?: boolean
  lastMove?: { from: string; to: string } | null
  hintMove?: { from: string; to: string } | null
  flashSquare?: { square: string; tone: 'good' | 'bad' } | null
  allowedColor?: 'w' | 'b' | 'both'
  onMove?: (from: string, to: string, promotion?: string) => boolean
  onSquareClick?: (square: string) => void
}

type PieceColor = 'w' | 'b'
type PromotionPiece = 'q' | 'r' | 'b' | 'n'

interface BoardPiece {
  type: PieceSymbol
  color: PieceColor
  square: Square
}

interface DragState {
  from: Square
  piece: BoardPiece
  startClientX: number
  startClientY: number
  svgX: number
  svgY: number
  isDragging: boolean
  wasAlreadySelected: boolean
  hoverSq: Square | null
}

interface PendingPromotion {
  from: Square
  to: Square
  color: PieceColor
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const
const RANKS_DESC = ['8', '7', '6', '5', '4', '3', '2', '1'] as const
const PROMOTION_OPTIONS: readonly PromotionPiece[] = ['q', 'r', 'b', 'n']
const SQUARE_SIZE = 50
const BOARD_VIEWBOX_SIZE = 400

const DARK_SQUARE_FILL = '#211734'
const LIGHT_SQUARE_FILL = '#332b47'

function parsePiecesFromFen(fen: string): BoardPiece[] {
  const placement = (fen.split(' ')[0] ?? '').trim()
  if (!placement) return []
  const rankRows = placement.split('/')
  if (rankRows.length !== 8) return []

  const pieces: BoardPiece[] = []
  for (let r = 0; r < 8; r += 1) {
    const rowStr = rankRows[r] ?? ''
    const rankChar = RANKS_DESC[r]
    if (!rankChar) continue
    let fileIdx = 0
    for (let i = 0; i < rowStr.length; i += 1) {
      const ch = rowStr[i]
      if (!ch) continue
      const emptyCount = Number.parseInt(ch, 10)
      if (Number.isFinite(emptyCount) && emptyCount >= 1 && emptyCount <= 8) {
        fileIdx += emptyCount
        continue
      }
      const fileChar = FILES[fileIdx]
      if (!fileChar) continue
      const lower = ch.toLowerCase()
      if (lower === 'p' || lower === 'n' || lower === 'b' || lower === 'r' || lower === 'q' || lower === 'k') {
        const color: PieceColor = ch === ch.toUpperCase() ? 'w' : 'b'
        pieces.push({
          type: lower,
          color,
          square: `${fileChar}${rankChar}` as Square,
        })
      }
      fileIdx += 1
    }
  }
  return pieces
}

function createChessSafe(fen: string): Chess | null {
  try {
    return new Chess(fen)
  } catch {
    try {
      return new Chess(fen, { skipValidation: true })
    } catch {
      return null
    }
  }
}

function squareToGrid(square: string, orientation: 'white' | 'black'): { col: number; row: number } {
  const fileChar = square[0] ?? 'a'
  const rankChar = square[1] ?? '1'
  const fileIdx = Math.max(0, FILES.indexOf(fileChar as (typeof FILES)[number]))
  const rankNum = Number.parseInt(rankChar, 10)
  const validRank = Number.isFinite(rankNum) ? Math.min(8, Math.max(1, rankNum)) : 1

  if (orientation === 'black') {
    return {
      col: 7 - fileIdx,
      row: validRank - 1,
    }
  }
  return {
    col: fileIdx,
    row: 8 - validRank,
  }
}

function gridToSquare(col: number, row: number, orientation: 'white' | 'black'): Square {
  const clampedCol = Math.min(7, Math.max(0, col))
  const clampedRow = Math.min(7, Math.max(0, row))
  const fileIdx = orientation === 'black' ? 7 - clampedCol : clampedCol
  const rankNum = orientation === 'black' ? clampedRow + 1 : 8 - clampedRow
  const fileChar = FILES[fileIdx] ?? 'a'
  return `${fileChar}${rankNum}` as Square
}

function renderStauntonPieceGlyph(type: PieceSymbol, color: PieceColor) {
  const fill = color === 'w' ? '#F4F4F5' : '#13101A'
  const stroke = color === 'w' ? '#18181B' : '#C084FC'
  const detailStroke = color === 'w' ? '#18181B' : '#C084FC'

  switch (type) {
    case 'p':
      return (
        <g strokeLinecap="round" strokeLinejoin="round">
          <circle cx="22.5" cy="12" r="4.3" fill={fill} stroke={stroke} strokeWidth="1.5" />
          <path
            d="M 18.2 16.5 C 16.8 21.8 15.2 26.2 13.6 31.2 L 31.4 31.2 C 29.8 26.2 28.2 21.8 26.8 16.5 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.5"
          />
          <path d="M 16.8 17.2 L 28.2 17.2" fill="none" stroke={detailStroke} strokeWidth="1.35" />
          <path
            d="M 11.2 31.4 L 33.8 31.4 L 35.4 37.4 L 9.6 37.4 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.5"
          />
          <path d="M 11 34.4 L 34 34.4" fill="none" stroke={detailStroke} strokeWidth="1.2" />
        </g>
      )

    case 'r':
      return (
        <g strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M 12.2 9.2 L 16 9.2 L 16 12.6 L 19.8 12.6 L 19.8 9.2 L 25.2 9.2 L 25.2 12.6 L 29 12.6 L 29 9.2 L 32.8 9.2 L 32.8 16.4 L 12.2 16.4 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.5"
          />
          <path
            d="M 14.4 16.4 L 30.6 16.4 L 29.5 30.6 L 15.5 30.6 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.5"
          />
          <path d="M 15.4 20.6 L 29.6 20.6" fill="none" stroke={detailStroke} strokeWidth="1.2" />
          <path
            d="M 11.2 30.6 L 33.8 30.6 L 35.4 37.4 L 9.6 37.4 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.5"
          />
          <path d="M 11.2 34 L 33.8 34" fill="none" stroke={detailStroke} strokeWidth="1.2" />
        </g>
      )

    case 'n':
      return (
        <g strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M 13.8 32.6 C 14.1 28.4 14.5 26.8 16.8 24.4 C 18.8 22.3 19.8 20.4 19 18.8 L 14.4 21.8 C 12.4 22.7 10.6 21.2 11.2 19.1 C 12.8 14.4 16.6 11.6 20.2 10.8 L 22.4 7.8 L 25.4 10.8 C 31.6 13.4 33.8 21.4 33.4 32.6 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.5"
          />
          <circle cx="17.2" cy="15.2" r="1.15" fill={detailStroke} />
          <path d="M 12.8 19.2 L 13.6 18.5" fill="none" stroke={detailStroke} strokeWidth="1.3" />
          <path
            d="M 27.6 14.8 C 30.2 18.4 31 23.6 30.8 30"
            fill="none"
            stroke={detailStroke}
            strokeWidth="1.25"
          />
          <path
            d="M 10.8 32.6 L 34.4 32.6 L 35.6 37.6 L 9.6 37.6 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.5"
          />
        </g>
      )

    case 'b':
      return (
        <g strokeLinecap="round" strokeLinejoin="round">
          <circle cx="22.5" cy="8.4" r="2.2" fill={fill} stroke={stroke} strokeWidth="1.45" />
          <path
            d="M 22.5 10.8 C 16.5 14.2 14.6 21 16.4 28.4 L 28.6 28.4 C 30.4 21 28.5 14.2 22.5 10.8 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.5"
          />
          <path d="M 19.6 19.2 L 25.4 15.2" fill="none" stroke={detailStroke} strokeWidth="1.45" />
          <path
            d="M 14.5 28.4 L 30.5 28.4 L 32 32.2 L 13 32.2 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.45"
          />
          <path
            d="M 10.4 32.4 L 34.6 32.4 L 35.6 37.4 L 9.4 37.4 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.5"
          />
        </g>
      )

    case 'q':
      return (
        <g strokeLinecap="round" strokeLinejoin="round">
          <circle cx="9.2" cy="14" r="1.8" fill={fill} stroke={stroke} strokeWidth="1.3" />
          <circle cx="15.2" cy="10.4" r="1.8" fill={fill} stroke={stroke} strokeWidth="1.3" />
          <circle cx="22.5" cy="9.2" r="1.9" fill={fill} stroke={stroke} strokeWidth="1.3" />
          <circle cx="29.8" cy="10.4" r="1.8" fill={fill} stroke={stroke} strokeWidth="1.3" />
          <circle cx="35.8" cy="14" r="1.8" fill={fill} stroke={stroke} strokeWidth="1.3" />
          <path
            d="M 10.2 15.8 L 14.4 29.4 L 30.6 29.4 L 34.8 15.8 L 28.4 22.6 L 29.4 12.2 L 24 21.4 L 22.5 11.2 L 21 21.4 L 15.6 12.2 L 16.6 22.6 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.5"
          />
          <path d="M 14.6 27 L 30.4 27" fill="none" stroke={detailStroke} strokeWidth="1.2" />
          <path
            d="M 12.4 29.4 L 32.6 29.4 L 34 33 L 11 33 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.45"
          />
          <path
            d="M 10 33 L 35 33 L 35.6 37.5 L 9.4 37.5 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.5"
          />
        </g>
      )

    case 'k':
      return (
        <g strokeLinecap="round" strokeLinejoin="round">
          <path d="M 22.5 6.4 L 22.5 13.4" fill="none" stroke={stroke} strokeWidth="2.1" />
          <path d="M 19.3 9.4 L 25.7 9.4" fill="none" stroke={stroke} strokeWidth="2.1" />
          <path
            d="M 12.8 29.2 C 9.4 21.4 12.2 15 17.6 15.4 C 20 15.6 21.6 17.2 22.5 19.4 C 23.4 17.2 25 15.6 27.4 15.4 C 32.8 15 35.6 21.4 32.2 29.2 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.5"
          />
          <path d="M 22.5 19.4 L 22.5 29.2" fill="none" stroke={detailStroke} strokeWidth="1.25" />
          <path d="M 14.2 26.8 L 30.8 26.8" fill="none" stroke={detailStroke} strokeWidth="1.2" />
          <path
            d="M 12 29.2 L 33 29.2 L 34.2 33 L 10.8 33 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.45"
          />
          <path
            d="M 10 33 L 35 33 L 35.6 37.5 L 9.4 37.5 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.5"
          />
        </g>
      )
  }
}

export function ChessBoardSvg({
  fen,
  orientation = 'white',
  interactive = true,
  hideCoordinates = false,
  lastMove = null,
  hintMove = null,
  flashSquare = null,
  allowedColor = 'both',
  onMove,
  onSquareClick,
}: ChessBoardSvgProps) {
  const svgRef = useRef<SVGSVGElement | null>(null)
  const [selectedSq, setSelectedSq] = useState<Square | null>(null)
  const [dragState, setDragState] = useState<DragState | null>(null)
  const [pendingPromo, setPendingPromo] = useState<PendingPromotion | null>(null)

  const chess = useMemo(() => createChessSafe(fen), [fen])
  const pieces = useMemo(() => parsePiecesFromFen(fen), [fen])

  const pieceBySquare = useMemo(() => {
    const map = new Map<Square, BoardPiece>()
    for (const p of pieces) {
      map.set(p.square, p)
    }
    return map
  }, [pieces])

  // Clear selection/drag/promotion whenever the board FEN updates.
  useEffect(() => {
    setSelectedSq(null)
    setDragState(null)
    setPendingPromo(null)
  }, [fen])

  const activeSourceSq = dragState?.isDragging ? dragState.from : selectedSq

  const legalMovesForActive = useMemo<Move[]>(() => {
    if (!interactive || !chess || !activeSourceSq) return []
    try {
      return chess.moves({ square: activeSourceSq, verbose: true })
    } catch {
      return []
    }
  }, [interactive, chess, activeSourceSq])

  const legalTargets = useMemo(() => {
    const set = new Set<string>()
    for (const m of legalMovesForActive) {
      set.add(m.to)
    }
    return set
  }, [legalMovesForActive])

  const resolveSquareFromClient = useCallback(
    (clientX: number, clientY: number): { sq: Square; svgX: number; svgY: number } | null => {
      const svg = svgRef.current
      if (!svg) return null
      const rect = svg.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return null
      const relX = clientX - rect.left
      const relY = clientY - rect.top
      if (relX < 0 || relY < 0 || relX > rect.width || relY > rect.height) {
        return null
      }
      const svgX = (relX / rect.width) * BOARD_VIEWBOX_SIZE
      const svgY = (relY / rect.height) * BOARD_VIEWBOX_SIZE
      const col = Math.min(7, Math.max(0, Math.floor(svgX / SQUARE_SIZE)))
      const row = Math.min(7, Math.max(0, Math.floor(svgY / SQUARE_SIZE)))
      return {
        sq: gridToSquare(col, row, orientation),
        svgX,
        svgY,
      }
    },
    [orientation],
  )

  const attemptMove = useCallback(
    (from: Square, to: Square) => {
      if (!interactive || !chess) return
      let matchingMoves: Move[] = []
      try {
        matchingMoves = chess
          .moves({ square: from, verbose: true })
          .filter((m) => m.to === to)
      } catch {
        return
      }
      if (matchingMoves.length === 0) return

      const hasPromotion = matchingMoves.some((m) => Boolean(m.promotion))
      if (hasPromotion) {
        setPendingPromo({
          from,
          to,
          color: chess.turn(),
        })
        setSelectedSq(null)
        return
      }

      setSelectedSq(null)
      onMove?.(from, to)
    },
    [interactive, chess, onMove],
  )

  const handlePromotionChoice = useCallback(
    (promo: PromotionPiece) => {
      if (!pendingPromo) return
      const { from, to } = pendingPromo
      setPendingPromo(null)
      setSelectedSq(null)
      onMove?.(from, to, promo)
    },
    [pendingPromo, onMove],
  )

  const handlePointerDown = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (pendingPromo) return
      if (e.button !== 0 && e.pointerType === 'mouse') return

      const hit = resolveSquareFromClient(e.clientX, e.clientY)
      if (!hit) return

      if (!interactive) {
        e.preventDefault()
        onSquareClick?.(hit.sq)
        return
      }

      // If a source piece is already selected and user taps a legal destination square, move there.
      if (selectedSq && legalTargets.has(hit.sq)) {
        e.preventDefault()
        attemptMove(selectedSq, hit.sq)
        return
      }

      const piece = pieceBySquare.get(hit.sq)
      const turnColor = chess?.turn()
      const canControlPiece =
        Boolean(piece) &&
        Boolean(chess) &&
        piece?.color === turnColor &&
        (allowedColor === 'both' || piece?.color === allowedColor)

      if (canControlPiece && piece) {
        e.preventDefault()
        try {
          e.currentTarget.setPointerCapture(e.pointerId)
        } catch {
          // Ignore environments where pointer capture is unavailable
        }
        const wasAlreadySelected = selectedSq === hit.sq
        setSelectedSq(hit.sq)
        setDragState({
          from: hit.sq,
          piece,
          startClientX: e.clientX,
          startClientY: e.clientY,
          svgX: hit.svgX,
          svgY: hit.svgY,
          isDragging: false,
          wasAlreadySelected,
          hoverSq: hit.sq,
        })
        return
      }

      setSelectedSq(null)
      onSquareClick?.(hit.sq)
    },
    [
      pendingPromo,
      resolveSquareFromClient,
      interactive,
      onSquareClick,
      selectedSq,
      legalTargets,
      attemptMove,
      pieceBySquare,
      chess,
      allowedColor,
    ],
  )

  const handlePointerMove = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (!dragState) return
      const svg = svgRef.current
      if (!svg) return
      const rect = svg.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return

      const svgX = ((e.clientX - rect.left) / rect.width) * BOARD_VIEWBOX_SIZE
      const svgY = ((e.clientY - rect.top) / rect.height) * BOARD_VIEWBOX_SIZE
      const dx = e.clientX - dragState.startClientX
      const dy = e.clientY - dragState.startClientY
      const movedEnough = dragState.isDragging || Math.hypot(dx, dy) > 6

      const hit = resolveSquareFromClient(e.clientX, e.clientY)
      setDragState((prev) =>
        prev
          ? {
              ...prev,
              svgX,
              svgY,
              isDragging: movedEnough,
              hoverSq: hit?.sq ?? null,
            }
          : null,
      )
    },
    [dragState, resolveSquareFromClient],
  )

  const handlePointerUp = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (!dragState) return
      const currentDrag = dragState
      setDragState(null)

      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId)
        }
      } catch {
        // Ignore
      }

      if (currentDrag.isDragging) {
        const hit = resolveSquareFromClient(e.clientX, e.clientY)
        if (hit && hit.sq !== currentDrag.from) {
          let isLegalDrop = false
          if (chess) {
            try {
              isLegalDrop = chess
                .moves({ square: currentDrag.from, verbose: true })
                .some((m) => m.to === hit.sq)
            } catch {
              isLegalDrop = false
            }
          }
          if (isLegalDrop) {
            attemptMove(currentDrag.from, hit.sq)
            return
          }
        }
        setSelectedSq(null)
        return
      }

      // Tap / click without dragging
      if (currentDrag.wasAlreadySelected) {
        setSelectedSq(null)
      }
    },
    [dragState, resolveSquareFromClient, chess, attemptMove],
  )

  const handlePointerCancel = useCallback(() => {
    setDragState(null)
  }, [])

  const hintArrowCoords = useMemo(() => {
    if (!hintMove) return null
    const fromGrid = squareToGrid(hintMove.from, orientation)
    const toGrid = squareToGrid(hintMove.to, orientation)
    return {
      x1: fromGrid.col * SQUARE_SIZE + SQUARE_SIZE / 2,
      y1: fromGrid.row * SQUARE_SIZE + SQUARE_SIZE / 2,
      x2: toGrid.col * SQUARE_SIZE + SQUARE_SIZE / 2,
      y2: toGrid.row * SQUARE_SIZE + SQUARE_SIZE / 2,
    }
  }, [hintMove, orientation])

  // Build 64 board squares in visual grid order (row 0..7, col 0..7)
  const squares = useMemo(() => {
    const list: Array<{
      sq: Square
      col: number
      row: number
      x: number
      y: number
      isLight: boolean
      fileLabel: string
      rankLabel: string
    }> = []
    for (let row = 0; row < 8; row += 1) {
      for (let col = 0; col < 8; col += 1) {
        const sq = gridToSquare(col, row, orientation)
        const fileChar = sq[0] ?? 'a'
        const rankChar = sq[1] ?? '1'
        const fileIdx = FILES.indexOf(fileChar as (typeof FILES)[number])
        const rankNum = Number.parseInt(rankChar, 10)
        // a1 (fileIdx=0, rankNum=1) is a dark square -> (0 + 1) % 2 === 1 (dark), (fileIdx + rankNum) % 2 === 0 is light
        const isLight = (fileIdx + rankNum) % 2 === 1
        list.push({
          sq,
          col,
          row,
          x: col * SQUARE_SIZE,
          y: row * SQUARE_SIZE,
          isLight,
          fileLabel: fileChar,
          rankLabel: rankChar,
        })
      }
    }
    return list
  }, [orientation])

  const draggedSquare = dragState?.isDragging ? dragState.from : null

  return (
    <div className="dlab-chess-board-wrap">
      <svg
        ref={svgRef}
        className={`dlab-chess-board-svg${interactive ? ' is-interactive' : ' is-vision'}`}
        viewBox={`0 0 ${BOARD_VIEWBOX_SIZE} ${BOARD_VIEWBOX_SIZE}`}
        role="img"
        aria-label="Chess board"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
      >
        <defs>
          <marker
            id="dlab-chess-hint-arrow"
            viewBox="0 0 10 10"
            refX="6"
            refY="5"
            markerWidth="4.5"
            markerHeight="4.5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#C084FC" />
          </marker>
        </defs>

        {/* 64 Squares + overlays */}
        {squares.map(({ sq, col, row, x, y, isLight, fileLabel, rankLabel }) => {
          const isLastMove = lastMove?.from === sq || lastMove?.to === sq
          const isSelected = activeSourceSq === sq
          const isHint = hintMove?.from === sq || hintMove?.to === sq
          const isFlash = flashSquare?.square === sq
          const isDragHover =
            dragState?.isDragging && dragState.hoverSq === sq && legalTargets.has(sq)

          return (
            <g key={sq}>
              <rect
                x={x}
                y={y}
                width={SQUARE_SIZE}
                height={SQUARE_SIZE}
                fill={isLight ? LIGHT_SQUARE_FILL : DARK_SQUARE_FILL}
              />

              {isLastMove && (
                <rect
                  x={x}
                  y={y}
                  width={SQUARE_SIZE}
                  height={SQUARE_SIZE}
                  fill="rgba(168, 85, 247, 0.24)"
                />
              )}

              {isHint && (
                <rect
                  x={x + 1.5}
                  y={y + 1.5}
                  width={SQUARE_SIZE - 3}
                  height={SQUARE_SIZE - 3}
                  fill="rgba(192, 132, 252, 0.22)"
                  stroke="#C084FC"
                  strokeWidth="1.8"
                  strokeDasharray="4 2"
                />
              )}

              {isSelected && (
                <rect
                  x={x + 1}
                  y={y + 1}
                  width={SQUARE_SIZE - 2}
                  height={SQUARE_SIZE - 2}
                  fill="rgba(168, 85, 247, 0.30)"
                  stroke="#A855F7"
                  strokeWidth="2"
                />
              )}

              {isDragHover && (
                <rect
                  x={x + 1.5}
                  y={y + 1.5}
                  width={SQUARE_SIZE - 3}
                  height={SQUARE_SIZE - 3}
                  fill="rgba(168, 85, 247, 0.24)"
                  stroke="#C084FC"
                  strokeWidth="2"
                />
              )}

              {isFlash && (
                <rect
                  x={x + 1}
                  y={y + 1}
                  width={SQUARE_SIZE - 2}
                  height={SQUARE_SIZE - 2}
                  fill={
                    flashSquare?.tone === 'good'
                      ? 'rgba(16, 185, 129, 0.38)'
                      : 'rgba(239, 68, 68, 0.38)'
                  }
                  stroke={flashSquare?.tone === 'good' ? '#10B981' : '#EF4444'}
                  strokeWidth="2.2"
                />
              )}

              {!hideCoordinates && col === 0 && (
                <text
                  x={x + 3.5}
                  y={y + 11.5}
                  fontSize="9.5"
                  fontWeight="600"
                  fontFamily="var(--dlab-mono, monospace)"
                  fill={isLight ? 'rgba(244, 244, 245, 0.62)' : 'rgba(192, 132, 252, 0.72)'}
                  pointerEvents="none"
                  style={{ userSelect: 'none' }}
                >
                  {rankLabel}
                </text>
              )}

              {!hideCoordinates && row === 7 && (
                <text
                  x={x + SQUARE_SIZE - 4}
                  y={y + SQUARE_SIZE - 3.5}
                  textAnchor="end"
                  fontSize="9.5"
                  fontWeight="600"
                  fontFamily="var(--dlab-mono, monospace)"
                  fill={isLight ? 'rgba(244, 244, 245, 0.62)' : 'rgba(192, 132, 252, 0.72)'}
                  pointerEvents="none"
                  style={{ userSelect: 'none' }}
                >
                  {fileLabel}
                </text>
              )}
            </g>
          )
        })}

        {/* Legal Move Dots / Capture Rings (under pieces for captures? Ring stays visible around piece) */}
        {legalMovesForActive.map((move) => {
          const { col, row } = squareToGrid(move.to, orientation)
          const cx = col * SQUARE_SIZE + SQUARE_SIZE / 2
          const cy = row * SQUARE_SIZE + SQUARE_SIZE / 2
          const isCapture = Boolean(move.captured) || pieceBySquare.has(move.to)
          if (isCapture) {
            return (
              <circle
                key={`legal-${move.to}`}
                cx={cx}
                cy={cy}
                r={21}
                fill="none"
                stroke="#A855F7"
                strokeWidth="3"
                opacity="0.88"
                pointerEvents="none"
              />
            )
          }
          return (
            <circle
              key={`legal-${move.to}`}
              cx={cx}
              cy={cy}
              r={7.5}
              fill="#A855F7"
              opacity="0.85"
              pointerEvents="none"
            />
          )
        })}

        {/* Hint Move Subtle Arrow */}
        {hintArrowCoords && (
          <line
            x1={hintArrowCoords.x1}
            y1={hintArrowCoords.y1}
            x2={hintArrowCoords.x2}
            y2={hintArrowCoords.y2}
            stroke="#C084FC"
            strokeWidth="3.2"
            strokeOpacity="0.72"
            strokeLinecap="round"
            markerEnd="url(#dlab-chess-hint-arrow)"
            pointerEvents="none"
          />
        )}

        {/* Stationary Pieces */}
        {pieces.map((piece) => {
          if (draggedSquare === piece.square) return null
          const { col, row } = squareToGrid(piece.square, orientation)
          const x = col * SQUARE_SIZE + 2.5
          const y = row * SQUARE_SIZE + 2.5
          return (
            <g
              key={`${piece.square}-${piece.color}${piece.type}`}
              transform={`translate(${x}, ${y})`}
              pointerEvents="none"
            >
              {renderStauntonPieceGlyph(piece.type, piece.color)}
            </g>
          )
        })}

        {/* Dragged Piece Ghost */}
        {dragState?.isDragging && (
          <g
            transform={`translate(${dragState.svgX - 22.5}, ${dragState.svgY - 22.5}) scale(1.06)`}
            pointerEvents="none"
          >
            {renderStauntonPieceGlyph(dragState.piece.type, dragState.piece.color)}
          </g>
        )}
      </svg>

      {/* Inline Promotion Chooser Overlay */}
      {pendingPromo && (
        <div className="dlab-chess-promo-backdrop" role="dialog" aria-label="Choose promotion piece">
          <div className="dlab-chess-promo-card">
            <span className="dlab-chess-promo-label">Promote Pawn</span>
            <div className="dlab-chess-promo-row">
              {PROMOTION_OPTIONS.map((promoPiece) => (
                <button
                  key={promoPiece}
                  type="button"
                  className="dlab-chess-promo-btn"
                  aria-label={`Promote to ${promoPiece.toUpperCase()}`}
                  onClick={() => handlePromotionChoice(promoPiece)}
                >
                  <svg viewBox="0 0 45 45" width="38" height="38" aria-hidden="true">
                    {renderStauntonPieceGlyph(promoPiece, pendingPromo.color)}
                  </svg>
                  <span>{promoPiece.toUpperCase()}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="dlab-chess-btn is-ghost dlab-chess-promo-cancel"
              onClick={() => setPendingPromo(null)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
