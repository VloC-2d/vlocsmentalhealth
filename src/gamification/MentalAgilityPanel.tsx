import { useEffect, useMemo, useState } from 'react'
import type { ChessDojoFile, TypingProgressFile } from '../types'
import { toLocalIsoDate } from './engine'
import { computeMentalAgilityBreakdown } from './hudAnalytics'
import {
  classifyChessTimeClass,
  computeMentalAgilityDailyCap,
  computeTypingStats30d,
} from './mentalAgilityEngine'
import type { ChessPlatform } from './types'
import type { UseGamificationReturn } from './useGamification'
import { computeZetamacStats } from './zetamacEngine'

export interface MentalAgilityPanelProps {
  gamification: UseGamificationReturn
  typingProgress?: TypingProgressFile
  chessDojo?: ChessDojoFile
  onOpenPractice?: (tab?: 'typing' | 'zetamac' | 'chess' | 'timed' | 'whiteboard') => void
  onOpenOverview?: () => void
}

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
  return platform === 'chess_com' ? 'CHESS.COM' : 'LICHESS'
}

export function MentalAgilityPanel({
  gamification,
  typingProgress,
  chessDojo,
  onOpenPractice,
  onOpenOverview,
}: MentalAgilityPanelProps) {
  const {
    state,
    updateChessUsernames,
    syncChessAccounts,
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

  const chessSnapshot = state.profile.chessSnapshot ?? null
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

  const dojoSummary = useMemo(() => {
    const solved = chessDojo?.totalPuzzlesSolved ?? 0
    const mistakeQueue = chessDojo?.mistakeQueue?.length ?? 0
    const coords30 = chessDojo?.coordsBest30 ?? 0
    const coords60 = chessDojo?.coordsBest60 ?? 0
    const endgamesWon = Object.values(chessDojo?.endgamesWon ?? {}).reduce(
      (sum, count) => sum + (Number.isFinite(count) ? count : 0),
      0,
    )
    return { solved, mistakeQueue, coords30, coords60, endgamesWon }
  }, [chessDojo])

  const handleSaveHandles = async (): Promise<void> => {
    if (saveHandlesBusy) return
    setSaveHandlesBusy(true)
    setChessNotice(null)
    try {
      await updateChessUsernames({
        chessComUsername: chessComInput,
        lichessUsername: lichessInput,
      })
      setChessNotice({ text: 'HANDLES SAVED', tone: 'accent' })
    } catch (err) {
      setChessNotice({
        text: err instanceof Error ? err.message : 'SAVE FAILED',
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
        text: hasPlatformErr ? 'SYNC COMPLETED WITH WARNINGS' : 'CHESS APIS SYNCED',
        tone: hasPlatformErr ? 'warn' : 'accent',
      })
    } catch (err) {
      setChessNotice({
        text: err instanceof Error ? err.message : 'CHESS SYNC FAILED',
        tone: 'neg',
      })
    } finally {
      setSyncBusy(false)
    }
  }

  return (
    <div className="stats-bento-stack">
      {/* ── Top Combined Daily Cap Bar ──────────────────────────────────────────────────── */}
      <article className="stats-panel stats-panel--featured">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">
              MENTAL AGILITY DAILY CAP · {dailyCap.totalCr} / {dailyCap.cap} CR
            </h2>
          </div>
          <div className="stats-panel__head-right">
            <span className="stats-pill stats-pill--healthy">
              {axisBreakdown.weights.typing}% TYPING · {axisBreakdown.weights.math}% MATH ·{' '}
              {axisBreakdown.weights.chess}% CHESS · AXIS {axisBreakdown.weightedScore}
            </span>
            <span
              className={`stats-pill${dailyCap.typingClaimed ? ' stats-pill--healthy' : ''}`}
            >
              TYPING {dailyCap.typingCr}/5
            </span>
            <span
              className={`stats-pill${dailyCap.zetamacClaimed ? ' stats-pill--healthy' : ''}`}
            >
              ZETAMAC {dailyCap.zetamacCr}/5
            </span>
            <span
              className={`stats-pill${dailyCap.chessClaimed ? ' stats-pill--healthy' : ''}`}
            >
              CHESS {dailyCap.chessCr}/5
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
          <div className="stats-two-col">
            <div className="stats-overview-card">
              <div className="stats-overview-card__head">
                <h3 className="stats-overview-card__title">Typing Lab</h3>
                <span
                  className={`stats-overview-card__tag${
                    dailyCap.typingClaimed ? ' is-live' : ''
                  }`}
                >
                  {dailyCap.typingClaimed ? 'CLAIMED' : 'READY'}
                </span>
              </div>

              <div className="stats-mental-kpis-4">
                <div className="stats-kv">
                  <span className="stats-label">Best WPM (PR)</span>
                  <span className="stats-kv__val is-pos">{typingBestWpm}</span>
                </div>
                <div className="stats-kv">
                  <span className="stats-label">30d Avg WPM</span>
                  <span className="stats-kv__val">{typingStats.avgWpm30d}</span>
                </div>
                <div className="stats-kv">
                  <span className="stats-label">Valid (&gt;=96%)</span>
                  <span className="stats-kv__val">{typingStats.validSessions30d}</span>
                </div>
                <div className="stats-kv">
                  <span className="stats-label">Daily +5 cr</span>
                  <span className={`stats-kv__val${dailyCap.typingClaimed ? ' is-pos' : ''}`}>
                    {dailyCap.typingClaimed ? 'CLAIMED' : 'READY'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                className="stats-btn stats-btn--accent"
                onClick={() => onOpenPractice?.('typing')}
              >
                Open Typing Lab →
              </button>
            </div>

            <div className="stats-overview-card">
              <div className="stats-overview-card__head">
                <h3 className="stats-overview-card__title">Zetamac</h3>
                <span
                  className={`stats-overview-card__tag${
                    dailyCap.zetamacClaimed ? ' is-live' : ''
                  }`}
                >
                  {dailyCap.zetamacClaimed ? 'CLAIMED' : 'READY'}
                </span>
              </div>

              <div className="stats-mental-kpis-4">
                <div className="stats-kv">
                  <span className="stats-label">PR</span>
                  <span className="stats-kv__val is-pos">{zetamacStats.prScore}</span>
                </div>
                <div className="stats-kv">
                  <span className="stats-label">30d Avg</span>
                  <span className="stats-kv__val">{zetamacStats.avg30d}</span>
                </div>
                <div className="stats-kv">
                  <span className="stats-label">30d Acc</span>
                  <span className="stats-kv__val">{zetamacStats.avgAccuracy30d}%</span>
                </div>
                <div className="stats-kv">
                  <span className="stats-label">Daily +5 cr</span>
                  <span className={`stats-kv__val${dailyCap.zetamacClaimed ? ' is-pos' : ''}`}>
                    {dailyCap.zetamacClaimed ? 'CLAIMED' : 'READY'}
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
                        {s.creditsAwarded > 0 ? `+${s.creditsAwarded} CR` : '0 CR'}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <span className="stats-label">No sprints recorded</span>
              )}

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
      </article>

      {/* ── Chess Telemetry & Dojo Summary ──────────────────────────────────────────────── */}
      <article className="stats-panel">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">Chess Telemetry</h2>
          </div>
          <div className="stats-panel__head-right">
            {chessSnapshot?.syncedAt && (
              <span className="stats-pill">
                SYNCED {formatSyncTimestamp(chessSnapshot.syncedAt)}
              </span>
            )}
            <span
              className={`stats-pill${dailyCap.chessClaimed ? ' stats-pill--healthy' : ''}`}
            >
              DAILY {dailyCap.chessClaimed ? '5/5 CR' : '0/5 CR'}
            </span>
          </div>
        </div>

        <div className="stats-panel__body">
          {/* Handles & Sync Controls */}
          <div className="stats-chess-handles">
            <input
              type="text"
              className="stats-input"
              placeholder="Chess.com handle"
              aria-label="Chess.com username"
              value={chessComInput}
              onChange={(e) => setChessComInput(e.target.value)}
            />
            <input
              type="text"
              className="stats-input"
              placeholder="Lichess handle"
              aria-label="Lichess username"
              value={lichessInput}
              onChange={(e) => setLichessInput(e.target.value)}
            />
            <button
              type="button"
              className="stats-btn"
              disabled={saveHandlesBusy || syncBusy}
              onClick={() => void handleSaveHandles()}
            >
              {saveHandlesBusy ? 'Saving…' : 'Save'}
            </button>
            <button
              type="button"
              className="stats-btn stats-btn--accent"
              disabled={syncBusy}
              onClick={() => void handleSyncChess()}
            >
              {syncBusy ? 'Syncing…' : 'Sync APIs'}
            </button>
          </div>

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
                  CHESS.COM · {chessSnapshot.chessCom.error}
                </span>
              )}
              {chessSnapshot?.lichess?.error && (
                <span className="stats-pill stats-pill--debtor">
                  LICHESS · {chessSnapshot.lichess.error}
                </span>
              )}
            </div>
          )}

          {/* Live Elo Matrix */}
          <div className="stats-chess-elo-grid">
            <div className="stats-chess-platform-card">
              <div className="stats-overview-card__head">
                <h3 className="stats-overview-card__title">Chess.com</h3>
                <span className="stats-label">
                  {chessSnapshot?.chessCom?.username || chessComInput.trim() || '—'}
                </span>
              </div>
              <div className="stats-chess-elo-cells">
                <div className="stats-kv">
                  <span className="stats-label">Rapid</span>
                  <span className="stats-kv__val is-pos">
                    {formatRating(chessSnapshot?.chessCom?.rapid)}
                  </span>
                </div>
                <div className="stats-kv">
                  <span className="stats-label">Blitz</span>
                  <span className="stats-kv__val">
                    {formatRating(chessSnapshot?.chessCom?.blitz)}
                  </span>
                </div>
                <div className="stats-kv">
                  <span className="stats-label">Bullet</span>
                  <span className="stats-kv__val">
                    {formatRating(chessSnapshot?.chessCom?.bullet)}
                  </span>
                </div>
                <div className="stats-kv">
                  <span className="stats-label">Puzzles</span>
                  <span className="stats-kv__val">
                    {formatRating(chessSnapshot?.chessCom?.puzzles)}
                  </span>
                </div>
              </div>
            </div>

            <div className="stats-chess-platform-card">
              <div className="stats-overview-card__head">
                <h3 className="stats-overview-card__title">Lichess</h3>
                <span className="stats-label">
                  {chessSnapshot?.lichess?.username || lichessInput.trim() || '—'}
                </span>
              </div>
              <div className="stats-chess-elo-cells">
                <div className="stats-kv">
                  <span className="stats-label">Rapid</span>
                  <span className="stats-kv__val is-pos">
                    {formatRating(chessSnapshot?.lichess?.rapid)}
                  </span>
                </div>
                <div className="stats-kv">
                  <span className="stats-label">Blitz</span>
                  <span className="stats-kv__val">
                    {formatRating(chessSnapshot?.lichess?.blitz)}
                  </span>
                </div>
                <div className="stats-kv">
                  <span className="stats-label">Bullet</span>
                  <span className="stats-kv__val">
                    {formatRating(chessSnapshot?.lichess?.bullet)}
                  </span>
                </div>
                <div className="stats-kv">
                  <span className="stats-label">Puzzles</span>
                  <span className="stats-kv__val">
                    {formatRating(chessSnapshot?.lichess?.puzzles)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Blitz/Bullet Today Leisure Warning */}
          {chessSnapshot && chessSnapshot.blitzBulletTodayCount > 0 && (
            <div className="stats-chess-leisure-bar">
              <span className="stats-pill stats-pill--warn">
                BLITZ/BULLET TODAY: {chessSnapshot.blitzBulletTodayCount} GAMES (
                {chessSnapshot.blitzBulletTodayMinutes}M) · LEISURE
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

          {/* Chess Dojo Summary Strip */}
          <div className="stats-chess-dojo-strip">
            <div className="stats-chess-dojo-kpis">
              <div className="stats-kv">
                <span className="stats-label">Dojo Puzzles Solved</span>
                <span className="stats-kv__val is-pos">{dojoSummary.solved}</span>
              </div>
              <div className="stats-kv">
                <span className="stats-label">Mistake Queue</span>
                <span className="stats-kv__val">{dojoSummary.mistakeQueue}</span>
              </div>
              <div className="stats-kv">
                <span className="stats-label">Coords PR (30s / 60s)</span>
                <span className="stats-kv__val">
                  {dojoSummary.coords30} / {dojoSummary.coords60}
                </span>
              </div>
              <div className="stats-kv">
                <span className="stats-label">Endgames Won</span>
                <span className="stats-kv__val is-pos">{dojoSummary.endgamesWon}</span>
              </div>
            </div>

            <button
              type="button"
              className="stats-btn stats-btn--primary-violet stats-chess-dojo-btn"
              onClick={() => onOpenPractice?.('chess')}
            >
              Open Chess Dojo →
            </button>
          </div>

          {/* Recent Games Feed */}
          {recentChessGames.length === 0 ? (
            <span className="stats-label">No synced games yet.</span>
          ) : (
            <div className="stats-club-table-wrap">
              <table className="stats-club-table">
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
                <tbody className="stats-mono">
                  {recentChessGames.map((game) => {
                    const classification =
                      game.classification ?? classifyChessTimeClass(game.timeClass)
                    const isLeisure = classification === 'leisure'
                    return (
                      <tr key={game.id}>
                        <td>{platformLabel(game.platform)}</td>
                        <td>{game.timeClass.toUpperCase()}</td>
                        <td>
                          <span
                            className={`stats-pill ${
                              isLeisure ? 'stats-pill--warn' : 'stats-pill--healthy'
                            }`}
                          >
                            {isLeisure ? 'LEISURE · 0 CR' : 'STANDARD'}
                          </span>
                        </td>
                        <td>{game.result.toUpperCase()}</td>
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
      </article>
    </div>
  )
}
