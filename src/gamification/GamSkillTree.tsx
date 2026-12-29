import { useEffect, useMemo, useState } from 'react'
import { ModalPortal, useIsMobile } from '../components/ModalPortal'
import { GAM_BRANCH_ORDER } from './physicalEngine'
import type { SkillNode } from './types'

export interface GamSkillTreeProps {
  skillNodes: SkillNode[]
  updateSkillNodeLevel: (
    nodeId: string,
    nextLevel: 0 | 1 | 2 | 3,
  ) => Promise<{ node: SkillNode; bossRewardAwarded: boolean } | null>
  toggleSkillNodeWeakPoint: (nodeId: string) => Promise<SkillNode | null>
  setMonthlyBossNode: (nodeId: string) => Promise<SkillNode | null>
  updateSkillNodeMetricNote: (nodeId: string, metricNote: string) => Promise<SkillNode | null>
}

type TreeFilter = 'all' | 'weak' | 'boss'

const LEVEL_META_LIST: ReadonlyArray<{
  level: 0 | 1 | 2 | 3
  glyph: string
  label: string
  shortLabel: string
}> = [
  { level: 0, glyph: '○', label: '0 Locked', shortLabel: 'Locked' },
  { level: 1, glyph: '◔', label: '1 Building', shortLabel: 'Building' },
  { level: 2, glyph: '◑', label: '2 Unlocked', shortLabel: 'Unlocked' },
  { level: 3, glyph: '■', label: '3 Mastered', shortLabel: 'Mastered' },
]

function getLevelMeta(level: 0 | 1 | 2 | 3) {
  switch (level) {
    case 0:
      return { glyph: '○', label: '0 Locked', shortLabel: 'Locked' }
    case 1:
      return { glyph: '◔', label: '1 Building', shortLabel: 'Building' }
    case 2:
      return { glyph: '◑', label: '2 Unlocked', shortLabel: 'Unlocked' }
    case 3:
      return { glyph: '■', label: '3 Mastered', shortLabel: 'Mastered' }
  }
}

export function GamSkillTree({
  skillNodes,
  updateSkillNodeLevel,
  toggleSkillNodeWeakPoint,
  setMonthlyBossNode,
  updateSkillNodeMetricNote,
}: GamSkillTreeProps) {
  const isMobile = useIsMobile()
  const [filter, setFilter] = useState<TreeFilter>('all')
  const [editMode, setEditMode] = useState<boolean>(false)
  const canEdit = editMode && !isMobile
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [metricNoteDraft, setMetricNoteDraft] = useState<string>('')
  const [inspectorBusy, setInspectorBusy] = useState<boolean>(false)
  const [inspectorFeedback, setInspectorFeedback] = useState<string>('')

  const gamNodes = useMemo(
    () => skillNodes.filter((n) => n.tree === 'gam'),
    [skillNodes],
  )

  const counts = useMemo(() => {
    let mastered = 0
    let unlocked = 0
    let building = 0
    let locked = 0
    for (const node of gamNodes) {
      if (node.level === 3) mastered += 1
      else if (node.level === 2) unlocked += 1
      else if (node.level === 1) building += 1
      else locked += 1
    }
    return { mastered, unlocked, building, locked }
  }, [gamNodes])

  const activeBoss = useMemo(
    () => gamNodes.find((n) => n.isMonthlyBoss) ?? null,
    [gamNodes],
  )

  const selectedNode = useMemo(
    () => (selectedNodeId ? gamNodes.find((n) => n.id === selectedNodeId) ?? null : null),
    [gamNodes, selectedNodeId],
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

  const branchGroups = useMemo(() => {
    const matchesFilter = (n: SkillNode): boolean => {
      if (filter === 'weak') return n.isWeakPoint
      if (filter === 'boss') return n.isMonthlyBoss
      return true
    }

    const groups: Array<{ branch: string; nodes: SkillNode[] }> = []
    for (const branch of GAM_BRANCH_ORDER) {
      const list = gamNodes.filter((n) => n.branch === branch && matchesFilter(n))
      if (list.length > 0) groups.push({ branch, nodes: list })
    }
    const known = new Set<string>(GAM_BRANCH_ORDER)
    const extra = gamNodes.filter((n) => !known.has(n.branch) && matchesFilter(n))
    if (extra.length > 0) groups.push({ branch: 'Other', nodes: extra })
    return groups
  }, [gamNodes, filter])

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

  return (
    <div className="stats-subview">
      {/* ── Header & Controls ────────────────────────────────────────────────────────────── */}
      <article className="stats-panel stats-panel--featured">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">GAM Skill Tree</h2>
          </div>
          <div className="stats-panel__head-right">
            {activeBoss ? (
              <span className="stats-pill stats-pill--warn">
                Monthly Boss: {activeBoss.title} ·{' '}
                {activeBoss.masteredRewardClaimed ? 'Bonus claimed' : '+50 cr on Mastered'}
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
            </div>

            <div className="stats-chip-row" role="tablist" aria-label="Skill tree filter">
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
        </div>
      </article>

      {/* ── Visual Skill Tree Grid ───────────────────────────────────────────────────────── */}
      {branchGroups.length === 0 ? (
        <article className="stats-panel">
          <div className="stats-panel__body">
            <span className="stats-label">NO MATCHING SKILL NODES</span>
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

      {/* ── Node Inspector Modal / Mobile Bottom Sheet ───────────────────────────────────── */}
      {selectedNode && (
        <ModalPortal>
        <div
          className="stats-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Skill Node Inspector: ${selectedNode.title}`}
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
