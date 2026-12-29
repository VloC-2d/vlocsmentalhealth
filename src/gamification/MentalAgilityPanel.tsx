import { useEffect, useMemo, useState } from 'react'
import { ModalPortal } from '../components/ModalPortal'
import { ProgressButton } from '../components/MotionPrimitives'
import type { TypingProgressFile } from '../types'
import { toLocalIsoDate } from './engine'
import { computeMentalAgilityBreakdown } from './hudAnalytics'
import {
  classifyChessTimeClass,
  computeMentalAgilityDailyCap,
  computeTypingStats30d,
} from './mentalAgilityEngine'
import type {
  ChessPlatform,
  ChessTrainingKind,
  ChessTrainingPlatform,
} from './types'
import type { UseGamificationReturn } from './useGamification'
import { computeZetamacStats } from './zetamacEngine'

export interface MentalAgilityPanelProps {
  gamification: UseGamificationReturn
  typingProgress?: TypingProgressFile
  onOpenPractice?: (tab?: 'typing' | 'zetamac' | 'timed' | 'whiteboard') => void
  onOpenOverview?: () => void
}

const TRAINING_KIND_OPTIONS: ReadonlyArray<{ id: ChessTrainingKind; label: string }> = [
  { id: 'puzzles', label: 'Puzzles' },
  { id: 'analysis', label: 'Error Analysis' },
  { id: 'rapid_study', label: 'Rapid Study' },
]

const TRAINING_PLATFORM_OPTIONS: ReadonlyArray<{ id: ChessTrainingPlatform; label: string }> = [
  { id: 'chess_com', label: 'Chess.com' },
  { id: 'lichess', label: 'Lichess' },
  { id: 'both', label: 'Both' },
]

