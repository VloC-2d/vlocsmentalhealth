import type {
  PauExercise,
  PauExercisePart,
  PauLabPreset,
  PauSubjectKey,
} from '../../types'

const PAU_SUBJECT_ACADEMIC_SLUG: Record<PauSubjectKey, string> = {
  physics: 'physics',
  drawing: 'technical-drawing-ii',
  math: 'mathematics-ii',
  philosophy: 'history-of-philosophy',
  history: 'history-of-spain',
  spanish: 'spanish-language-ii',
  english: 'english-ii',
  cs: 'computer-science-digitalization',
}

const SUBJECT_ALIAS_MAP: Record<string, PauSubjectKey> = {
  // Raw keys
  physics: 'physics',
  drawing: 'drawing',
  math: 'math',
  philosophy: 'philosophy',
  history: 'history',
  spanish: 'spanish',
  english: 'english',
  cs: 'cs',

  // AcademicSubject slugs
  'technical-drawing-ii': 'drawing',
  'mathematics-ii': 'math',
  'history-of-philosophy': 'philosophy',
  'history-of-spain': 'history',
  'spanish-language-ii': 'spanish',
  'english-ii': 'english',
  'computer-science-digitalization': 'cs',

  // Display names (Spanish & English, normalized lowercase without diacritics)
  fisica: 'physics',
  'fisica ii': 'physics',
  'dibujo tecnico': 'drawing',
  'dibujo tecnico ii': 'drawing',
  'technical drawing': 'drawing',
  'technical drawing ii': 'drawing',
  matematicas: 'math',
  'matematicas ii': 'math',
  mathematics: 'math',
  'mathematics ii': 'math',
  filosofia: 'philosophy',
  'historia de la filosofia': 'philosophy',
  'history of philosophy': 'philosophy',
  'historia de espana': 'history',
  'history of spain': 'history',
  lengua: 'spanish',
  'lengua castellana': 'spanish',
  'lengua castellana ii': 'spanish',
  'lengua castellana y literatura': 'spanish',
  'lengua castellana y literatura ii': 'spanish',
  'spanish language': 'spanish',
  'spanish language ii': 'spanish',
  ingles: 'english',
  'ingles ii': 'english',
  'english ii': 'english',
  informatica: 'cs',
  'informatica y digitalizacion': 'cs',
  'computer science': 'cs',
  'computer science & digitalization': 'cs',
  'computer science and digitalization': 'cs',
}

function normalizeSubjectToken(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
}

/**
 * Resolves a PAU subject key from display names, AcademicSubject slugs, or raw keys.
 */
export function resolvePauSubjectKey(nameOrSlug: string): PauSubjectKey | null {
  if (typeof nameOrSlug !== 'string') return null
  const normalized = normalizeSubjectToken(nameOrSlug)
  if (!normalized) return null
  return SUBJECT_ALIAS_MAP[normalized] ?? null
}

/**
 * Maps a PauSubjectKey to its canonical AcademicSubject.slug.
 */
export function pauSubjectToAcademicSlug(key: PauSubjectKey): string {
  return PAU_SUBJECT_ACADEMIC_SLUG[key]
}

/**
 * Returns true when the subject has an interactive Lab tab in the PAU workspace.
 */
export function hasLabTab(key: PauSubjectKey): boolean {
  return key === 'physics' || key === 'drawing'
}

function isEscaped(src: string, index: number): boolean {
  let backslashes = 0
  let i = index - 1
  while (i >= 0 && src[i] === '\\') {
    backslashes += 1
    i -= 1
  }
  return backslashes % 2 === 1
}

function findClosingDelimiter(src: string, startIndex: number, closeSeq: string): number {
  let i = startIndex
  while (i <= src.length - closeSeq.length) {
    if (src.startsWith(closeSeq, i) && !isEscaped(src, i)) {
      return i
    }
    i += 1
  }
  return -1
}

