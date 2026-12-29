export type SectionRouteId = 'home' | 'study' | 'planning' | 'personal' | 'practice' | 'stats'

export type LegacyRouteId =
  | 'tasks'
  | 'notes'
  | 'habits'
  | 'projects'
  | 'finances'
  | 'workouts'
  | 'typing'

export type RouteId = SectionRouteId | 'learning' | 'design-lab' | LegacyRouteId

export interface RouteDef {
  id: RouteId
  label: string
  wip: boolean
  /** Short description shown on the WIP placeholder. */
  description: string
}

export const ROUTES: RouteDef[] = [
  { id: 'home', label: 'Home', wip: false, description: 'Daily OS home workspace.' },
  { id: 'study', label: 'Study', wip: false, description: 'IOAI curriculum, classes, and study hub.' },
  { id: 'planning', label: 'Planning', wip: false, description: 'Today tasks, monthly calendar, and timetable.' },
  { id: 'personal', label: 'Personal', wip: false, description: 'Notes, habits, finances, and workouts.' },
  { id: 'practice', label: 'Practice', wip: false, description: 'Technical drills and experiments.' },
  {
    id: 'stats',
    label: 'Stats',
    wip: false,
    description: 'Personal telemetry, weekly quota, anti-burnout, and Interrail vault.',
  },
  {
    id: 'learning',
    label: 'Learning',
    wip: false,
    description:
      'Math for Machine Learning & IOAI prep — visual intuition, interactive coordinate labs, Colab notebooks, and reveal-after-attempt solutions.',
  },
]

const ALL_ROUTE_IDS: ReadonlySet<string> = new Set<RouteId>([
  'home',
  'study',
  'planning',
  'personal',
  'practice',
  'stats',
  'learning',
  'design-lab',
  'tasks',
  'notes',
  'habits',
  'projects',
  'finances',
  'workouts',
  'typing',
])

export function isRouteId(value: string): value is RouteId {
  return ALL_ROUTE_IDS.has(value)
}

export function resolveSectionRoute(route: RouteId): SectionRouteId {
  switch (route) {
    case 'study':
    case 'learning':
      return 'study'
    case 'planning':
    case 'tasks':
      return 'planning'
    case 'personal':
    case 'notes':
    case 'habits':
    case 'finances':
    case 'workouts':
      return 'personal'
    case 'practice':
    case 'projects':
    case 'typing':
      return 'practice'
    case 'stats':
      return 'stats'
    default:
      return 'home'
  }
}

export type StatsSubView =
  | 'hub'
  | 'checkin'
  | 'night'
  | 'physical'
  | 'gym'
  | 'club'
  | 'gam-tree'
  | 'academic'
  | 'ioai'
  | 'library'
  | 'mental'

export interface ParsedAppHash {
  route: RouteId
  lessonId: string | null
  statsSubView: StatsSubView | null
}

/** Parses `window.location.hash` including `#/learning`, `#/learning/<ID>`, and `#/stats/*` deep links. */
export function parseAppHash(rawHash: string): ParsedAppHash {
  const cleaned = rawHash.replace(/^#\/?/, '').replace(/\/+$/, '')
  if (!cleaned) return { route: 'home', lessonId: null, statsSubView: null }

  if (cleaned === 'stats') {
    return { route: 'stats', lessonId: null, statsSubView: 'hub' }
  }

  if (cleaned === 'stats/checkin') {
    return { route: 'stats', lessonId: null, statsSubView: 'checkin' }
  }

  if (cleaned === 'stats/night') {
    return { route: 'stats', lessonId: null, statsSubView: 'night' }
  }

  if (cleaned === 'stats/physical') {
    return { route: 'stats', lessonId: null, statsSubView: 'physical' }
  }

  if (cleaned === 'stats/gym') {
    return { route: 'stats', lessonId: null, statsSubView: 'gym' }
  }

  if (cleaned === 'stats/club') {
    return { route: 'stats', lessonId: null, statsSubView: 'club' }
  }

  if (cleaned === 'stats/gam-tree') {
    return { route: 'stats', lessonId: null, statsSubView: 'gam-tree' }
  }

  if (cleaned === 'stats/academic') {
    return { route: 'stats', lessonId: null, statsSubView: 'academic' }
  }

  if (cleaned === 'stats/ioai') {
    return { route: 'stats', lessonId: null, statsSubView: 'ioai' }
  }

  if (cleaned === 'stats/library') {
    return { route: 'stats', lessonId: null, statsSubView: 'library' }
  }

  if (cleaned === 'stats/mental') {
    return { route: 'stats', lessonId: null, statsSubView: 'mental' }
  }

  if (cleaned === 'learning') {
    return { route: 'learning', lessonId: null, statsSubView: null }
  }

  if (cleaned.startsWith('learning/')) {
    const rawId = cleaned.slice('learning/'.length)
    let decoded = rawId
    try {
      decoded = decodeURIComponent(rawId)
    } catch {
      decoded = rawId
    }
    const trimmed = decoded.trim()
    return { route: 'learning', lessonId: trimmed || null, statsSubView: null }
  }

  return isRouteId(cleaned)
    ? { route: cleaned, lessonId: null, statsSubView: null }
    : { route: 'home', lessonId: null, statsSubView: null }
}
