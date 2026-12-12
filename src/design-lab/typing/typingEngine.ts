// Typing practice engine — keybr-style progressive, weakness-weighted text generation.
import type { TypingKeyStat } from '../../types'

export const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('')

/** Progressive key introduction groups (cumulative), ordered by common letters first. */
export const KEY_GROUPS: ReadonlyArray<readonly string[]> = [
  ['e', 't', 'a', 'o', 'i', 'n'],
  ['s', 'r', 'h', 'd'],
  ['l', 'u', 'c', 'm'],
  ['f', 'w', 'g', 'y'],
  ['p', 'b', 'v', 'k'],
  ['j', 'x', 'q', 'z'],
]

/** Common English words used to build real-word practice text. */
export const WORD_LIST: readonly string[] = [
  'ten', 'ton', 'tan', 'tin', 'toe', 'eat', 'ate', 'ant', 'not', 'net', 'into', 'note', 'tone',
  'nation', 'notion', 'intention', 'attention', 'one', 'ion', 'inn', 'nine', 'none', 'tent',
  'tenant', 'attain', 'innate', 'neon', 'onto', 'tint', 'teen', 'neat', 'toe', 'tonne', 'tie',
  'tie', 'toe', 'oat', 'oat', 'toe', 'net', 'net', 'tin', 'tin', 'tan', 'tan', 'ten', 'ten',
  'heat', 'hand', 'hard', 'start', 'heart', 'near', 'hear', 'here', 'there', 'these', 'those',
  'other', 'rather', 'stand', 'state', 'side', 'idea', 'inside', 'instead', 'read', 'ready',
  'dress', 'address', 'season', 'reason', 'station', 'rain', 'train', 'treat', 'trade', 'date',
  'dear', 'red', 'rest', 'test', 'best', 'nest', 'sent', 'tend', 'trend', 'end', 'send', 'need',
  'seed', 'deed', 'dear', 'dare', 'share', 'shore', 'store', 'story', 'sort', 'short', 'horse',
  'house', 'sound', 'round', 'found', 'around', 'ground', 'count', 'country', 'course', 'source',
  'resource', 'out', 'our', 'hour', 'four', 'your', 'you', 'young', 'touch', 'much', 'such',
  'church', 'lunch', 'lunch', 'chance', 'change', 'charge', 'large', 'range', 'strange', 'orange',
  'once', 'since', 'science', 'silence', 'sense', 'tense', 'else', 'also', 'always', 'almost',
  'alone', 'along', 'long', 'song', 'strong', 'wrong', 'among', 'morning', 'evening', 'coming',
  'going', 'doing', 'being', 'seeing', 'feeling', 'looking', 'taking', 'making', 'giving',
  'living', 'moving', 'using', 'asking', 'trying', 'playing', 'working', 'learning', 'reading',
  'writing', 'meeting', 'morning', 'nothing', 'something', 'anything', 'everything', 'thing',
  'think', 'thank', 'thanks', 'bank', 'blank', 'black', 'block', 'clock', 'close', 'clothes',
  'clear', 'clean', 'class', 'glass', 'grass', 'great', 'green', 'group', 'grow', 'grew',
  'ground', 'brown', 'down', 'town', 'known', 'know', 'now', 'how', 'show', 'low', 'slow',
  'flow', 'follow', 'yellow', 'window', 'world', 'word', 'work', 'worth', 'worse', 'warm',
  'water', 'watch', 'war', 'way', 'away', 'always', 'day', 'today', 'play', 'stay', 'say',
  'said', 'pay', 'paid', 'may', 'maybe', 'main', 'rain', 'again', 'against', 'game', 'name',
  'same', 'came', 'come', 'some', 'home', 'more', 'most', 'much', 'must', 'just', 'first',
  'last', 'past', 'fast', 'fact', 'face', 'place', 'space', 'page', 'large', 'age', 'ago',
  'go', 'got', 'get', 'give', 'gave', 'have', 'had', 'has', 'make', 'made', 'take', 'took',
  'look', 'book', 'cook', 'good', 'food', 'room', 'soon', 'noon', 'moon', 'door', 'poor',
  'cool', 'school', 'tool', 'fool', 'pool', 'foot', 'put', 'but', 'cut', 'hut', 'nut', 'out',
  'about', 'shout', 'route', 'true', 'blue', 'value', 'use', 'used', 'user', 'sure', 'pure',
  'cure', 'secure', 'measure', 'pleasure', 'treasure', 'nature', 'future', 'picture', 'culture',
  'structure', 'feature', 'creature', 'teacher', 'reach', 'each', 'beach', 'teach', 'speak',
  'break', 'great', 'ready', 'already', 'head', 'dead', 'bread', 'spread', 'health', 'wealth',
  'real', 'really', 'deal', 'meal', 'mean', 'means', 'clean', 'leave', 'please', 'release',
  'easy', 'east', 'least', 'beast', 'feast', 'sea', 'see', 'seen', 'seem', 'seed', 'seek',
  'keep', 'deep', 'sleep', 'sheep', 'week', 'weak', 'peak', 'speak', 'leak', 'team', 'term',
  'turn', 'burn', 'run', 'sun', 'fun', 'gun', 'under', 'over', 'never', 'ever', 'every',
  'very', 'even', 'seven', 'eleven', 'level', 'ever', 'river', 'water', 'later', 'after',
  'other', 'another', 'mother', 'father', 'brother', 'sister', 'number', 'member', 'remember',
  'together', 'weather', 'whether', 'better', 'letter', 'matter', 'pattern', 'center', 'enter',
  'under', 'order', 'border', 'corner', 'power', 'tower', 'flower', 'lower', 'answer', 'paper',
  'people', 'simple', 'little', 'middle', 'single', 'possible', 'terrible', 'example', 'sample',
  'table', 'able', 'apple', 'people', 'purple', 'circle', 'article', 'particle', 'vehicle',
  'service', 'office', 'notice', 'practice', 'police', 'machine', 'magic', 'music', 'public',
  'picture', 'future', 'nature', 'figure', 'culture', 'capture', 'secure', 'measure', 'sure',
  'sugar', 'suggest', 'guest', 'guess', 'guide', 'build', 'built', 'field', 'child', 'children',
  'wild', 'mild', 'mind', 'find', 'kind', 'behind', 'blind', 'wind', 'window', 'winter', 'enter',
  'under', 'wonder', 'thunder', 'number', 'member', 'remember', 'september', 'october',
]

