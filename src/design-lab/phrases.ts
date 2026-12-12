export const EGO_PHRASES: readonly string[] = [
  'Build what others only bookmark.',
  'Quiet rooms build louder futures.',
  'Master the math. Own the room.',
  'No noise. Just output.',
  "Outwork yesterday's version of you.",
  'What will you create?',
  'Rare discipline produces rare results.',
  'Think deeper. Ship sharper.',
]

export function pickRandomPhrase(exclude?: string): string {
  if (EGO_PHRASES.length === 0) return 'What will you create?'
  const candidates = exclude ? EGO_PHRASES.filter((p) => p !== exclude) : [...EGO_PHRASES]
  const pool = candidates.length > 0 ? candidates : EGO_PHRASES
  const index = Math.floor(Math.random() * pool.length)
  return pool[index] ?? EGO_PHRASES[0]!
}
