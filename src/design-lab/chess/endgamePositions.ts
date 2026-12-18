export type EndgameWinCondition = 'checkmate' | 'promote_or_mate' | 'hold_12_moves'

export interface EndgameScenario {
  id: 'kq_vs_k' | 'kr_vs_k' | 'pawn_opposition' | 'lucena' | 'philidor'
  title: string
  subtitle: string
  fen: string
  playerColor: 'w' | 'b'
  winCondition: EndgameWinCondition
  goalLabel: string
}

export const ENDGAME_POSITIONS: readonly EndgameScenario[] = [
  {
    id: 'kq_vs_k',
    title: 'Queen & King vs King',
    subtitle: 'Box the lone king toward an edge and deliver mate without allowing stalemate.',
    fen: '8/8/8/4k3/8/8/3Q4/4K3 w - - 0 1',
    playerColor: 'w',
    winCondition: 'checkmate',
    goalLabel: 'Deliver checkmate',
  },
  {
    id: 'kr_vs_k',
    title: 'Rook & King vs King',
    subtitle: 'Restrict the enemy king rank by rank and use opposition to force mate.',
    fen: '8/8/8/4k3/8/8/R7/4K3 w - - 0 1',
    playerColor: 'w',
    winCondition: 'checkmate',
    goalLabel: 'Deliver checkmate',
  },
  {
    id: 'pawn_opposition',
    title: 'King & Pawn Opposition',
    subtitle: 'Claim the key squares in front of your pawn and convert it to a queen.',
    fen: '4k3/8/8/8/4K3/4P3/8/8 w - - 0 1',
    playerColor: 'w',
    winCondition: 'promote_or_mate',
    goalLabel: 'Promote pawn or checkmate',
  },
  {
    id: 'lucena',
    title: 'Lucena Position',
    subtitle: 'Build a 4th-rank rook bridge to shield your king from side and rear checks.',
    fen: '4K3/4P1k1/8/8/8/8/r7/2R5 w - - 0 1',
    playerColor: 'w',
    winCondition: 'promote_or_mate',
    goalLabel: 'Build the bridge & promote',
  },
  {
    id: 'philidor',
    title: 'Philidor Defense',
    subtitle: 'Hold the 6th rank until the pawn pushes, then switch behind for perpetual checks.',
    fen: '4k3/8/1r6/3KP3/8/8/8/R7 b - - 0 1',
    playerColor: 'b',
    winCondition: 'hold_12_moves',
    goalLabel: 'Hold 12 moves without losing',
  },
] as const
