import { useMemo, useState } from 'react'
import { toLocalIsoDate } from './engine'
import { calculateClubSessionCredits, GAM_BRANCH_ORDER } from './physicalEngine'
import type {
  ClubSessionRecord,
  CreditLedgerEntry,
  DailyCheckin,
  SkillNode,
} from './types'

export interface ClubAndHomePanelProps {
  skillNodes: SkillNode[]
  todayCheckin: DailyCheckin
  ledger: CreditLedgerEntry[]
  clubSessions: ClubSessionRecord[]
  completeHomeMicroMission: (note?: string) => Promise<unknown>
  logClubGamSession: (input: {
    nodeIds: string[]
    notes?: string
    date?: string
  }) => Promise<unknown>
}

const HOME_EQUIPMENT_CHIPS = [
  'Parallettes',
  'Pull-up Bar',
  'Grips',
  '10–15 min',
] as const

export function ClubAndHomePanel({
  skillNodes,
  todayCheckin,
  ledger,
  clubSessions,
  completeHomeMicroMission,
  logClubGamSession,
}: ClubAndHomePanelProps) {
  const todayIso = toLocalIsoDate()

  // Card 1: GAM Home Micro-Mission state
  const [microNote, setMicroNote] = useState<string>('')
  const [microBusy, setMicroBusy] = useState<boolean>(false)
  const [microBanner, setMicroBanner] = useState<string>('')

  const microCompletedToday = useMemo(
    () =>
      Boolean(todayCheckin.microMissionDone) ||
      ledger.some((e) => e.kind === 'micro_mission' && e.date === todayIso),
    [todayCheckin.microMissionDone, ledger, todayIso],
  )

  const handleCompleteMicroMission = async (): Promise<void> => {
    if (microCompletedToday || microBusy) return
    setMicroBusy(true)
    setMicroBanner('')
    try {
      await completeHomeMicroMission(microNote)
      setMicroNote('')
      setMicroBanner('Home micro-mission completed · +12 cr')
    } finally {
      setMicroBusy(false)
    }
  }

  // Card 2: Club GAM Post-Training state
  const [clubFormOpen, setClubFormOpen] = useState<boolean>(false)
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([])
  const [clubNote, setClubNote] = useState<string>('')
  const [clubBusy, setClubBusy] = useState<boolean>(false)
  const [clubBanner, setClubBanner] = useState<string>('')

  const todayClubSession = useMemo(
    () => clubSessions.find((s) => s.date === todayIso) ?? null,
    [clubSessions, todayIso],
  )

  const gamNodes = useMemo(
    () => skillNodes.filter((n) => n.tree === 'gam'),
    [skillNodes],
  )

  const nodeById = useMemo(
    () => new Map(gamNodes.map((n) => [n.id, n])),
    [gamNodes],
  )

  const nodesByBranch = useMemo(() => {
    const groups: Array<{ branch: string; nodes: SkillNode[] }> = []
    for (const branch of GAM_BRANCH_ORDER) {
      const list = gamNodes.filter((n) => n.branch === branch)
      if (list.length > 0) groups.push({ branch, nodes: list })
    }
    const known = new Set<string>(GAM_BRANCH_ORDER)
    const extra = gamNodes.filter((n) => !known.has(n.branch))
    if (extra.length > 0) groups.push({ branch: 'Other', nodes: extra })
    return groups
  }, [gamNodes])

  const clubBreakdown = useMemo(
    () => calculateClubSessionCredits(selectedNodeIds, gamNodes),
    [selectedNodeIds, gamNodes],
  )

  const toggleNodeSelection = (nodeId: string): void => {
    if (todayClubSession) return
    setSelectedNodeIds((prev) =>
      prev.includes(nodeId) ? prev.filter((id) => id !== nodeId) : [...prev, nodeId],
    )
  }

  const handleSubmitClubSession = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (todayClubSession || clubBusy) return
    setClubBusy(true)
    setClubBanner('')
    try {
      await logClubGamSession({
        nodeIds: selectedNodeIds,
        notes: clubNote,
      })
      setClubBanner(`Club session logged · +${clubBreakdown.totalCredits} cr`)
      setSelectedNodeIds([])
      setClubNote('')
      setClubFormOpen(false)
    } finally {
      setClubBusy(false)
    }
  }

  return (
    <div className="stats-subview">
      {/* ── Card 1: GAM Home Micro-Mission ───────────────────────────────────────────────── */}
      <article className="stats-panel">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">GAM Home Micro-Mission</h2>
          </div>
          <span
            className={`stats-pill${
              microCompletedToday ? ' stats-pill--healthy' : ' stats-pill--warn'
            }`}
          >
            {microCompletedToday ? 'Completed today · +12 cr' : 'Pending'}
          </span>
        </div>

        <div className="stats-panel__body">
          <div className="stats-chip-row">
            {HOME_EQUIPMENT_CHIPS.map((item) => (
              <span key={item} className="stats-pill">
                {item}
              </span>
            ))}
          </div>

          <div className="stats-session-save-row">
            <input
              type="text"
              className="stats-input"
              placeholder="Micro-mission note (optional)…"
              aria-label="Home micro-mission note"
              disabled={microCompletedToday || microBusy}
              value={microNote}
              onChange={(e) => setMicroNote(e.target.value)}
            />
            <button
              type="button"
              className="stats-btn stats-btn--accent"
              disabled={microCompletedToday || microBusy}
              onClick={() => void handleCompleteMicroMission()}
            >
              {microBusy
                ? 'Saving…'
                : microCompletedToday
                  ? 'Completed Today (+12 cr)'
                  : 'Complete Micro-Mission (+12 cr)'}
            </button>
          </div>

          {microBanner && <div className="stats-preview-bar">{microBanner}</div>}
        </div>
      </article>

      {/* ── Card 2: Club GAM Post-Training ───────────────────────────────────────────────── */}
      <article className="stats-panel stats-panel--featured">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">Club GAM Post-Training</h2>
          </div>
          <div className="stats-panel__head-right">
            <span className="stats-pill">Tue / Thu 19:00–20:30 · Sat 10:00–13:30</span>
            {todayClubSession ? (
              <span className="stats-pill stats-pill--healthy">
                Logged today · +{todayClubSession.totalCredits} cr
              </span>
            ) : (
              <button
                type="button"
                className="stats-btn stats-btn--accent"
                aria-expanded={clubFormOpen}
                onClick={() => setClubFormOpen((v) => !v)}
              >
                {clubFormOpen ? 'Close' : '+ Log Club Session'}
              </button>
            )}
          </div>
        </div>

        {(clubFormOpen || clubBanner) && (
          <div className="stats-panel__body">
            {clubBanner && !clubFormOpen && (
              <div className="stats-preview-bar">{clubBanner}</div>
            )}
            {clubFormOpen && !todayClubSession && (
              <form
                className="stats-deliverable-form"
                onSubmit={(e) => void handleSubmitClubSession(e)}
              >
                <div className="stats-club-branches">
                  {nodesByBranch.map((group) => (
                    <div key={group.branch} className="stats-club-branch">
                      <div className="stats-label">{group.branch}</div>
                      <div className="stats-chip-row">
                        {group.nodes.map((node) => {
                          const selected = selectedNodeIds.includes(node.id)
                          return (
                            <button
                              key={node.id}
                              type="button"
                              disabled={Boolean(todayClubSession)}
                              aria-pressed={selected}
                              className={`stats-chip stats-club-node-btn${
                                selected ? ' is-active' : ''
                              }${node.isWeakPoint ? ' is-weak' : ''}`}
                              onClick={() => toggleNodeSelection(node.id)}
                            >
                              <span>{node.title}</span>
                              {node.isWeakPoint && (
                                <span className="stats-club-weak-tag">Weak Point +5 cr</span>
                              )}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="stats-preview-bar">
                  Selected: {selectedNodeIds.length} (2–3 target) · +{clubBreakdown.baseCredits} base +{' '}
                  {clubBreakdown.weakPointBonus} weak-point = {clubBreakdown.totalCredits} cr
                </div>

                <div className="stats-session-save-row">
                  <input
                    type="text"
                    className="stats-input"
                    placeholder="Post-training note (optional)…"
                    aria-label="Club post-training note"
                    disabled={Boolean(todayClubSession) || clubBusy}
                    value={clubNote}
                    onChange={(e) => setClubNote(e.target.value)}
                  />
                  <button
                    type="submit"
                    className="stats-btn stats-btn--accent"
                    disabled={Boolean(todayClubSession) || clubBusy}
                  >
                    {clubBusy
                      ? 'Logging…'
                      : `Log Club Session (+${clubBreakdown.totalCredits} cr)`}
                  </button>
                </div>

                {clubBanner && <div className="stats-preview-bar">{clubBanner}</div>}
              </form>
            )}
          </div>
        )}
      </article>

      {/* ── Card 3: Recent Club Sessions ─────────────────────────────────────────────────── */}
      <article className="stats-panel">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">Recent Club Sessions</h2>
          </div>
          <span className="stats-pill">{clubSessions.length} Logged</span>
        </div>

        <div className="stats-panel__body">
          {clubSessions.length === 0 ? (
            <span className="stats-label">NO CLUB SESSIONS LOGGED</span>
          ) : (
            <div className="stats-club-table-wrap">
              <table className="stats-club-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Nodes Worked</th>
                    <th>Weak Points</th>
                    <th>Notes</th>
                    <th>Credits</th>
                  </tr>
                </thead>
                <tbody>
                  {clubSessions.slice(0, 12).map((session) => {
                    const weakSet = new Set(session.weakPointNodeIds)
                    return (
                      <tr key={session.id}>
                        <td className="stats-mono">{session.date}</td>
                        <td>
                          {session.nodeIds.length === 0 ? (
                            <span className="stats-label">—</span>
                          ) : (
                            <div className="stats-badges-cluster">
                              {session.nodeIds.map((id) => (
                                <span key={id} className="stats-pill">
                                  {nodeById.get(id)?.title ?? id}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td>
                          {session.weakPointNodeIds.length === 0 ? (
                            <span className="stats-label">—</span>
                          ) : (
                            <div className="stats-badges-cluster">
                              {session.weakPointNodeIds.map((id) => (
                                <span
                                  key={id}
                                  className={`stats-pill${
                                    weakSet.has(id) ? ' stats-pill--warn' : ''
                                  }`}
                                >
                                  {nodeById.get(id)?.title ?? id}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td>{session.notes || '—'}</td>
                        <td className="stats-mono stats-club-cr">
                          +{session.totalCredits} cr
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
