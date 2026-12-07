import { useMemo, useState, type FormEvent } from 'react'
import { getSupabaseClient } from '../lib/supabase'
import { CornerTicks } from './Card'

interface ColumnSpec {
  cx: number
  topY: number
  bottomY: number
  shaftHalfW: number
  capHalfW: number
  baseHalfW: number
  flutes: number
}

const COLUMNS: ColumnSpec[] = [
  { cx: 102, topY: 16, bottomY: 534, shaftHalfW: 25, capHalfW: 44, baseHalfW: 40, flutes: 7 },
  { cx: 252, topY: 94, bottomY: 522, shaftHalfW: 20, capHalfW: 36, baseHalfW: 33, flutes: 6 },
  { cx: 396, topY: 6, bottomY: 542, shaftHalfW: 28, capHalfW: 48, baseHalfW: 44, flutes: 8 },
]

const BAYER_4X4 = [
  [0 / 16, 8 / 16, 2 / 16, 10 / 16],
  [12 / 16, 4 / 16, 14 / 16, 6 / 16],
  [3 / 16, 11 / 16, 1 / 16, 9 / 16],
  [15 / 16, 7 / 16, 13 / 16, 5 / 16],
] as const

function clamp01(v: number): number {
  if (v < 0) return 0
  if (v > 1) return 1
  return v
}

function hash2d(x: number, y: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453
  return s - Math.floor(s)
}

function sampleColumnIntensity(col: ColumnSpec, x: number, y: number): number {
  if (y < col.topY || y > col.bottomY + 12) return 0

  const capH = col.shaftHalfW * 2.25
  const baseH = col.shaftHalfW * 1.45
  const capEnd = col.topY + capH
  const baseStart = col.bottomY - baseH

  // Ground plinth scatter right below the column base
  if (y > col.bottomY) {
    const gt = (y - col.bottomY) / 12
    const spread = col.baseHalfW * (1.16 + gt * 0.25)
    const dx = Math.abs(x - col.cx)
    if (dx > spread) return 0
    const nx = (x - col.cx) / spread
    const fade = (1 - gt) * Math.max(0.1, 0.7 - nx * 0.45)
    return clamp01(fade * (0.45 + 0.55 * hash2d(x, y)))
  }

  let hw = col.shaftHalfW
  let zone: 'cap' | 'shaft' | 'base' = 'shaft'
  let zt = 0

  if (y <= capEnd) {
    zone = 'cap'
    zt = (y - col.topY) / capH
    if (zt < 0.16) {
      hw = col.capHalfW * 0.96
    } else if (zt < 0.86) {
      const ft = (zt - 0.16) / 0.7
      const flare = Math.pow(1 - ft, 1.35)
      const lobe = Math.sin(ft * Math.PI * 4) * 2.4
      hw = col.shaftHalfW * 1.04 + (col.capHalfW - col.shaftHalfW * 1.04) * flare + lobe
    } else {
      const rt = (zt - 0.86) / 0.14
      hw = col.shaftHalfW * (1.08 + 0.12 * Math.sin(rt * Math.PI))
    }
  } else if (y >= baseStart) {
    zone = 'base'
    zt = (y - baseStart) / baseH
    if (zt < 0.22) {
      hw = col.shaftHalfW * (1.06 + 0.16 * Math.sin((zt / 0.22) * Math.PI))
    } else if (zt < 0.56) {
      const mt = (zt - 0.22) / 0.34
      hw = col.shaftHalfW * (1.14 + 0.24 * mt + 0.08 * Math.sin(mt * Math.PI * 2))
    } else {
      hw = col.baseHalfW
    }
  } else {
    const st = (y - capEnd) / (baseStart - capEnd)
    hw = col.shaftHalfW * (0.93 + 0.07 * Math.sin(st * Math.PI * 0.65))
  }

  const dx = x - col.cx
  if (Math.abs(dx) > hw) return 0

  const nx = dx / hw
  const leftLit = Math.exp(-Math.pow((nx + 0.72) / 0.36, 2)) * 0.78
  const bodyFalloff = clamp01(0.74 - nx * 0.64)

  if (zone === 'cap') {
    const foliage =
      0.5 +
      0.5 *
        Math.sin(dx * 0.38 + zt * 14) *
        Math.cos(dx * 0.22 - zt * 10)
    const abacusBand = zt < 0.16 ? 0.24 : 0
    const ringBand = zt > 0.86 ? 0.22 : 0
    const raw = (leftLit * 0.72 + foliage * 0.42 + abacusBand + ringBand) * bodyFalloff
    return clamp01(raw + (hash2d(x, y) - 0.5) * 0.12)
  }

  if (zone === 'base') {
    const molding = 0.2 * Math.sin(zt * Math.PI * 5)
    const plinthEdge = zt > 0.58 && zt < 0.64 ? 0.25 : 0
    const raw = (leftLit * 0.76 + 0.32 + molding + plinthEdge) * bodyFalloff
    return clamp01(raw + (hash2d(x, y) - 0.5) * 0.08)
  }

  // Fluted shaft: crisp vertical ridges with dark grooves
  const flutePhase = nx * col.flutes * Math.PI
  const fluteWave = Math.cos(flutePhase)
  const fluteHighlight = fluteWave > 0 ? Math.pow(fluteWave, 0.75) * 0.56 : fluteWave * 0.18
  const raw = (leftLit * 0.7 + 0.26 + fluteHighlight) * bodyFalloff
  return clamp01(raw)
}