/** Deduplicated, lowercase word pool. */
const WORDS: readonly string[] = Array.from(new Set(WORD_LIST.map((w) => w.toLowerCase())))

export const KEYBOARD_ROWS: ReadonlyArray<ReadonlyArray<string>> = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm'],
]

export type Finger =
  | 'L-PINKY'
  | 'L-RING'
  | 'L-MID'
  | 'L-INDEX'
  | 'THUMB'
  | 'R-INDEX'
  | 'R-MID'
  | 'R-RING'
  | 'R-PINKY'

export const FINGER_MAP: Record<string, Finger> = {
  q: 'L-PINKY',
  a: 'L-PINKY',
  z: 'L-PINKY',
  w: 'L-RING',
  s: 'L-RING',
  x: 'L-RING',
  e: 'L-MID',
  d: 'L-MID',
  c: 'L-MID',
  r: 'L-INDEX',
  f: 'L-INDEX',
  v: 'L-INDEX',
  t: 'L-INDEX',
  g: 'L-INDEX',
  b: 'L-INDEX',
  y: 'R-INDEX',
  h: 'R-INDEX',
  n: 'R-INDEX',
  u: 'R-INDEX',
  j: 'R-INDEX',
  m: 'R-INDEX',
  i: 'R-MID',
  k: 'R-MID',
  o: 'R-RING',
  l: 'R-RING',
  p: 'R-PINKY',
  ' ': 'THUMB',
}

/** Rough English letter frequency (relative weights). */
const ENGLISH_FREQ: Record<string, number> = {
  a: 8.2,
  b: 1.5,
  c: 2.8,
  d: 4.3,
  e: 12.7,
  f: 2.2,
  g: 2.0,
  h: 6.1,
  i: 7.0,
  j: 0.15,
  k: 0.77,
  l: 4.0,
  m: 2.4,
  n: 6.7,
  o: 7.5,
  p: 1.9,
  q: 0.1,
  r: 6.0,
  s: 6.3,
  t: 9.1,
  u: 2.8,
  v: 1.0,
  w: 2.4,
  x: 0.15,
  y: 2.0,
  z: 0.08,
}

