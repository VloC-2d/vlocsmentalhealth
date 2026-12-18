export type ChessPuzzleTheme = 'pin' | 'fork' | 'double_attack' | 'mate' | 'endgame'

export interface CuratedChessPuzzle {
  id: string
  fen: string
  moves: string[]
  rating: number
  theme: ChessPuzzleTheme
  title: string
}