interface DitheredColumnsData {
  brightPath: string
  midPath: string
  faintPath: string
}

function buildDitheredColumns(): DitheredColumnsData {
  const width = 480
  const height = 560
  const step = 3
  const dotSize = 1.65

  const bright: string[] = []
  const mid: string[] = []
  const faint: string[] = []

  for (let gy = 0, y = 2; y < height; gy++, y += step) {
    const row = BAYER_4X4[gy & 3]!
    for (let gx = 0, x = 2; x < width; gx++, x += step) {
      let lum = 0
      for (let i = 0; i < COLUMNS.length; i++) {
        const s = sampleColumnIntensity(COLUMNS[i]!, x, y)
        if (s > lum) lum = s
      }
      if (lum <= 0.05) continue

      const threshold = row[gx & 3]! * 0.88 + 0.08
      if (lum <= threshold) continue

      const cmd = `M${x} ${y}h${dotSize}v${dotSize}h-${dotSize}z`
      if (lum > 0.66) {
        bright.push(cmd)
      } else if (lum > 0.38) {
        mid.push(cmd)
      } else {
        faint.push(cmd)
      }
    }
  }

  return {
    brightPath: bright.join(''),
    midPath: mid.join(''),
    faintPath: faint.join(''),
  }
}

/** Private login gate for Cloud mode, modeled after architectural dithered plates. */
export function AuthGate() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const columns = useMemo(() => buildDitheredColumns(), [])

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (submitting) return

    const supabase = getSupabaseClient()
    if (!supabase) {
      setError('Cloud authentication client is unavailable.')
      return
    }

    setError(null)
    setSubmitting(true)
    try {
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      })
      if (authError) {
        setError(authError.message || 'Invalid email or password.')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="auth-gate">
      <div className="auth-gate__frame reticle">
        <CornerTicks />

        <section className="auth-gate__form-pane" aria-label="Private workspace sign in">
          <div className="auth-gate__form-box">
            <div className="auth-gate__brand">
              <svg
                className="auth-gate__logo"
                viewBox="0 0 36 36"
                width="36"
                height="36"
                aria-hidden="true"
              >
                <circle cx="18" cy="18" r="13" fill="none" stroke="currentColor" strokeWidth="2.4" />
                <path
                  d="M 6.5 23.5 Q 17.5 11.5 29.5 13"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              </svg>
              <p className="auth-gate__eyebrow">PRIVATE WORKSPACE // DAILY OS</p>
            </div>

            <form className="auth-gate__form" onSubmit={(e) => void handleSubmit(e)}>
              <div className="auth-gate__field">
                <label className="auth-gate__label" htmlFor="auth-email">
                  Email
                </label>
                <div className="auth-gate__input-wrap">
                  <svg className="auth-gate__field-icon" viewBox="0 0 16 16" aria-hidden="true">
                    <rect
                      x="1.5"
                      y="3"
                      width="13"
                      height="10"
                      rx="1"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.2"
                    />
                    <path
                      d="M2 4l6 4.5L14 4"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.2"
                    />
                  </svg>
                  <input
                    id="auth-email"
                    className="auth-gate__input"
                    type="email"
                    autoComplete="email"
                    placeholder="angel@dailyos.app"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={submitting}
                    required
                  />
                </div>
              </div>

              <div className="auth-gate__field">
                <label className="auth-gate__label" htmlFor="auth-password">
                  Password
                </label>
                <div className="auth-gate__input-wrap">
                  <svg className="auth-gate__field-icon" viewBox="0 0 16 16" aria-hidden="true">
                    <circle
                      cx="5.5"
                      cy="10"
                      r="2.8"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.2"
                    />
                    <path
                      d="M7.6 8.2L13.5 2.5M11.5 4.5l1.6 1.6M9.8 6.2l1.4 1.4"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.2"
                    />
                  </svg>
                  <input
                    id="auth-password"
                    className="auth-gate__input"
                    type="password"
                    autoComplete="current-password"
                    placeholder="Your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={submitting}
                    required
                  />
                </div>
              </div>

              {error && (
                <p className="auth-gate__error" role="alert">
                  {error}
                </p>
              )}

              <button className="auth-gate__submit" type="submit" disabled={submitting}>
                {submitting ? 'Signing in…' : 'Sign In'}
              </button>
            </form>
          </div>
        </section>

        <aside className="auth-gate__art-pane" aria-hidden="true">
          <svg
            className="auth-gate__columns-svg"
            viewBox="0 0 480 560"
            preserveAspectRatio="xMidYMax slice"
          >
            <path d={columns.faintPath} fill="#4e5652" />
            <path d={columns.midPath} fill="#7d8681" />
            <path d={columns.brightPath} fill="#ecefed" />
          </svg>
        </aside>
      </div>
    </div>
  )
}