/**
 * Safely converts \(...\) to $...$ and \[...\] to $$...$$ outside backtick code spans
 * so MathText renders all LaTeX expressions cleanly.
 */
export function normalizeLatexDelimiters(raw: string): string {
  if (!raw) return ''
  let out = ''
  let i = 0
  const len = raw.length

  while (i < len) {
    const ch = raw[i]

    // Preserve backtick code spans (`...` or ```...```) verbatim
    if (ch === '`' && !isEscaped(raw, i)) {
      let ticks = 0
      while (i + ticks < len && raw[i + ticks] === '`') ticks += 1
      const fence = '`'.repeat(ticks)
      const closeIdx = raw.indexOf(fence, i + ticks)
      if (closeIdx !== -1 && raw[closeIdx + ticks] !== '`') {
        const end = closeIdx + ticks
        out += raw.slice(i, end)
        i = end
        continue
      }
      out += fence
      i += ticks
      continue
    }

    // Preserve literal <code>...</code> spans verbatim
    if (ch === '<' && raw.slice(i, i + 6).toLowerCase() === '<code>') {
      const closeIdx = raw.toLowerCase().indexOf('</code>', i + 6)
      if (closeIdx !== -1) {
        const end = closeIdx + 7
        out += raw.slice(i, end)
        i = end
        continue
      }
    }

    // Convert display math \[ ... \] -> $$...$$
    if (ch === '\\' && raw[i + 1] === '[' && !isEscaped(raw, i)) {
      const closeIdx = findClosingDelimiter(raw, i + 2, '\\]')
      if (closeIdx !== -1) {
        const inner = raw.slice(i + 2, closeIdx).trim()
        if (inner.length > 0) {
          out += `$$${inner}$$`
          i = closeIdx + 2
          continue
        }
      }
    }

    // Convert inline math \( ... \) -> $...$
    if (ch === '\\' && raw[i + 1] === '(' && !isEscaped(raw, i)) {
      const closeIdx = findClosingDelimiter(raw, i + 2, '\\)')
      if (closeIdx !== -1) {
        const inner = raw.slice(i + 2, closeIdx).trim()
        if (inner.length > 0) {
          out += `$${inner}$`
          i = closeIdx + 2
          continue
        }
      }
    }

    out += ch
    i += 1
  }

  return out
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function parseLabPreset(
  rawPreset: unknown,
  labelPrefix: string,
): { ok: true; value: PauLabPreset | null } | { ok: false; error: string } {
  if (rawPreset === undefined || rawPreset === null) {
    return { ok: true, value: null }
  }
  if (!isPlainObject(rawPreset)) {
    return { ok: false, error: `${labelPrefix}: "labPreset" must be an object or null.` }
  }
  if (typeof rawPreset.module !== 'string' || !rawPreset.module.trim()) {
    return { ok: false, error: `${labelPrefix}: "labPreset.module" must be a non-empty string.` }
  }
  if (rawPreset.params !== undefined && !isPlainObject(rawPreset.params)) {
    return { ok: false, error: `${labelPrefix}: "labPreset.params" must be an object.` }
  }

  const sanitizedParams: Record<string, number | string | boolean> = {}
  const rawParams = isPlainObject(rawPreset.params) ? rawPreset.params : {}
  for (const [k, v] of Object.entries(rawParams)) {
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) {
        return {
          ok: false,
          error: `${labelPrefix}: "labPreset.params.${k}" must be a finite number.`,
        }
      }
      sanitizedParams[k] = v
    } else if (typeof v === 'string' || typeof v === 'boolean') {
      sanitizedParams[k] = v
    } else {
      return {
        ok: false,
        error: `${labelPrefix}: "labPreset.params.${k}" must be a number, string, or boolean.`,
      }
    }
  }

  return {
    ok: true,
    value: {
      module: rawPreset.module.trim(),
      params: sanitizedParams,
    },
  }
}

/**
 * Parses and strictly validates a JSON import payload (single object or array) into PauExercise[].
 */
