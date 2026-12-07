import { useEffect, useState } from 'react'
import { fetchMeta, getStorageMode } from '../lib/api'
import { longDate } from '../lib/dates'
import { useNow } from '../lib/useNow'
import { CornerTicks } from './Card'

function greeting(hour: number): string {
  if (hour < 6) return 'Late night focus'
  if (hour < 13) return 'Good morning'
  if (hour < 20) return 'Good afternoon'
  return 'Good evening'
}

/**
 * Loads ~/DailyOS-Data/assets/banner.(png|jpg|gif|webp|avif|svg) in local mode if present;
 * otherwise renders the Field-Guide Hero with dual-tone heading and polar SVG diagram.
 */
export function Banner() {
  const now = useNow(60_000)
  const [hasImage, setHasImage] = useState(false)
  const isCloud = getStorageMode() === 'cloud'

  useEffect(() => {
    let active = true
    fetchMeta()
      .then((m) => {
        if (!active) return
        setHasImage(m.mode !== 'cloud' && Boolean(m.hasBanner))
      })
      .catch(() => {
        if (!active) return
        setHasImage(false)
      })
    return () => {
      active = false
    }
  }, [])

  const dateLabel = longDate.format(now).toUpperCase()

  if (hasImage) {
    return (
      <section className="banner banner--image reticle" aria-label="Workspace banner">
        <CornerTicks />
        <img
          className="banner__img"
          src="/api/banner"
          alt="Workspace banner"
          onError={() => setHasImage(false)}
        />
        <div className="banner__bar">
          <div>
            <p className="hero__eyebrow">[ WORKSPACE // {dateLabel} ]</p>
            <h1 className="hero__title">
              <span>{greeting(now.getHours())}, Angel</span>
              <span className="hero__title-sub">2º Bachillerato · IOAI Preparation</span>
            </h1>
          </div>
          <a className="bracket-link" href="#/learning">
            [ Open Learning Track -&gt; ]
          </a>
        </div>
      </section>
    )
  }

  return (
    <section className="hero reticle" aria-label="Workspace overview">
      <CornerTicks />
      <div className="hero__copy">
        <p className="hero__eyebrow">[ WORKSPACE // {dateLabel} ]</p>
        <h1 className="hero__title">
          <span>{greeting(now.getHours())}, Angel</span>
          <span className="hero__title-sub">2º Bachillerato · IOAI Preparation</span>
        </h1>
        <p className="hero__summary">
          {isCloud
            ? 'Private daily hub and machine learning mathematics workspace. Synced via Supabase Cloud.'
            : 'Local-first daily hub and machine learning mathematics workspace. All state persists directly to disk.'}
        </p>
        <a className="bracket-link" href="#/learning">
          [ Open Learning Track -&gt; ]
        </a>
      </div>

      <div className="hero__diagram" aria-hidden="true">
        <svg viewBox="0 0 320 190" className="hero__svg">
          {/* Subtle coordinate gridlines */}
          <line x1="20" y1="95" x2="300" y2="95" className="svg-hairline" strokeDasharray="2 3" />
          <line x1="160" y1="12" x2="160" y2="178" className="svg-hairline" strokeDasharray="2 3" />

          {/* Dotted angular rays */}
          <line x1="115" y1="95" x2="62" y2="42" className="svg-muted" strokeDasharray="2 3" />
          <line x1="115" y1="95" x2="62" y2="148" className="svg-muted" strokeDasharray="2 3" />
          <line x1="115" y1="95" x2="46" y2="95" className="svg-muted" strokeDasharray="2 3" />
          <line x1="115" y1="95" x2="115" y2="24" className="svg-muted" strokeDasharray="2 3" />
          <line x1="115" y1="95" x2="115" y2="166" className="svg-muted" strokeDasharray="2 3" />

          {/* Twin field-guide polar circles */}
          <circle cx="115" cy="95" r="56" className="svg-ring" />
          <circle cx="215" cy="95" r="56" className="svg-ring" />

          {/* Mineral sage vector arc & chord */}
          <path d="M 115 39 A 56 56 0 0 1 171 95" className="svg-accent" />
          <line x1="115" y1="95" x2="154" y2="55" className="svg-accent" />

          {/* Center crosshair inside right polar ring */}
          <path d="M 211 95 H 219 M 215 91 V 99" className="svg-strong" />

          {/* Anchor square nodes */}
          <rect x="113" y="37" width="4" height="4" className="svg-node" />
          <rect x="113" y="149" width="4" height="4" className="svg-node" />
          <rect x="57" y="93" width="4" height="4" className="svg-node" />
          <rect x="152" y="53" width="4" height="4" className="svg-node-accent" />

          {/* Degree & radius annotations */}
          <text x="115" y="18" textAnchor="middle" className="svg-label">
            270°
          </text>
          <text x="52" y="38" textAnchor="end" className="svg-label">
            225°
          </text>
          <text x="38" y="98" textAnchor="end" className="svg-label">
            180°
          </text>
          <text x="52" y="156" textAnchor="end" className="svg-label">
            135°
          </text>
          <text x="115" y="180" textAnchor="middle" className="svg-label">
            90°
          </text>
          <text x="268" y="38" textAnchor="end" className="svg-label">
            r 56
          </text>
          <text x="160" y="50" className="svg-label-accent">
            θ = 45°
          </text>
        </svg>
      </div>
    </section>
  )
}
