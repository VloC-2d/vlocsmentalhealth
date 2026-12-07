import type { RouteDef } from '../routes'
import { CornerTicks } from './Card'

export function WipView({ route }: { route: RouteDef }) {
  return (
    <section className="panel reticle wip" aria-labelledby="wip-title">
      <CornerTicks />
      <header className="panel__header">
        <h2 className="panel__title">
          <span className="panel__glyph" aria-hidden="true" />
          <span>WORKSPACE // {route.id.toUpperCase()}</span>
        </h2>
        <span className="status-tag status-tag--queued">QUEUED</span>
      </header>
      <div className="panel__body wip__body">
        <p className="hero__eyebrow">[ MODULE_STATUS // WORK IN PROGRESS ]</p>
        <h1 className="wip__title" id="wip-title">
          <span>{route.label}</span>
          <span className="hero__title-sub">Scheduled Module</span>
        </h1>
        <p className="wip__text">{route.description}</p>
        <p className="wip__hint">
          Local storage target: <code>~/DailyOS-Data</code>. Built incrementally without disrupting active daily tools.
        </p>
        <a className="cta" href="#/home">
          ← RETURN TO DASHBOARD
        </a>
      </div>
    </section>
  )
}