export function clampStep(step: number): number {
  if (!Number.isFinite(step)) return 0
  return Math.max(0, Math.min(KEY_GROUPS.length - 1, Math.floor(step)))
}

export function unlockedKeys(step: number): string[] {
  const safe = clampStep(step)
  const set = new Set<string>()
  for (let i = 0; i <= safe; i++) {
    for (const ch of KEY_GROUPS[i] ?? []) set.add(ch)
  }
  // Preserve a stable alphabetical order for display.
  return [...set].sort()
}

export function stepLabel(step: number): string {
  const safe = clampStep(step)
  return unlockedKeys(safe).join(' ')
}

function letterWeight(ch: string, keyStats: Record<string, TypingKeyStat>): number {
  const base = Math.max(0.4, ENGLISH_FREQ[ch] ?? 1)
  const stat = keyStats[ch]
  let mult = 1
  if (stat && stat.typed >= 3) {
    const acc = stat.correct / stat.typed
    mult += Math.max(0, 1 - acc) * 3 // bias toward weak keys
  } else {
    mult += 0.6 // encourage sampling unknown keys
  }
  return base * mult
}

function wordWeight(word: string, keyStats: Record<string, TypingKeyStat>): number {
  let sum = 0
  for (const ch of word) sum += letterWeight(ch, keyStats)
  return sum
}

/**
 * Generate a real-word practice target for a session.
 * - `free` uses the full alphabet; otherwise only the unlocked keys for `step`.
 * - Words are filtered to the unlocked letters, then sampled with a bias toward
 *   words containing weak / rarely-typed keys (keybr-style).
 */
export function generateText(options: {
  step: number
  free: boolean
  keyStats: Record<string, TypingKeyStat>
  totalChars: number
}): string {
  const { step, free, keyStats, totalChars } = options
  const allowed = new Set(free ? LETTERS : unlockedKeys(step))

  const candidates = WORDS.filter((word) => {
    for (const ch of word) {
      if (!allowed.has(ch)) return false
    }
    return true
  })
  if (candidates.length === 0) return ''

  const weights = candidates.map((word) => wordWeight(word, keyStats))
  const total = weights.reduce((a, b) => a + b, 0) || 1
  const cumulative: number[] = []
  let acc = 0
  for (const w of weights) {
    acc += w / total
    cumulative.push(acc)
  }

  const pick = (): string => {
    const r = Math.random()
    for (let i = 0; i < cumulative.length; i++) {
      if (r <= (cumulative[i] ?? 1)) return candidates[i] ?? candidates[0]!
    }
    return candidates[candidates.length - 1]!
  }

  let out = ''
  let guard = 0
  while (out.length < totalChars && guard < totalChars * 3) {
    guard += 1
    const word = pick()
    out += out ? ` ${word}` : word
  }
  return out
}

export function fingerForKey(ch: string): Finger | null {
  const key = ch === ' ' ? ' ' : ch.toLowerCase()
  return FINGER_MAP[key] ?? null
}

export function keyAccuracy(stat: TypingKeyStat | undefined): number | null {
  if (!stat || stat.typed <= 0) return null
  return stat.correct / stat.typed
}

/** Consistency (0..1) from inter-keystroke intervals: lower variation => higher. */
export function computeConsistency(times: number[]): number {
  if (times.length < 3) return 0
  const intervals: number[] = []
  for (let i = 1; i < times.length; i++) {
    const delta = (times[i] ?? 0) - (times[i - 1] ?? 0)
    if (delta > 0) intervals.push(delta)
  }
  if (intervals.length < 2) return 0
  const mean = intervals.reduce((a, b) => a + b, 0) / intervals.length
  if (mean <= 0) return 0
  const variance =
    intervals.reduce((a, b) => a + (b - mean) * (b - mean), 0) / intervals.length
  const stdev = Math.sqrt(variance)
  return Math.max(0, Math.min(1, 1 - stdev / mean))
}

export function roundWpm(value: number): number {
  return Math.round(value)
}
