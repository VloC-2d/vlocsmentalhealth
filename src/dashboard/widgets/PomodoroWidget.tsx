import { useEffect, useRef, useState } from 'react'
import { Card } from '../../components/Card'
import { useNow } from '../../lib/useNow'

type Mode = 'focus' | 'short' | 'long'

const DURATIONS: Record<Mode, number> = { focus: 25 * 60, short: 5 * 60, long: 15 * 60 }
const LABELS: Record<Mode, string> = { focus: 'FOCUS', short: 'SHORT BREAK', long: 'LONG BREAK' }
const MODE_CODES: Record<Mode, string> = { focus: '25M', short: '05M', long: '15M' }

const RADIUS = 54
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

const fmt = (secs: number): string =>
  `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`

function chime(): void {
  try {
    const ctx = new AudioContext()
    const notes = [660, 880]
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.frequency.value = freq
      osc.type = 'sine'
      const t = ctx.currentTime + i * 0.22
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(0.18, t + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.5)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.55)
    })
    window.setTimeout(() => void ctx.close(), 1200)
  } catch {
    /* audio is optional */
  }
}

export function PomodoroWidget() {
  const clock = useNow(1000)
  const [mode, setMode] = useState<Mode>('focus')
  const [remaining, setRemaining] = useState(DURATIONS.focus)
  const [running, setRunning] = useState(false)
  const [sessions, setSessions] = useState(0)
  // Wall-clock end time keeps the timer accurate even when the tab is in the background.
  const endRef = useRef<number | null>(null)

  useEffect(() => {
    if (!running) return
    const tick = (): void => {
      const left = Math.max(0, Math.round(((endRef.current ?? Date.now()) - Date.now()) / 1000))
      setRemaining(left)
      if (left === 0) {
        setRunning(false)
        endRef.current = null
        chime()
        if (mode === 'focus') setSessions((s) => s + 1)
      }
    }
    tick()
    const id = window.setInterval(tick, 250)
    return () => window.clearInterval(id)
  }, [running, mode])

  useEffect(() => {
    document.title = running ? `${fmt(remaining)} · ${LABELS[mode]} — Daily OS` : 'Daily OS'
  }, [running, remaining, mode])

  const start = (): void => {
    const secs = remaining === 0 ? DURATIONS[mode] : remaining
    endRef.current = Date.now() + secs * 1000
    setRemaining(secs)
    setRunning(true)
  }
  const pause = (): void => {
    setRunning(false)
    endRef.current = null
  }
  const reset = (): void => {
    pause()
    setRemaining(DURATIONS[mode])
  }
  const switchMode = (m: Mode): void => {
    pause()
    setMode(m)
    setRemaining(DURATIONS[m])
  }

  const progress = 1 - remaining / DURATIONS[mode]

  return (
    <Card
      index="03"
      title="POMODORO"
      className="span-3 pomodoro"
      actions={
        <span className="mono-telemetry">
          {clock.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
        </span>
      }
    >
      <div className="pomodoro__clock-bar">
        <span className="mono-telemetry">
          {clock
            .toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' })
            .toUpperCase()}
        </span>
        <span className="mono-telemetry">SESSIONS: {String(sessions).padStart(2, '0')}</span>
      </div>

      <div className="pomodoro__modes" role="tablist" aria-label="Timer mode">
        {(Object.keys(DURATIONS) as Mode[]).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            className={`bracket-btn${mode === m ? ' is-selected' : ''}`}
            onClick={() => switchMode(m)}
          >
            [ {MODE_CODES[m]} ]
          </button>
        ))}
      </div>

      <div className="pomodoro__dial">
        <svg viewBox="0 0 132 132" aria-hidden="true">
          <circle className="dial__track" cx="66" cy="66" r={RADIUS} />
          {/* Cardinal reticle marks */}
          <line x1="66" y1="6" x2="66" y2="12" className="dial__tick" />
          <line x1="126" y1="66" x2="120" y2="66" className="dial__tick" />
          <line x1="66" y1="126" x2="66" y2="120" className="dial__tick" />
          <line x1="6" y1="66" x2="12" y2="66" className="dial__tick" />
          <circle
            className="dial__value"
            cx="66"
            cy="66"
            r={RADIUS}
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={CIRCUMFERENCE * (1 - progress)}
          />
        </svg>
        <div className="pomodoro__center">
          <span className="pomodoro__remaining" aria-live="polite">
            {fmt(remaining)}
          </span>
          <span className="pomodoro__mode-label">{LABELS[mode]}</span>
        </div>
      </div>

      <div className="pomodoro__controls">
        {running ? (
          <button type="button" className="bracket-btn bracket-btn--accent" onClick={pause}>
            [ PAUSE ]
          </button>
        ) : (
          <button type="button" className="bracket-btn bracket-btn--accent" onClick={start}>
            {remaining < DURATIONS[mode] && remaining > 0 ? '[ RESUME ]' : '[ START ]'}
          </button>
        )}
        <button type="button" className="bracket-btn" onClick={reset}>
          [ RESET ]
        </button>
      </div>
    </Card>
  )
}
