// Types for the Electronics Learning Course (SPEC 06).
// Stored in `study/electronics-course.json` / Supabase `user_documents` (`electronics-course`).

export type ElectronicsWorldId = 1 | 2 | 3

export type WidgetKind = 'ohm-loop' | 'voltage-divider' | 'led-resistor' | 'series-parallel'

export type ChallengeMechanic = 'color-code' | 'spot-fault' | 'commercial-calc' | 'symbol-pinout'

export type GlossaryCategory = 'Fundamentals' | 'Components' | 'Circuits' | 'Signals & Tools'

export interface GlossaryTerm {
  id: string
  term: string
  symbol?: string
  unit?: string
  category: GlossaryCategory
  definition: string
  analogy: string
}

export interface TheoryCard {
  id: string
  title: string
  /** Supports `[[term-id|label]]` glossary syntax and inline/display KaTeX `$...$`/`$$...$$`. */
  body: string
}

export interface ColorCodeChallenge {
  mechanic: 'color-code'
  id: string
  prompt: string
  mode: 'read' | 'build'
  targetOhms: number
  bands: [string, string, string, string]
  options?: number[]
  explanation: string
}

export interface SpotFaultChallenge {
  mechanic: 'spot-fault'
  id: string
  prompt: string
  scene: 'led-no-resistor' | 'reversed-led' | 'short-circuit' | 'floating-rail'
  faultPartId: string
  parts: Array<{ id: string; label: string }>
  explanation: string
}

export interface CommercialCalcChallenge {
  mechanic: 'commercial-calc'
  id: string
  prompt: string
  formulaLatex?: string
  options: Array<{ id: string; label: string }>
  correctOptionId: string
  explanation: string
}

export interface SymbolPinoutChallenge {
  mechanic: 'symbol-pinout'
  id: string
  prompt: string
  symbol:
    | 'resistor'
    | 'led'
    | 'diode'
    | 'battery'
    | 'switch'
    | 'potentiometer'
    | 'capacitor'
    | 'ground'
  options: Array<{ id: string; label: string }>
  correctOptionId: string
  explanation: string
}

export type MicroChallenge =
  | ColorCodeChallenge
  | SpotFaultChallenge
  | CommercialCalcChallenge
  | SymbolPinoutChallenge

export interface ElectronicsLesson {
  id: string
  unitId: string
  order: number
  title: string
  subtitle: string
  estMinutes: number
  theoryCards: TheoryCard[]
  widget: {
    kind: WidgetKind
    preset?: Record<string, number | string>
  }
  wokwiUrl: string
  challenges: MicroChallenge[]
}

export interface BenchPractice {
  id: string
  unitId: string
  title: string
  summary: string
  requiredItemIds: string[]
  steps: string[]
  safetyChecklist: string[]
  wokwiUrl: string
  schematicKind: 'ohm-switch' | 'pot-divider' | 'multi-led'
}

export interface ElectronicsUnit {
  id: string
  world: ElectronicsWorldId
  order: number
  title: string
  summary: string
  status: 'playable' | 'upcoming'
  lessons: ElectronicsLesson[]
  benchPractice?: BenchPractice
}

export type BoxCategory =
  | 'Base'
  | 'Passives'
  | 'Light & Sound'
  | 'Control & Sensors'
  | 'Boards'

export interface BoxCatalogItem {
  id: string
  name: string
  category: BoxCategory
  spec?: string
}

export interface BenchJournalEntry {
  id: string
  benchId: string
  unitTitle: string
  date: string
  note: string
}

export interface ElectronicsCourseFile {
  completedLessonIds: string[]
  completedBenchIds: string[]
  streak: { count: number; lastDate: string | null }
  ownedItemIds: string[]
  customBoxItems: BoxCatalogItem[]
  journalEntries: BenchJournalEntry[]
  importedUnits: ElectronicsUnit[]
  safetyCheckedByBench: Record<string, string[]>
  itemNotes?: Record<string, string>
  itemQuantities?: Record<string, number>
}
