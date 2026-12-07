export type RouteId =
  | 'home'
  | 'learning'
  | 'tasks'
  | 'notes'
  | 'habits'
  | 'projects'
  | 'finances'
  | 'typing'

export interface RouteDef {
  id: RouteId
  label: string
  wip: boolean
  /** Short description shown on the WIP placeholder. */
  description: string
}

export const ROUTES: RouteDef[] = [
  { id: 'home', label: 'Home', wip: false, description: 'Daily command dashboard.' },
  {
    id: 'learning',
    label: 'Learning',
    wip: false,
    description:
      'Math for Machine Learning & IOAI prep — visual intuition, interactive coordinate labs, Colab notebooks, and reveal-after-attempt solutions.',
  },
  {
    id: 'tasks',
    label: 'Tasks',
    wip: true,
    description: 'Full task manager and backlog beyond the dashboard daily list.',
  },
  {
    id: 'notes',
    label: 'Notes',
    wip: true,
    description: 'Markdown knowledge base with inbox, categories, and filterable index.',
  },
  {
    id: 'habits',
    label: 'Habits',
    wip: true,
    description: 'Longitudinal habit history, adherence streaks, and weekly reviews.',
  },
  {
    id: 'projects',
    label: 'Projects',
    wip: true,
    description: 'Long-running engineering and study projects with milestones and linked tasks.',
  },
  {
    id: 'finances',
    label: 'Finances',
    wip: true,
    description: 'Detailed income & expense ledger, categories, and monthly summaries.',
  },
  {
    id: 'typing',
    label: 'Typing',
    wip: true,
    description: 'Keyboard cadence practice with speed and accuracy telemetry.',
  },
]

export function isRouteId(value: string): value is RouteId {
  return ROUTES.some((r) => r.id === value)
}
