import { useEffect, useMemo, useState } from 'react'
import { ModalPortal, useIsMobile } from '../components/ModalPortal'
import { addLocalDays, toLocalIsoDate } from './engine'
import { getIoaiBranchOrder, IOAI_DIFFICULTY_CREDITS } from './knowledgeEngine'
import type { CreditLedgerEntry, IoaiDeliverable, IoaiDifficulty, SkillNode } from './types'

export interface IoaiPanelProps {
  skillNodes: SkillNode[]
  ioaiDeliverables: IoaiDeliverable[]
  ledger?: CreditLedgerEntry[]
  updateSkillNodeLevel: (
    nodeId: string,
    nextLevel: 0 | 1 | 2 | 3,
  ) => Promise<{ node: SkillNode; bossRewardAwarded: boolean } | null>
  toggleSkillNodeWeakPoint: (nodeId: string) => Promise<SkillNode | null>
  setMonthlyBossNode: (nodeId: string) => Promise<SkillNode | null>
  updateSkillNodeMetricNote: (nodeId: string, metricNote: string) => Promise<SkillNode | null>
  addSkillNode: (input: {
    tree: 'gam' | 'ioai'
    branch: string
    title: string
    metricNote?: string
    isWeakPoint?: boolean
  }) => Promise<SkillNode>
  deleteSkillNode: (nodeId: string) => Promise<boolean>
  logIoaiDeliverable: (input: {
    title: string
    nodeId?: string | null
    metricObtained: string
    linkUrl?: string
    durationMinutes?: number
    difficulty: IoaiDifficulty
    notes?: string
    date?: string
  }) => Promise<IoaiDeliverable>
}

type TreeFilter = 'all' | 'weak' | 'boss'

const CUSTOM_BRANCH_VALUE = '__custom__'

const LEVEL_META_LIST: ReadonlyArray<{
  level: 0 | 1 | 2 | 3
  glyph: string
  label: string
}> = [
  { level: 0, glyph: '○', label: '0 Locked' },
  { level: 1, glyph: '◔', label: '1 Building' },
  { level: 2, glyph: '◑', label: '2 Unlocked' },
  { level: 3, glyph: '■', label: '3 Mastered' },
]

const DIFFICULTY_OPTIONS: ReadonlyArray<{
  id: IoaiDifficulty
  label: string
  credits: number
}> = [
  { id: 'standard', label: 'Standard', credits: IOAI_DIFFICULTY_CREDITS.standard },
  { id: 'hard', label: 'Hard', credits: IOAI_DIFFICULTY_CREDITS.hard },
  { id: 'olympiad', label: 'Olympiad', credits: IOAI_DIFFICULTY_CREDITS.olympiad },
]

const SAMPLE_AGENT_JSON = JSON.stringify(
  {
    title: '...',
    metricObtained: '...',
    difficulty: 'hard',
    externalId: '...',
  },
  null,
  2,
)

function getLevelMeta(level: 0 | 1 | 2 | 3) {
  switch (level) {
    case 0:
      return { glyph: '○', label: '0 Locked' }
    case 1:
      return { glyph: '◔', label: '1 Building' }
    case 2:
      return { glyph: '◑', label: '2 Unlocked' }
    case 3:
      return { glyph: '■', label: '3 Mastered' }
  }
}

function isSafeHttpUrl(raw: string): boolean {
  const trimmed = raw.trim()
  return /^https?:\/\/\S+$/i.test(trimmed)
}