function formatSyncTimestamp(iso: string | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('en-GB', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatGameTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10)
  return d.toLocaleString('en-GB', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatRating(val: number | null | undefined): string {
  return typeof val === 'number' && Number.isFinite(val) ? String(Math.round(val)) : '—'
}

function platformLabel(platform: ChessPlatform): string {
  return platform === 'chess_com' ? 'Chess.com' : 'Lichess'
}

function toTitleCase(raw: string): string {
  if (!raw) return '—'
  return raw
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
}

export function MentalAgilityPanel({
  gamification,
  typingProgress,
  onOpenPractice,
  onOpenOverview,
}: MentalAgilityPanelProps) {
  const {
    state,
    updateChessUsernames,
    syncChessAccounts,
    logChessTrainingSession,
  } = gamification

  const todayIso = toLocalIsoDate()

  const dailyCap = useMemo(
    () => computeMentalAgilityDailyCap(state.ledger, todayIso),
    [state.ledger, todayIso],
  )

  const typingStats = useMemo(
    () => computeTypingStats30d(typingProgress?.sessions ?? [], state.ledger, todayIso),
    [typingProgress?.sessions, state.ledger, todayIso],
  )

  const typingBestWpm = Math.max(
    Math.round(typingProgress?.bestWpm ?? 0),
    typingStats.bestWpm,
  )

  const zetamacStats = useMemo(
    () => computeZetamacStats(state.mentalMathSessions),
    [state.mentalMathSessions],
  )

  const recentZetamac = useMemo(
    () => state.mentalMathSessions.slice(0, 5),
    [state.mentalMathSessions],
  )

  // Progressive disclosure modal state
  const [configModalOpen, setConfigModalOpen] = useState(false)
  const [logModalOpen, setLogModalOpen] = useState(false)

  useEffect(() => {
    if (!configModalOpen && !logModalOpen) return
    const handleEsc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        setConfigModalOpen(false)
        setLogModalOpen(false)
      }
    }
    window.addEventListener('keydown', handleEsc, true)
    return () => window.removeEventListener('keydown', handleEsc, true)
  }, [configModalOpen, logModalOpen])

  // Chess handle form & sync state
  const [chessComInput, setChessComInput] = useState(state.profile.chessComUsername ?? '')
  const [lichessInput, setLichessInput] = useState(state.profile.lichessUsername ?? '')
  const [saveHandlesBusy, setSaveHandlesBusy] = useState(false)
  const [syncBusy, setSyncBusy] = useState(false)
  const [chessNotice, setChessNotice] = useState<{
    text: string
    tone: 'accent' | 'warn' | 'neg'
  } | null>(null)

  useEffect(() => {
    setChessComInput(state.profile.chessComUsername ?? '')
  }, [state.profile.chessComUsername])

  useEffect(() => {
    setLichessInput(state.profile.lichessUsername ?? '')
  }, [state.profile.lichessUsername])

  // External chess training logger state
  const [trainingKind, setTrainingKind] = useState<ChessTrainingKind>('puzzles')
  const [trainingPlatform, setTrainingPlatform] = useState<ChessTrainingPlatform>('chess_com')
  const [puzzlesSolvedStr, setPuzzlesSolvedStr] = useState('10')
  const [trainingNote, setTrainingNote] = useState('')
  const [trainingBusy, setTrainingBusy] = useState(false)

  const chessSnapshot = state.profile.chessSnapshot ?? null
  const lichessPuzzlesToday =
    chessSnapshot?.lichess?.puzzlesToday ?? chessSnapshot?.lichessPuzzlesToday ?? 0
  const recentChessSessions = useMemo(
    () => state.chessSessions.slice(0, 6),
    [state.chessSessions],
  )
  const recentChessGames = useMemo(
    () => (chessSnapshot?.recentGames ?? []).slice(0, 10),
    [chessSnapshot?.recentGames],
  )

  const axisBreakdown = useMemo(
    () =>
      computeMentalAgilityBreakdown({
        typingProgress,
        mentalMathSessions: state.mentalMathSessions,
        chessSnapshot,
        chessSessions: state.chessSessions,
      }),
    [typingProgress, state.mentalMathSessions, chessSnapshot, state.chessSessions],
  )

  const handleSaveHandles = async (): Promise<void> => {
    if (saveHandlesBusy) return
    setSaveHandlesBusy(true)
    setChessNotice(null)
    try {
      await updateChessUsernames({
        chessComUsername: chessComInput,
        lichessUsername: lichessInput,
      })
      setChessNotice({ text: 'Handles saved', tone: 'accent' })
    } catch (err) {
      setChessNotice({
        text: err instanceof Error ? err.message : 'Save failed',
        tone: 'neg',
      })
    } finally {
      setSaveHandlesBusy(false)
    }
  }

  const handleSyncChess = async (): Promise<void> => {
    if (syncBusy) return
    setSyncBusy(true)
    setChessNotice(null)
    try {
      const snap = await syncChessAccounts({
        chessComUsername: chessComInput,
        lichessUsername: lichessInput,
      })
      const hasPlatformErr = Boolean(snap.chessCom?.error || snap.lichess?.error)
      setChessNotice({
        text: hasPlatformErr ? 'Synced with warnings' : 'Chess accounts synced',
        tone: hasPlatformErr ? 'warn' : 'accent',
      })
      if (!hasPlatformErr) {
        setConfigModalOpen(false)
      }
    } catch (err) {
      setChessNotice({
        text: err instanceof Error ? err.message : 'Chess sync failed',
        tone: 'neg',
      })
    } finally {
      setSyncBusy(false)
    }
  }

  const handleLogTraining = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (trainingBusy || dailyCap.chessClaimed || dailyCap.remainingCr <= 0) return
    setTrainingBusy(true)
    setChessNotice(null)
    try {
      const parsedPuzzles = Number.parseInt(puzzlesSolvedStr, 10)
      const puzzlesSolved = Number.isFinite(parsedPuzzles) && parsedPuzzles >= 0 ? parsedPuzzles : 0
      const res = await logChessTrainingSession({
        kind: trainingKind,
        platform: trainingPlatform,
        puzzlesSolved,
        notes: trainingNote,
      })
      setTrainingNote('')
      setLogModalOpen(false)
      setChessNotice({
        text:
          res.creditsAwarded > 0
            ? `+${res.creditsAwarded} cr · Chess training logged`
            : 'Chess training logged · 0 cr',
        tone: res.creditsAwarded > 0 ? 'accent' : 'warn',
      })
    } catch (err) {
      setChessNotice({
        text: err instanceof Error ? err.message : 'Log failed',
        tone: 'neg',
      })
    } finally {
      setTrainingBusy(false)
    }
  }

  const chessCapDisabled = dailyCap.chessClaimed || dailyCap.remainingCr <= 0
  const capStatusLabel =
    dailyCap.totalCr >= dailyCap.cap
      ? 'Daily cap complete'
      : `Axis ${axisBreakdown.weightedScore}`

  return (
    <div className="stats-bento-stack">
      {/* ── Top Combined Daily Cap Bar ──────────────────────────────────────────────────── */}
      <article className="stats-panel stats-panel--featured">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">Mental Agility</h2>
          </div>
          <div className="stats-panel__head-right">
            <span className="stats-mental-cap-readout">
              {dailyCap.totalCr} / {dailyCap.cap} cr
            </span>
            <span
              className={`stats-pill${
                dailyCap.totalCr >= dailyCap.cap ? ' stats-pill--healthy' : ''
              }`}
            >
              {capStatusLabel}
            </span>
          </div>
        </div>

        <div className="stats-panel__body">
          <div
            className="stats-mental-cap-segments"
            role="progressbar"
            aria-label="Mental agility daily credit cap"
            aria-valuenow={dailyCap.totalCr}
            aria-valuemin={0}
            aria-valuemax={dailyCap.cap}
          >
            <div className="stats-mental-cap-seg">
              <div
                className="stats-mental-cap-seg__fill"
                style={{ width: `${Math.min(100, (dailyCap.typingCr / 5) * 100)}%` }}
              />
            </div>
            <div className="stats-mental-cap-seg">
              <div
                className="stats-mental-cap-seg__fill"
                style={{ width: `${Math.min(100, (dailyCap.zetamacCr / 5) * 100)}%` }}
              />
            </div>
            <div className="stats-mental-cap-seg">
              <div
                className="stats-mental-cap-seg__fill"
                style={{ width: `${Math.min(100, (dailyCap.chessCr / 5) * 100)}%` }}
              />
            </div>
          </div>

          {/* ── Typing Lab + Zetamac Telemetry ──────────────────────────────────────────── */}
          <div className="stats-two-col stats-mental-disciplines">
            <div className="stats-mental-discipline">
              <div className="stats-mental-discipline__head">
                <h3 className="stats-overview-card__title">Typing Lab</h3>
                <span
                  className={`stats-pill${dailyCap.typingClaimed ? ' stats-pill--healthy' : ''}`}
                >
                  {dailyCap.typingClaimed ? 'Claimed · 5/5 cr' : 'Ready · 0/5 cr'}
                </span>
              </div>

              <div className="stats-mental-metrics-row">
                <div className="stats-metric-flat">
                  <span className="stats-label">Best WPM</span>
                  <span className="stats-metric-flat__val is-pos">{typingBestWpm}</span>
                </div>
                <div className="stats-metric-flat">
                  <span className="stats-label">30d Avg</span>
                  <span className="stats-metric-flat__val">{typingStats.avgWpm30d}</span>
                </div>
                <div className="stats-metric-flat">
                  <span className="stats-label">Valid (&gt;=96%)</span>
                  <span className="stats-metric-flat__val">{typingStats.validSessions30d}</span>
                </div>
                <div className="stats-metric-flat">
                  <span className="stats-label">Daily +5 cr</span>
                  <span className={`stats-metric-flat__val${dailyCap.typingClaimed ? ' is-pos' : ''}`}>
                    {dailyCap.typingClaimed ? 'Done' : 'Open'}
                  </span>
                </div>
              </div>

              <div className="stats-mental-discipline__foot">
                <button
                  type="button"
                  className="stats-btn stats-btn--accent"
                  onClick={() => onOpenPractice?.('typing')}
                >
                  Open Typing Lab →
                </button>
              </div>
            </div>

            <div className="stats-mental-discipline">
              <div className="stats-mental-discipline__head">
                <h3 className="stats-overview-card__title">Zetamac</h3>
                <span
                  className={`stats-pill${dailyCap.zetamacClaimed ? ' stats-pill--healthy' : ''}`}
                >
                  {dailyCap.zetamacClaimed ? 'Claimed · 5/5 cr' : 'Ready · 0/5 cr'}
                </span>
              </div>

              <div className="stats-mental-metrics-row">
                <div className="stats-metric-flat">
                  <span className="stats-label">PR</span>
                  <span className="stats-metric-flat__val is-pos">{zetamacStats.prScore}</span>
                </div>
                <div className="stats-metric-flat">
                  <span className="stats-label">30d Avg</span>
                  <span className="stats-metric-flat__val">{zetamacStats.avg30d}</span>
                </div>
                <div className="stats-metric-flat">
                  <span className="stats-label">30d Acc</span>
                  <span className="stats-metric-flat__val">{zetamacStats.avgAccuracy30d}%</span>
                </div>
                <div className="stats-metric-flat">
                  <span className="stats-label">Daily +5 cr</span>
                  <span className={`stats-metric-flat__val${dailyCap.zetamacClaimed ? ' is-pos' : ''}`}>
                    {dailyCap.zetamacClaimed ? 'Done' : 'Open'}
                  </span>
                </div>
              </div>

              {recentZetamac.length > 0 ? (
                <div className="stats-mental-sprint-list">
                  {recentZetamac.map((s) => (
                    <div key={s.id} className="stats-mental-sprint-row">
                      <span>{s.date}</span>
                      <span>{s.durationSec}s</span>
                      <span className="is-pos">{s.score}</span>
                      <span>{s.accuracy}%</span>
                      <span className={s.creditsAwarded > 0 ? 'is-pos' : ''}>
                        {s.creditsAwarded > 0 ? `+${s.creditsAwarded} cr` : '0 cr'}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="stats-mental-empty">No sprints recorded yet.</p>
              )}

              <div className="stats-mental-discipline__foot">
                <button
                  type="button"
                  className="stats-btn stats-btn--accent"
                  onClick={() => onOpenPractice?.('zetamac')}
                >
                  Open Zetamac →
                </button>
              </div>
            </div>
          </div>
        </div>
      </article>

      {/* ── Chess Telemetry ─────────────────────────────────────────────────────────────── */}
      <article className="stats-panel">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">Chess Telemetry</h2>
          </div>
          <div className="stats-panel__head-right">
            {lichessPuzzlesToday > 0 && (
              <span className="stats-pill stats-pill--healthy">
                {`Lichess · ${lichessPuzzlesToday} ${lichessPuzzlesToday === 1 ? 'puzzle' : 'puzzles'}`}
              </span>
            )}
            {chessSnapshot?.syncedAt && (
              <span className="stats-label">
                Synced {formatSyncTimestamp(chessSnapshot.syncedAt)}
              </span>
            )}
            <span
              className={`stats-pill${dailyCap.chessClaimed ? ' stats-pill--healthy' : ''}`}
            >
              {dailyCap.chessClaimed ? 'Claimed · 5/5 cr' : '0/5 cr'}
            </span>
            <button
              type="button"
              className="stats-btn stats-btn--ghost"
              onClick={() => setConfigModalOpen(true)}
            >
              Configure / Sync
            </button>
            <button
              type="button"
              className="stats-btn stats-btn--accent"
              disabled={chessCapDisabled}
              onClick={() => setLogModalOpen(true)}
            >
              + Log
            </button>
          </div>
        </div>

        <div className="stats-panel__body">
          {(chessNotice || chessSnapshot?.chessCom?.error || chessSnapshot?.lichess?.error) && (
            <div className="stats-badges-cluster">
              {chessNotice && (
                <span
                  className={`stats-pill${
                    chessNotice.tone === 'accent'
                      ? ' stats-pill--healthy'
                      : chessNotice.tone === 'warn'
                        ? ' stats-pill--warn'
                        : ' stats-pill--debtor'
                  }`}
                >
                  {chessNotice.text}
                </span>
              )}
              {chessSnapshot?.chessCom?.error && (
                <span className="stats-pill stats-pill--debtor">
                  Chess.com · {chessSnapshot.chessCom.error}
                </span>
              )}
              {chessSnapshot?.lichess?.error && (
                <span className="stats-pill stats-pill--debtor">
                  Lichess · {chessSnapshot.lichess.error}
                </span>
              )}
            </div>
          )}

          {/* Live Elo Matrix — Flat inline metrics, zero boxes inside boxes */}
          <div className="stats-two-col stats-mental-disciplines">
            <div className="stats-mental-discipline">
              <div className="stats-mental-discipline__head">
                <h3 className="stats-overview-card__title">Chess.com</h3>
                <span className="stats-label">
                  {chessSnapshot?.chessCom?.username || chessComInput.trim() || 'Not configured'}
                </span>
              </div>
              <div className="stats-mental-metrics-row">
                <div className="stats-metric-flat">
                  <span className="stats-label">Rapid</span>
                  <span className="stats-metric-flat__val is-pos">
                    {formatRating(chessSnapshot?.chessCom?.rapid)}
                  </span>
                </div>
                <div className="stats-metric-flat">
                  <span className="stats-label">Blitz</span>
                  <span className="stats-metric-flat__val">
                    {formatRating(chessSnapshot?.chessCom?.blitz)}
                  </span>
                </div>
                <div className="stats-metric-flat">
                  <span className="stats-label">Bullet</span>
                  <span className="stats-metric-flat__val">
                    {formatRating(chessSnapshot?.chessCom?.bullet)}
                  </span>
                </div>
                <div className="stats-metric-flat">
                  <span className="stats-label">Puzzles</span>
                  <span className="stats-metric-flat__val">
                    {formatRating(chessSnapshot?.chessCom?.puzzles)}
                  </span>
                </div>
              </div>
            </div>

            <div className="stats-mental-discipline">
              <div className="stats-mental-discipline__head">
                <h3 className="stats-overview-card__title">Lichess</h3>
                <span className="stats-label">
                  {chessSnapshot?.lichess?.username || lichessInput.trim() || 'Not configured'}
                </span>
              </div>
              <div className="stats-mental-metrics-row">
                <div className="stats-metric-flat">
                  <span className="stats-label">Rapid</span>
                  <span className="stats-metric-flat__val is-pos">
                    {formatRating(chessSnapshot?.lichess?.rapid)}
                  </span>
                </div>
                <div className="stats-metric-flat">
                  <span className="stats-label">Blitz</span>
                  <span className="stats-metric-flat__val">
                    {formatRating(chessSnapshot?.lichess?.blitz)}
                  </span>
                </div>
                <div className="stats-metric-flat">
                  <span className="stats-label">Bullet</span>
                  <span className="stats-metric-flat__val">
                    {formatRating(chessSnapshot?.lichess?.bullet)}
                  </span>
                </div>
                <div className="stats-metric-flat">
                  <span className="stats-label">Puzzles</span>
                  <span className="stats-metric-flat__val">
                    {formatRating(chessSnapshot?.lichess?.puzzles)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Blitz/Bullet Today Leisure Warning */}
          {chessSnapshot && chessSnapshot.blitzBulletTodayCount > 0 && (
            <div className="stats-chess-leisure-bar">
              <span className="stats-label">
                Blitz/bullet today: {chessSnapshot.blitzBulletTodayCount} games (
                {chessSnapshot.blitzBulletTodayMinutes}m) · Leisure
              </span>
              <button
                type="button"
                className="stats-btn stats-btn--warn"
                onClick={() => onOpenOverview?.()}
              >
                Log as Gaming
              </button>
            </div>
          )}

          {/* Recent Puzzle & Training Sessions */}
          {recentChessSessions.length > 0 && (
            <div className="stats-mental-history">
              <div className="stats-mental-discipline__head">
                <h3 className="stats-overview-card__title">Recent Puzzle &amp; Training Sessions</h3>
                <span className="stats-label">{recentChessSessions.length} shown</span>
              </div>
              <div className="stats-mental-sprint-list">
                {recentChessSessions.map((session) => {
                  const sourceLabel =
                    session.platform === 'chess_com'
                      ? 'Chess.com'
                      : session.platform === 'lichess'
                        ? 'Lichess'
                        : session.platform === 'dojo'
                          ? 'Dojo'
                          : 'Both'
                  const countLabel =
                    session.puzzlesSolved > 0
                      ? `${session.puzzlesSolved} ${session.puzzlesSolved === 1 ? 'puzzle' : 'puzzles'}`
                      : toTitleCase(session.kind)
                  return (
                    <div key={session.id} className="stats-mental-sprint-row">
                      <span>{`${sourceLabel} · ${countLabel}`}</span>
                      <span>{toTitleCase(session.kind)}</span>
                      <span>{session.date}</span>
                      <span className={session.creditsAwarded > 0 ? 'is-pos' : ''}>
                        {session.creditsAwarded > 0 ? `+${session.creditsAwarded} cr` : '0 cr'}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Recent Games Feed — Clean hairline-separated table */}
          <div className="stats-mental-history">
            <div className="stats-mental-discipline__head">
              <h3 className="stats-overview-card__title">Recent Games</h3>
              <span className="stats-label">{recentChessGames.length} shown</span>
            </div>

            {recentChessGames.length === 0 ? (
              <p className="stats-mental-empty">No synced games yet.</p>
            ) : (
              <div className="stats-club-table-wrap">
                <table className="stats-club-table stats-chess-table">
                  <thead>
                    <tr>
                      <th>Platform</th>
                      <th>Speed</th>
                      <th>Class</th>
                      <th>Result</th>
                      <th>Duration</th>
                      <th>Played</th>
                      <th>Link</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentChessGames.map((game) => {
                      const classification =
                        game.classification ?? classifyChessTimeClass(game.timeClass)
                      const isLeisure = classification === 'leisure'
                      return (
                        <tr key={game.id}>
                          <td>{platformLabel(game.platform)}</td>
                          <td>{toTitleCase(game.timeClass)}</td>
                          <td>
                            <span
                              className={`stats-pill ${
                                isLeisure ? 'stats-pill--warn' : 'stats-pill--healthy'
                              }`}
                            >
                              {isLeisure ? 'Leisure · 0 cr' : 'Standard'}
                            </span>
                          </td>
                          <td>{toTitleCase(game.result)}</td>
                          <td>
                            {game.durationMinutes !== null ? `${game.durationMinutes}m` : '—'}
                          </td>
                          <td>{formatGameTime(game.playedAt)}</td>
                          <td>
                            {game.url ? (
                              <a
                                href={game.url}
                                target="_blank"
                                rel="noreferrer"
                                className="stats-chess-link"
                                aria-label="Open game"
                              >
                                ↗
                              </a>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </article>

      {/* ── Configure / Sync Modal ──────────────────────────────────────────────────────── */}
      {configModalOpen && (
        <ModalPortal>
        <div
          className="stats-modal-backdrop dos-backdrop-enter"
          role="dialog"
          aria-modal="true"
          aria-label="Configure and sync chess accounts"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setConfigModalOpen(false)
          }}
        >
          <div className="stats-modal stats-modal--compact dos-modal-enter">
            <div className="stats-modal__head">
              <div className="stats-panel__title-wrap">
                <span className="stats-panel__glyph" aria-hidden="true" />
                <span className="stats-panel__title">Configure &amp; Sync Chess</span>
              </div>
              <button
                type="button"
                className="stats-btn stats-btn--ghost stats-modal__close-btn"
                onClick={() => setConfigModalOpen(false)}
                aria-label="Close modal"
              >
                ×
              </button>
            </div>

            <div className="stats-modal__body">
              <div className="stats-field">
                <label className="stats-label" htmlFor="chess-com-handle">
                  Chess.com handle
                </label>
                <input
                  id="chess-com-handle"
                  type="text"
                  className="stats-input"
                  placeholder="Chess.com username"
                  value={chessComInput}
                  onChange={(e) => setChessComInput(e.target.value)}
                />
              </div>

              <div className="stats-field">
                <label className="stats-label" htmlFor="lichess-handle">
                  Lichess handle
                </label>
                <input
                  id="lichess-handle"
                  type="text"
                  className="stats-input"
                  placeholder="Lichess username"
                  value={lichessInput}
                  onChange={(e) => setLichessInput(e.target.value)}
                />
              </div>

              {chessNotice && (
                <div
                  className={`stats-preview-bar${
                    chessNotice.tone === 'warn'
                      ? ' is-warn'
                      : chessNotice.tone === 'neg'
                        ? ' is-neg'
                        : ''
                  }`}
                >
                  {chessNotice.text}
                </div>
              )}

              <div className="stats-modal__footer">
                <ProgressButton
                  type="button"
                  className="stats-btn"
                  loading={saveHandlesBusy}
                  loadingLabel="Saving…"
                  disabled={syncBusy}
                  onClick={() => void handleSaveHandles()}
                >
                  Save
                </ProgressButton>
                <ProgressButton
                  type="button"
                  className="stats-btn stats-btn--accent"
                  loading={syncBusy}
                  loadingLabel="Syncing…"
                  onClick={() => void handleSyncChess()}
                >
                  Sync APIs
                </ProgressButton>
              </div>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* ── Log Chess Training Modal ────────────────────────────────────────────────────── */}
      {logModalOpen && (
        <ModalPortal>
        <div
          className="stats-modal-backdrop dos-backdrop-enter"
          role="dialog"
          aria-modal="true"
          aria-label="Log chess training session"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setLogModalOpen(false)
          }}
        >
          <div className="stats-modal stats-modal--compact dos-modal-enter">
            <div className="stats-modal__head">
              <div className="stats-panel__title-wrap">
                <span className="stats-panel__glyph" aria-hidden="true" />
                <span className="stats-panel__title">Log Chess Training</span>
              </div>
              <button
                type="button"
                className="stats-btn stats-btn--ghost stats-modal__close-btn"
                onClick={() => setLogModalOpen(false)}
                aria-label="Close modal"
              >
                ×
              </button>
            </div>

            <form
              className="stats-modal__body"
              onSubmit={(e) => void handleLogTraining(e)}
            >
              <div className="stats-modal-grid-2">
                <div className="stats-field">
                  <label className="stats-label" htmlFor="chess-train-kind">
                    Session kind
                  </label>
                  <select
                    id="chess-train-kind"
                    className="stats-select"
                    value={trainingKind}
                    onChange={(e) => setTrainingKind(e.target.value as ChessTrainingKind)}
                  >
                    {TRAINING_KIND_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="stats-field">
                  <label className="stats-label" htmlFor="chess-train-platform">
                    Platform
                  </label>
                  <select
                    id="chess-train-platform"
                    className="stats-select"
                    value={trainingPlatform}
                    onChange={(e) => setTrainingPlatform(e.target.value as ChessTrainingPlatform)}
                  >
                    {TRAINING_PLATFORM_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="stats-field">
                <label className="stats-label" htmlFor="chess-train-puzzles">
                  Puzzles solved
                </label>
                <input
                  id="chess-train-puzzles"
                  type="number"
                  min={0}
                  max={9999}
                  className="stats-input"
                  placeholder="10"
                  value={puzzlesSolvedStr}
                  onChange={(e) => setPuzzlesSolvedStr(e.target.value)}
                />
              </div>

              <div className="stats-field">
                <label className="stats-label" htmlFor="chess-train-note">
                  Note (optional)
                </label>
                <input
                  id="chess-train-note"
                  type="text"
                  className="stats-input"
                  placeholder="Tactics motif or game review note…"
                  value={trainingNote}
                  onChange={(e) => setTrainingNote(e.target.value)}
                />
              </div>

              <div className="stats-modal__footer">
                <button
                  type="button"
                  className="stats-btn stats-btn--ghost"
                  onClick={() => setLogModalOpen(false)}
                >
                  Cancel
                </button>
                <ProgressButton
                  type="submit"
                  className="stats-btn stats-btn--accent"
                  loading={trainingBusy}
                  loadingLabel="Logging…"
                  disabled={chessCapDisabled}
                >
                  {dailyCap.chessClaimed
                    ? 'Claimed today'
                    : dailyCap.remainingCr <= 0
                      ? 'Cap 15/15 reached'
                      : 'Log Training (+5 cr)'}
                </ProgressButton>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}
    </div>
  )
}