export function parseAndValidatePauImport(
  rawJson: string,
  fallbackSubject: PauSubjectKey,
): { ok: true; exercises: PauExercise[] } | { ok: false; error: string } {
  const trimmed = rawJson.trim()
  if (!trimmed) {
    return { ok: false, error: 'JSON input is empty.' }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return { ok: false, error: `Invalid JSON syntax: ${msg}` }
  }

  const items: unknown[] = Array.isArray(parsed) ? parsed : [parsed]
  if (items.length === 0) {
    return { ok: false, error: 'JSON array contains no exercises.' }
  }

  const nowIso = new Date().toISOString()
  const exercises: PauExercise[] = []

  for (let idx = 0; idx < items.length; idx += 1) {
    const raw = items[idx]
    const labelPrefix = `Exercise #${idx + 1}`

    if (!isPlainObject(raw)) {
      return { ok: false, error: `${labelPrefix} must be a JSON object.` }
    }

    if (typeof raw.statementLatex !== 'string' || !raw.statementLatex.trim()) {
      return {
        ok: false,
        error: `${labelPrefix}: missing or empty "statementLatex" string.`,
      }
    }

    if (!Array.isArray(raw.parts) || raw.parts.length === 0) {
      return {
        ok: false,
        error: `${labelPrefix}: "parts" must be a non-empty array.`,
      }
    }

    const parts: PauExercisePart[] = []
    for (let pIdx = 0; pIdx < raw.parts.length; pIdx += 1) {
      const rawPart = raw.parts[pIdx]
      const partPrefix = `${labelPrefix} part #${pIdx + 1}`
      if (!isPlainObject(rawPart)) {
        return { ok: false, error: `${partPrefix} must be an object.` }
      }
      if (typeof rawPart.label !== 'string' || !rawPart.label.trim()) {
        return { ok: false, error: `${partPrefix}: missing or empty "label".` }
      }
      if (
        typeof rawPart.points !== 'number' ||
        !Number.isFinite(rawPart.points) ||
        rawPart.points < 0
      ) {
        return {
          ok: false,
          error: `${partPrefix}: "points" must be a finite number >= 0.`,
        }
      }
      if (typeof rawPart.textLatex !== 'string' || !rawPart.textLatex.trim()) {
        return { ok: false, error: `${partPrefix}: missing or empty "textLatex".` }
      }
      parts.push({
        label: rawPart.label.trim(),
        points: rawPart.points,
        textLatex: normalizeLatexDelimiters(rawPart.textLatex.trim()),
      })
    }

    if (typeof raw.solutionLatex !== 'string' || !raw.solutionLatex.trim()) {
      return {
        ok: false,
        error: `${labelPrefix}: missing or empty "solutionLatex" string.`,
      }
    }

    const labPresetRes = parseLabPreset(raw.labPreset, labelPrefix)
    if (!labPresetRes.ok) {
      return labPresetRes
    }

    const subject =
      typeof raw.subject === 'string'
        ? (resolvePauSubjectKey(raw.subject) ?? fallbackSubject)
        : fallbackSubject

    const id =
      typeof raw.id === 'string' && raw.id.trim().length > 0
        ? raw.id.trim()
        : `pau-${Date.now().toString(36)}-${idx + 1}-${Math.random().toString(36).slice(2, 6)}`

    const block =
      typeof raw.block === 'string' && raw.block.trim().length > 0
        ? raw.block.trim()
        : 'General'

    const year =
      typeof raw.year === 'string' && raw.year.trim().length > 0 ? raw.year.trim() : undefined

    const linkedExamId =
      typeof raw.linkedExamId === 'string' && raw.linkedExamId.trim().length > 0
        ? raw.linkedExamId.trim()
        : null

    const rubricNotes =
      typeof raw.rubricNotes === 'string' && raw.rubricNotes.trim().length > 0
        ? normalizeLatexDelimiters(raw.rubricNotes.trim())
        : undefined

    exercises.push({
      id,
      subject,
      block,
      ...(year ? { year } : {}),
      linkedExamId,
      statementLatex: normalizeLatexDelimiters(raw.statementLatex.trim()),
      parts,
      solutionLatex: normalizeLatexDelimiters(raw.solutionLatex.trim()),
      ...(rubricNotes ? { rubricNotes } : {}),
      labPreset: labPresetRes.value,
      status: 'pending',
      elapsedSeconds: 0,
      completedAt: null,
      creditedExamId: null,
      creditedMinutes: 0,
      createdAt: nowIso,
    })
  }

  return { ok: true, exercises }
}