export function IoaiPanel({
  skillNodes,
  ioaiDeliverables,
  ledger = [],
  updateSkillNodeLevel,
  toggleSkillNodeWeakPoint,
  setMonthlyBossNode,
  updateSkillNodeMetricNote,
  addSkillNode,
  deleteSkillNode,
  logIoaiDeliverable,
}: IoaiPanelProps) {
  const isMobile = useIsMobile()
  const [filter, setFilter] = useState<TreeFilter>('all')
  const [editMode, setEditMode] = useState(false)
  const canEdit = editMode && !isMobile
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [metricNoteDraft, setMetricNoteDraft] = useState('')
  const [inspectorBusy, setInspectorBusy] = useState(false)
  const [inspectorFeedback, setInspectorFeedback] = useState('')

  // Add IOAI Node form (visible in Edit mode)
  const ioaiNodes = useMemo(
    () => skillNodes.filter((n) => n.tree === 'ioai'),
    [skillNodes],
  )
  const branchOrder = useMemo(() => getIoaiBranchOrder(ioaiNodes), [ioaiNodes])

  const [newBranchChoice, setNewBranchChoice] = useState<string>(branchOrder[0] ?? 'Math for ML')
  const [customBranch, setCustomBranch] = useState('')
  const [newTitle, setNewTitle] = useState('')
  const [newCriterion, setNewCriterion] = useState('')
  const [newWeakPoint, setNewWeakPoint] = useState(false)
  const [addNodeBusy, setAddNodeBusy] = useState(false)
  const [addNodeError, setAddNodeError] = useState('')

  // Deliverable logger state
  const [delFormOpen, setDelFormOpen] = useState(false)
  const [delTitle, setDelTitle] = useState('')
  const [delNodeId, setDelNodeId] = useState<string>('')
  const [delMetric, setDelMetric] = useState('')
  const [delLink, setDelLink] = useState('')
  const [delDuration, setDelDuration] = useState('')
  const [delDifficulty, setDelDifficulty] = useState<IoaiDifficulty>('standard')
  const [delNotes, setDelNotes] = useState('')
  const [delBusy, setDelBusy] = useState(false)
  const [delError, setDelError] = useState('')
  const [delBanner, setDelBanner] = useState('')

  // Agent endpoint copy feedback
  const [copiedJson, setCopiedJson] = useState(false)

  useEffect(() => {
    if (
      newBranchChoice !== CUSTOM_BRANCH_VALUE &&
      branchOrder.length > 0 &&
      !branchOrder.includes(newBranchChoice)
    ) {
      setNewBranchChoice(branchOrder[0]!)
    }
  }, [branchOrder, newBranchChoice])

  const counts = useMemo(() => {
    let mastered = 0
    let unlocked = 0
    let building = 0
    let locked = 0
    for (const node of ioaiNodes) {
      if (node.level === 3) mastered += 1
      else if (node.level === 2) unlocked += 1
      else if (node.level === 1) building += 1
      else locked += 1
    }
    return { mastered, unlocked, building, locked }
  }, [ioaiNodes])

  const activeBoss = useMemo(
    () => ioaiNodes.find((n) => n.isMonthlyBoss) ?? null,
    [ioaiNodes],
  )

  const selectedNode = useMemo(
    () => (selectedNodeId ? ioaiNodes.find((n) => n.id === selectedNodeId) ?? null : null),
    [ioaiNodes, selectedNodeId],
  )

  const nodeById = useMemo(
    () => new Map(ioaiNodes.map((n) => [n.id, n])),
    [ioaiNodes],
  )

  useEffect(() => {
    if (selectedNode) {
      setMetricNoteDraft(selectedNode.metricNote)
      setInspectorFeedback('')
    }
  }, [selectedNode?.id, selectedNode?.metricNote])

  // Capture-phase Escape closes Inspector cleanly without navigating to Home
  useEffect(() => {
    if (!selectedNode) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        setSelectedNodeId(null)
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [selectedNode])

  const timedPracticeSummary = useMemo(() => {
    const todayIso = toLocalIsoDate()
    const windowStartIso = toLocalIsoDate(addLocalDays(new Date(), -13))
    let totalMinutes = 0
    let window14Minutes = 0

    const entries = ledger
      .filter((entry) => entry.meta?.source === 'timed_practice')
      .map((entry) => {
        const rawCategory =
          typeof entry.meta?.category === 'string' ? entry.meta.category.toUpperCase() : 'IOAI'
        const category = rawCategory === 'ALGORITHMS' ? 'ALGORITHMS' : 'IOAI'
        const minutes =
          typeof entry.meta?.minutes === 'number' && Number.isFinite(entry.meta.minutes)
            ? Math.max(0, Math.round(entry.meta.minutes))
            : 0
        const title = entry.label.replace(/^IOAI timed practice \([^)]+\):\s*/i, '').trim() || entry.label
        totalMinutes += minutes
        if (entry.date >= windowStartIso && entry.date <= todayIso) {
          window14Minutes += minutes
        }
        return {
          id: entry.id,
          date: entry.date,
          category,
          title,
          minutes,
          credits: entry.amount,
        }
      })

    return {
      entries,
      recent: entries.slice(0, 12),
      totalMinutes,
      window14Minutes,
      sessionCount: entries.length,
    }
  }, [ledger])

  const branchGroups = useMemo(() => {
    const matchesFilter = (n: SkillNode): boolean => {
      if (filter === 'weak') return n.isWeakPoint
      if (filter === 'boss') return n.isMonthlyBoss
      return true
    }

    const groups: Array<{ branch: string; nodes: SkillNode[] }> = []
    for (const branch of branchOrder) {
      const list = ioaiNodes.filter((n) => n.branch === branch && matchesFilter(n))
      if (list.length > 0) groups.push({ branch, nodes: list })
    }
    return groups
  }, [ioaiNodes, branchOrder, filter])

  const handleAddNode = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (addNodeBusy) return
    const resolvedBranch =
      newBranchChoice === CUSTOM_BRANCH_VALUE ? customBranch.trim() : newBranchChoice.trim()
    const cleanTitle = newTitle.trim()
    if (!resolvedBranch) {
      setAddNodeError('Branch is required.')
      return
    }
    if (!cleanTitle) {
      setAddNodeError('Node title is required.')
      return
    }
    setAddNodeBusy(true)
    setAddNodeError('')
    try {
      await addSkillNode({
        tree: 'ioai',
        branch: resolvedBranch,
        title: cleanTitle,
        metricNote: newCriterion.trim(),
        isWeakPoint: newWeakPoint,
      })
      setNewTitle('')
      setNewCriterion('')
      setNewWeakPoint(false)
      if (newBranchChoice === CUSTOM_BRANCH_VALUE) {
        setNewBranchChoice(resolvedBranch)
        setCustomBranch('')
      }
    } catch (err) {
      setAddNodeError(err instanceof Error ? err.message : 'Unable to add node.')
    } finally {
      setAddNodeBusy(false)
    }
  }

  const handleSelectLevel = async (level: 0 | 1 | 2 | 3): Promise<void> => {
    if (!selectedNode || inspectorBusy) return
    setInspectorBusy(true)
    setInspectorFeedback('')
    try {
      const res = await updateSkillNodeLevel(selectedNode.id, level)
      if (res?.bossRewardAwarded) {
        setInspectorFeedback('Monthly Boss Mastered · +50 cr awarded!')
      }
    } finally {
      setInspectorBusy(false)
    }
  }

  const handleToggleWeak = async (): Promise<void> => {
    if (!selectedNode || inspectorBusy) return
    setInspectorBusy(true)
    setInspectorFeedback('')
    try {
      await toggleSkillNodeWeakPoint(selectedNode.id)
    } finally {
      setInspectorBusy(false)
    }
  }

  const handleSetBoss = async (): Promise<void> => {
    if (!selectedNode || inspectorBusy) return
    setInspectorBusy(true)
    setInspectorFeedback('')
    try {
      await setMonthlyBossNode(selectedNode.id)
    } finally {
      setInspectorBusy(false)
    }
  }

  const handleSaveMetricNote = async (): Promise<void> => {
    if (!selectedNode || inspectorBusy) return
    setInspectorBusy(true)
    setInspectorFeedback('')
    try {
      await updateSkillNodeMetricNote(selectedNode.id, metricNoteDraft)
      setInspectorFeedback('Criterion saved')
    } finally {
      setInspectorBusy(false)
    }
  }

  const handleDeleteNode = async (): Promise<void> => {
    if (!selectedNode || inspectorBusy) return
    setInspectorBusy(true)
    setInspectorFeedback('')
    try {
      await deleteSkillNode(selectedNode.id)
      setSelectedNodeId(null)
    } finally {
      setInspectorBusy(false)
    }
  }

  const handleLogDeliverable = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (delBusy) return
    const cleanTitle = delTitle.trim()
    const cleanMetric = delMetric.trim()
    if (!cleanTitle || !cleanMetric) {
      setDelError('Title and metric obtained are required.')
      return
    }
    const parsedDur = delDuration.trim() ? Number.parseInt(delDuration.trim(), 10) : 0
    setDelBusy(true)
    setDelError('')
    setDelBanner('')
    try {
      const created = await logIoaiDeliverable({
        title: cleanTitle,
        nodeId: delNodeId || null,
        metricObtained: cleanMetric,
        linkUrl: delLink.trim(),
        durationMinutes: Number.isFinite(parsedDur) && parsedDur > 0 ? parsedDur : 0,
        difficulty: delDifficulty,
        notes: delNotes.trim(),
      })
      setDelTitle('')
      setDelNodeId('')
      setDelMetric('')
      setDelLink('')
      setDelDuration('')
      setDelNotes('')
      setDelBanner(`Deliverable logged · +${created.creditsAwarded} cr`)
      setDelFormOpen(false)
    } catch (err) {
      setDelError(err instanceof Error ? err.message : 'Unable to log deliverable.')
    } finally {
      setDelBusy(false)
    }
  }

  const handleCopyJson = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(SAMPLE_AGENT_JSON)
      setCopiedJson(true)
      window.setTimeout(() => setCopiedJson(false), 1800)
    } catch {
      setCopiedJson(false)
    }
  }

  return (
    <div className="stats-subview">
      {/* ── Card 1: Editable Technical Skill Tree ────────────────────────────────────────── */}
      <article className="stats-panel stats-panel--featured">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">IOAI Technical Skill Tree</h2>
          </div>
          <div className="stats-panel__head-right">
            {activeBoss ? (
              <span className="stats-pill stats-pill--warn">
                Monthly Boss: {activeBoss.title} ·{' '}
                {activeBoss.masteredRewardClaimed ? 'Bonus Claimed' : '+50 cr on Mastered'}
              </span>
            ) : (
              <span className="stats-pill">No Monthly Boss set</span>
            )}
            {!isMobile && (
              <button
                type="button"
                className={`stats-btn${editMode ? ' is-active' : ' stats-btn--ghost'}`}
                aria-pressed={editMode}
                onClick={() => setEditMode((v) => !v)}
              >
                {editMode ? 'Done' : 'Edit'}
              </button>
            )}
          </div>
        </div>

        <div className="stats-panel__body">
          {isMobile && (
            <div className="stats-desktop-only-note" role="note">
              Skill tree editing is available on desktop.
            </div>
          )}
          <div className="stats-alerts-row">
            <div className="stats-badges-cluster">
              <span className="stats-pill stats-pill--healthy">
                Mastered · {counts.mastered}
              </span>
              <span className="stats-pill">Unlocked · {counts.unlocked}</span>
              <span className="stats-pill stats-pill--warn">
                Building · {counts.building}
              </span>
              <span className="stats-pill">Locked · {counts.locked}</span>
              <span className="stats-pill stats-pill--healthy">
                Timed Practice · {timedPracticeSummary.window14Minutes}m (14d) ·{' '}
                {timedPracticeSummary.totalMinutes}m total · {timedPracticeSummary.sessionCount}{' '}
                {timedPracticeSummary.sessionCount === 1 ? 'session' : 'sessions'}
              </span>
            </div>

            <div className="stats-chip-row" role="tablist" aria-label="IOAI tree filter">
              {(
                [
                  { id: 'all', label: 'All Branches' },
                  { id: 'weak', label: 'Weak Points' },
                  { id: 'boss', label: 'Monthly Boss' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={filter === tab.id}
                  className={`stats-chip${filter === tab.id ? ' is-active' : ''}`}
                  onClick={() => setFilter(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {canEdit && (
            <form className="stats-inline-box" onSubmit={(e) => void handleAddNode(e)}>
              <div className="stats-label">+ Add IOAI Node</div>
              <div className="stats-ioai-add-grid">
                <select
                  aria-label="IOAI branch"
                  className="stats-select"
                  value={newBranchChoice}
                  onChange={(e) => setNewBranchChoice(e.target.value)}
                >
                  {branchOrder.map((branch) => (
                    <option key={branch} value={branch}>
                      {branch}
                    </option>
                  ))}
                  <option value={CUSTOM_BRANCH_VALUE}>Custom branch…</option>
                </select>

                {newBranchChoice === CUSTOM_BRANCH_VALUE && (
                  <input
                    type="text"
                    className="stats-input"
                    placeholder="Custom branch name…"
                    aria-label="Custom branch name"
                    value={customBranch}
                    onChange={(e) => setCustomBranch(e.target.value)}
                  />
                )}

                <input
                  type="text"
                  className="stats-input"
                  placeholder="Node title…"
                  aria-label="IOAI node title"
                  value={newTitle}
                  onChange={(e) => {
                    setNewTitle(e.target.value)
                    if (addNodeError) setAddNodeError('')
                  }}
                />

                <input
                  type="text"
                  className="stats-input"
                  placeholder="Metric criterion…"
                  aria-label="Metric criterion"
                  value={newCriterion}
                  onChange={(e) => setNewCriterion(e.target.value)}
                />

                <button
                  type="button"
                  aria-pressed={newWeakPoint}
                  className={`stats-chip${newWeakPoint ? ' is-warn' : ''}`}
                  onClick={() => setNewWeakPoint((v) => !v)}
                >
                  Weak Point: {newWeakPoint ? 'On' : 'Off'}
                </button>

                <button
                  type="submit"
                  className="stats-btn stats-btn--accent"
                  disabled={addNodeBusy}
                >
                  {addNodeBusy ? 'Adding…' : 'Add Node'}
                </button>
              </div>
              {addNodeError && (
                <div className="stats-preview-bar is-neg">{addNodeError}</div>
              )}
            </form>
          )}
        </div>
      </article>

      {/* ── Visual Branch Grid ───────────────────────────────────────────────────────────── */}
      {branchGroups.length === 0 ? (
        <article className="stats-panel">
          <div className="stats-panel__body">
            <span className="stats-label">NO MATCHING IOAI NODES</span>
          </div>
        </article>
      ) : (
        <div className="stats-tree-grid">
          {branchGroups.map((group) => (
            <article key={group.branch} className="stats-panel stats-tree-branch">
              <div className="stats-panel__head">
                <div className="stats-panel__title-wrap">
                  <span className="stats-panel__glyph" aria-hidden="true" />
                  <h3 className="stats-panel__title">{group.branch}</h3>
                </div>
                <span className="stats-pill">
                  {group.nodes.filter((n) => n.level === 3).length}/{group.nodes.length}
                </span>
              </div>

              <div className="stats-panel__body">
                <div className="stats-tree-chain">
                  {group.nodes.map((node, idx) => {
                    const meta = getLevelMeta(node.level)
                    const isSelected = selectedNodeId === node.id
                    return (
                      <div key={node.id} className="stats-tree-step">
                        {idx > 0 && (
                          <div className="stats-tree-connector" aria-hidden="true" />
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedNodeId(node.id)}
                          className={`stats-tree-node is-level-${node.level}${
                            isSelected ? ' is-selected' : ''
                          }${node.isMonthlyBoss ? ' is-boss' : ''}`}
                        >
                          <div className="stats-tree-node__top">
                            <span className="stats-tree-node__glyph" aria-hidden="true">
                              {meta.glyph}
                            </span>
                            <span className="stats-tree-node__title">{node.title}</span>
                          </div>

                          <div className="stats-tree-node__meta">
                            <span className="stats-pill">{meta.label}</span>
                            {node.isWeakPoint && (
                              <span className="stats-pill stats-pill--warn">
                                WEAK POINT
                              </span>
                            )}
                            {node.isMonthlyBoss && (
                              <span className="stats-pill stats-pill--healthy">
                                BOSS
                              </span>
                            )}
                          </div>
                        </button>
                      </div>
                    )
                  })}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* ── Card 2: Objective Deliverables Logger ────────────────────────────────────────── */}
      <article className="stats-panel">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">Objective Deliverables Logger</h2>
          </div>
          <div className="stats-panel__head-right">
            <span className="stats-pill stats-pill--healthy">+25 / +32 / +40 cr</span>
            <button
              type="button"
              className="stats-btn stats-btn--accent"
              aria-expanded={delFormOpen}
              onClick={() => {
                setDelFormOpen((v) => !v)
                setDelError('')
              }}
            >
              {delFormOpen ? 'Close' : '+ Log Deliverable'}
            </button>
          </div>
        </div>

        <div className="stats-panel__body">
          {delBanner && !delFormOpen && (
            <div className="stats-preview-bar">{delBanner}</div>
          )}

          {delFormOpen && (
            <>
              <form className="stats-deliverable-form" onSubmit={(e) => void handleLogDeliverable(e)}>
            <div className="stats-custom-grid">
              <div className="stats-field">
                <label className="stats-label" htmlFor="ioai-del-title">
                  Title
                </label>
                <input
                  id="ioai-del-title"
                  type="text"
                  className="stats-input"
                  placeholder="Baseline CNN on CIFAR-10…"
                  value={delTitle}
                  onChange={(e) => {
                    setDelTitle(e.target.value)
                    if (delError) setDelError('')
                  }}
                />
              </div>

              <div className="stats-field">
                <label className="stats-label" htmlFor="ioai-del-node">
                  Linked IOAI Node
                </label>
                <select
                  id="ioai-del-node"
                  className="stats-select"
                  value={delNodeId}
                  onChange={(e) => setDelNodeId(e.target.value)}
                >
                  <option value="">None (general deliverable)</option>
                  {ioaiNodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.branch} · {n.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="stats-field">
                <label className="stats-label" htmlFor="ioai-del-metric">
                  Metric Obtained
                </label>
                <input
                  id="ioai-del-metric"
                  type="text"
                  className="stats-input"
                  placeholder="Val F1: 0.914"
                  value={delMetric}
                  onChange={(e) => {
                    setDelMetric(e.target.value)
                    if (delError) setDelError('')
                  }}
                />
              </div>

              <div className="stats-field">
                <label className="stats-label" htmlFor="ioai-del-link">
                  Notebook / Repo URL
                </label>
                <input
                  id="ioai-del-link"
                  type="url"
                  className="stats-input"
                  placeholder="https://github.com/..."
                  value={delLink}
                  onChange={(e) => setDelLink(e.target.value)}
                />
              </div>

              <div className="stats-field">
                <label className="stats-label" htmlFor="ioai-del-duration">
                  Duration (min)
                </label>
                <input
                  id="ioai-del-duration"
                  type="number"
                  min="0"
                  step="5"
                  className="stats-input"
                  placeholder="90"
                  value={delDuration}
                  onChange={(e) => setDelDuration(e.target.value)}
                />
              </div>

              <div className="stats-field">
                <label className="stats-label" htmlFor="ioai-del-notes">
                  Notes (optional)
                </label>
                <input
                  id="ioai-del-notes"
                  type="text"
                  className="stats-input"
                  placeholder="Key ablation or error fix…"
                  value={delNotes}
                  onChange={(e) => setDelNotes(e.target.value)}
                />
              </div>
            </div>

            <div className="stats-field">
              <span className="stats-label">Difficulty</span>
              <div className="stats-chip-row">
                {DIFFICULTY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={delDifficulty === opt.id}
                    className={`stats-chip${delDifficulty === opt.id ? ' is-active' : ''}`}
                    onClick={() => setDelDifficulty(opt.id)}
                  >
                    {opt.label} · +{opt.credits} cr
                  </button>
                ))}
              </div>
            </div>

            <div className="stats-alerts-row">
              <div>
                {delError && <span className="stats-pill stats-pill--debtor">{delError}</span>}
                {delBanner && (
                  <span className="stats-pill stats-pill--healthy">{delBanner}</span>
                )}
              </div>
              <button
                type="submit"
                className="stats-btn stats-btn--accent"
                disabled={delBusy || !delTitle.trim() || !delMetric.trim()}
              >
                {delBusy ? 'Logging…' : 'Log Deliverable'}
              </button>
            </div>
          </form>
              <div className="stats-divider" />
            </>
          )}

          {ioaiDeliverables.length === 0 ? (
            <div className="stats-label">NO IOAI DELIVERABLES LOGGED</div>
          ) : (
            <div className="stats-history-list">
              {ioaiDeliverables.map((item) => {
                const linkedNode = item.nodeId ? nodeById.get(item.nodeId) : undefined
                const validHref = isSafeHttpUrl(item.linkUrl)
                return (
                  <div key={item.id} className="stats-deliverable-row">
                    <div className="stats-deliverable-row__main">
                      <div className="stats-badges-cluster">
                        <span className="stats-mono stats-label">{item.date}</span>
                        <span className="stats-deliverable-row__title">{item.title}</span>
                        <span className="stats-pill stats-pill--healthy">
                          {item.metricObtained}
                        </span>
                        <span className="stats-pill">{item.difficulty}</span>
                        {item.durationMinutes > 0 && (
                          <span className="stats-pill">{item.durationMinutes}m</span>
                        )}
                        {linkedNode && (
                          <span className="stats-pill">{linkedNode.title}</span>
                        )}
                      </div>
                      {item.notes && (
                        <div className="stats-deliverable-row__notes">{item.notes}</div>
                      )}
                    </div>

                    <div className="stats-panel__head-right">
                      {validHref && (
                        <a
                          href={item.linkUrl.trim()}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="stats-btn stats-btn--ghost"
                        >
                          Open Link →
                        </a>
                      )}
                      <span className="stats-pill stats-pill--healthy">
                        +{item.creditsAwarded} cr
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </article>

      {/* ── Card 3: Timed Practice Activity ──────────────────────────────────────────────── */}
      <article className="stats-panel">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">Timed Practice Activity</h2>
          </div>
          <div className="stats-panel__head-right">
            <span className="stats-pill stats-pill--healthy">
              14d · {timedPracticeSummary.window14Minutes}m
            </span>
            <span className="stats-pill">
              Total · {timedPracticeSummary.totalMinutes}m ({timedPracticeSummary.sessionCount})
            </span>
          </div>
        </div>

        <div className="stats-panel__body">
          {timedPracticeSummary.recent.length === 0 ? (
            <div className="stats-label">
              NO TIMED IOAI OR ALGORITHMS PRACTICE LOGGED YET
            </div>
          ) : (
            <div className="stats-ioai-activity-list">
              {timedPracticeSummary.recent.map((item) => (
                <div key={item.id} className="stats-ioai-activity-row">
                  <span className="stats-mono stats-label">{item.date}</span>
                  <span className="stats-pill">{item.category}</span>
                  <span className="stats-ioai-activity-title">{item.title}</span>
                  <span className="stats-pill">+{item.minutes}m</span>
                  <span className="stats-pill stats-pill--healthy">+{item.credits} CR</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </article>

      {/* ── Card 4: Collapsible Future IOAI Agent Endpoint ───────────────────────────────── */}
      <details className="stats-details">
        <summary className="stats-details__summary">
          Future IOAI Agent Endpoint
        </summary>
        <div className="stats-details__body">
          <div>POST /api/gamification/ioai-deliverable</div>
          <div>Authorization: Bearer &lt;DAILYOS_IOAI_TOKEN&gt;</div>
          <pre className="stats-code-pre">{SAMPLE_AGENT_JSON}</pre>
          <div>
            <button
              type="button"
              className="stats-btn"
              onClick={() => void handleCopyJson()}
            >
              {copiedJson ? 'Copied JSON' : 'Copy JSON'}
            </button>
          </div>
        </div>
      </details>

      {/* ── IOAI Node Inspector Modal / Mobile Bottom Sheet ──────────────────────────────── */}
      {selectedNode && (
        <ModalPortal>
        <div
          className="stats-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`IOAI Node Inspector: ${selectedNode.title}`}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSelectedNodeId(null)
          }}
        >
          <div className="stats-modal">
            <div className="stats-modal__head">
              <div className="stats-panel__title-wrap">
                <span className="stats-panel__glyph" aria-hidden="true" />
                <span className="stats-panel__title">{selectedNode.branch}</span>
              </div>
              <button
                type="button"
                className="stats-btn stats-btn--ghost"
                onClick={() => setSelectedNodeId(null)}
                aria-label="Close inspector"
              >
                [ × ]
              </button>
            </div>

            <div className="stats-modal__body">
              <div className="stats-inspector-title-row">
                <h3 className="stats-inspector-title">{selectedNode.title}</h3>
                <div className="stats-badges-cluster">
                  {selectedNode.isWeakPoint && (
                    <span className="stats-pill stats-pill--warn">WEAK POINT</span>
                  )}
                  {selectedNode.isMonthlyBoss && (
                    <span className="stats-pill stats-pill--healthy">BOSS</span>
                  )}
                </div>
              </div>

              <div className="stats-field">
                <span className="stats-label">Mastery State</span>
                <div className="stats-inspector-levels">
                  {LEVEL_META_LIST.map((item) => {
                    const active = selectedNode.level === item.level
                    return (
                      <button
                        key={item.level}
                        type="button"
                        disabled={inspectorBusy || isMobile}
                        className={`stats-chip${active ? ' is-active' : ''}`}
                        onClick={() => void handleSelectLevel(item.level)}
                      >
                        {item.glyph} {item.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="stats-field">
                <span className="stats-label">Objective Criterion</span>
                {canEdit ? (
                  <div className="stats-session-save-row">
                    <input
                      type="text"
                      className="stats-input"
                      aria-label="Objective criterion"
                      value={metricNoteDraft}
                      onChange={(e) => setMetricNoteDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          void handleSaveMetricNote()
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="stats-btn stats-btn--accent"
                      disabled={inspectorBusy}
                      onClick={() => void handleSaveMetricNote()}
                    >
                      Save
                    </button>
                  </div>
                ) : (
                  <div className="stats-preview-bar">
                    {selectedNode.metricNote || '—'}
                  </div>
                )}
              </div>

              <div className="stats-field">
                <span className="stats-label">Flags &amp; Monthly Boss</span>
                <div className="stats-chip-row">
                  <button
                    type="button"
                    disabled={inspectorBusy || isMobile}
                    aria-pressed={selectedNode.isWeakPoint}
                    className={`stats-chip${
                      selectedNode.isWeakPoint ? ' is-warn' : ''
                    }`}
                    onClick={() => void handleToggleWeak()}
                  >
                    Weak Point: {selectedNode.isWeakPoint ? 'Active' : 'Off'}
                  </button>

                  <button
                    type="button"
                    disabled={inspectorBusy || selectedNode.isMonthlyBoss || isMobile}
                    className={`stats-chip${
                      selectedNode.isMonthlyBoss ? ' is-active' : ''
                    }`}
                    onClick={() => void handleSetBoss()}
                  >
                    {selectedNode.isMonthlyBoss
                      ? selectedNode.masteredRewardClaimed
                        ? 'Monthly Boss · Bonus Claimed'
                        : 'Monthly Boss · +50 cr on Mastered'
                      : 'Set as Monthly Boss'}
                  </button>
                </div>
                {selectedNode.masteredRewardClaimed && (
                  <span className="stats-pill stats-pill--healthy">
                    Boss reward already claimed
                  </span>
                )}
              </div>

              {inspectorFeedback && (
                <div className="stats-preview-bar">{inspectorFeedback}</div>
              )}

              <div className="stats-modal__footer">
                {canEdit && (
                  <button
                    type="button"
                    className="stats-btn stats-btn--danger"
                    disabled={inspectorBusy}
                    onClick={() => void handleDeleteNode()}
                  >
                    Delete Node
                  </button>
                )}
                <button
                  type="button"
                  className="stats-btn"
                  onClick={() => setSelectedNodeId(null)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}
    </div>
  )
}