const SAMPLE_LORENTZ_EXERCISE = {
  id: 'fis-2025-jun-b2-1',
  subject: 'physics',
  block: 'Bloque 2 — Campo Electromagnético',
  year: '2025 Junio PAU Canarias',
  linkedExamId: null,
  statementLatex:
    'Un electrón ($q = -1.602 \\times 10^{-19}\\,\\text{C}$, $m_e = 9.109 \\times 10^{-31}\\,\\text{kg}$) parte del reposo y es acelerado mediante una diferencia de potencial $\\Delta V = 1500\\,\\text{V}$. A continuación penetra perpendicularmente ($\\theta = 90^\\circ$) en una región con campo magnético uniforme $B = 0.02\\,\\text{T}$.',
  parts: [
    {
      label: 'a',
      points: 1.0,
      textLatex:
        'Determina la velocidad $v$ con la que el electrón entra en el campo magnético y el módulo de la fuerza magnética $\\vec{F}_m$ que actúa sobre él.',
    },
    {
      label: 'b',
      points: 1.5,
      textLatex:
        'Calcula el radio $R$ y el periodo $T$ de la trayectoria circular descrita por el electrón dentro del campo magnético.',
    },
  ],
  solutionLatex:
    '**Apartado a)** Por conservación de la energía mecánica en el acelerador electrostático:\n$$|q|\\,\\Delta V = \\frac{1}{2} m_e v^2 \\implies v = \\sqrt{\\frac{2 |q|\\,\\Delta V}{m_e}} = \\sqrt{\\frac{2 \\cdot 1.602176634 \\times 10^{-19} \\cdot 1500}{9.1093837015 \\times 10^{-31}}} \\approx 2.297 \\times 10^{7}\\,\\text{m/s}$$\nEl módulo de la fuerza de Lorentz (con $\\sin 90^\\circ = 1$) es:\n$$F_m = |q|\\,v\\,B\\,\\sin 90^\\circ = 1.602176634 \\times 10^{-19} \\cdot 2.297 \\times 10^{7} \\cdot 0.02 \\approx 7.361 \\times 10^{-14}\\,\\text{N}$$\n\n**Apartado b)** La fuerza magnética actúa como fuerza centrípeta ($F_m = m_e v^2 / R$):\n$$R = \\frac{m_e v}{|q|\\,B} \\approx 6.530 \\times 10^{-3}\\,\\text{m} = 6.53\\,\\text{mm}$$\nEl periodo del movimiento circular uniforme es:\n$$T = \\frac{2\\pi R}{v} = \\frac{2\\pi m_e}{|q|\\,B} \\approx 1.786 \\times 10^{-9}\\,\\text{s} = 1.79\\,\\text{ns}$$',
  rubricNotes:
    '0.5 pt por planteamiento energético correcto y valor de $v$; 0.5 pt por fuerza magnética con unidades SI; 0.75 pt por radio $R$; 0.75 pt por periodo $T$.',
  labPreset: {
    module: 'lorentz',
    params: {
      deltaV: 1500,
      B: 0.02,
      angleDeg: 90,
      particle: 'electron',
    },
  },
}

/** Sample PAU JSON string for the Import modal's "Load Sample Lorentz JSON" action. */
export const SAMPLE_LORENTZ_PAU_JSON: string = JSON.stringify(SAMPLE_LORENTZ_EXERCISE, null, 2)
