import { useEffect, useRef, useState } from 'react'
import { ModalPortal } from '../components/ModalPortal'
import type { ShopReward } from './types'

export interface ShopDynamicPriceFactor {
  id: string
  label: string
  multiplier: number
  applied: boolean
  detail?: string
}

export interface ShopDynamicPrice {
  pricePerHour: number
  basePrice: number
  factors: ShopDynamicPriceFactor[]
}

export interface ShopModalProps {
  open: boolean
  creditsBalance: number
  dynamicPrice: ShopDynamicPrice
  activeComebackCount: number
  shopRewards: ShopReward[]
  onClose: () => void
  onSpendGamingHour: () => Promise<void>
  onCreateReward: (input: { title: string; costCredits: number }) => Promise<unknown>
  onPurchaseReward: (id: string) => Promise<unknown>
  onDeleteReward: (id: string) => Promise<unknown>
}

export function ShopModal({
  open,
  creditsBalance,
  dynamicPrice,
  activeComebackCount,
  shopRewards,
  onClose,
  onSpendGamingHour,
  onCreateReward,
  onPurchaseReward,
  onDeleteReward,
}: ShopModalProps) {
  const [gamingBusy, setGamingBusy] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [titleDraft, setTitleDraft] = useState('')
  const [costDraft, setCostDraft] = useState('40')
  const [createBusy, setCreateBusy] = useState(false)
  const [busyRewardId, setBusyRewardId] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ tone: 'accent' | 'warn' | 'neg'; text: string } | null>(
    null,
  )

  const titleInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setGamingBusy(false)
    setAddOpen(false)
    setTitleDraft('')
    setCostDraft('40')
    setCreateBusy(false)
    setBusyRewardId(null)
    setFeedback(null)
  }, [open])

  useEffect(() => {
    if (addOpen) {
      titleInputRef.current?.focus()
    }
  }, [addOpen])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [open, onClose])

  if (!open) return null

  const activeFactors = dynamicPrice.factors.filter(
    (f) => f.applied && Math.abs(f.multiplier - 1) > 0.001,
  )
  const willGoIntoDebt = creditsBalance < dynamicPrice.pricePerHour

  const handleSpendGaming = async (): Promise<void> => {
    if (gamingBusy) return
    setGamingBusy(true)
    setFeedback(null)
    try {
      await onSpendGamingHour()
      setFeedback({ tone: 'warn', text: `-${dynamicPrice.pricePerHour} CR · 1H GAMING` })
    } catch (err) {
      setFeedback({
        tone: 'neg',
        text: err instanceof Error ? err.message : 'Unable to purchase gaming hour.',
      })
    } finally {
      setGamingBusy(false)
    }
  }

  const handleCreateReward = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (createBusy) return
    const cleanTitle = titleDraft.trim()
    const parsedCost = Number.parseInt(costDraft, 10)
    if (!cleanTitle) {
      setFeedback({ tone: 'neg', text: 'Enter a reward title.' })
      titleInputRef.current?.focus()
      return
    }
    if (!Number.isFinite(parsedCost) || parsedCost <= 0) {
      setFeedback({ tone: 'neg', text: 'Cost must be a positive integer.' })
      return
    }

    setCreateBusy(true)
    setFeedback(null)
    try {
      await onCreateReward({ title: cleanTitle, costCredits: parsedCost })
      setTitleDraft('')
      setCostDraft('40')
      setAddOpen(false)
      setFeedback({ tone: 'accent', text: `REWARD CREATED · ${cleanTitle.toUpperCase()}` })
    } catch (err) {
      setFeedback({
        tone: 'neg',
        text: err instanceof Error ? err.message : 'Failed to create reward.',
      })
    } finally {
      setCreateBusy(false)
    }
  }

  const handleRedeem = async (reward: ShopReward): Promise<void> => {
    if (busyRewardId || creditsBalance < reward.costCredits) return
    setBusyRewardId(reward.id)
    setFeedback(null)
    try {
      await onPurchaseReward(reward.id)
      setFeedback({ tone: 'warn', text: `-${reward.costCredits} CR · ${reward.title.toUpperCase()}` })
    } catch (err) {
      setFeedback({
        tone: 'neg',
        text: err instanceof Error ? err.message : 'Unable to redeem reward.',
      })
    } finally {
      setBusyRewardId(null)
    }
  }

  const handleDelete = async (reward: ShopReward): Promise<void> => {
    if (busyRewardId) return
    setBusyRewardId(reward.id)
    setFeedback(null)
    try {
      await onDeleteReward(reward.id)
    } catch (err) {
      setFeedback({
        tone: 'neg',
        text: err instanceof Error ? err.message : 'Unable to delete reward.',
      })
    } finally {
      setBusyRewardId(null)
    }
  }

  return (
    <ModalPortal>
    <div
      className="stats-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Credits Shop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="stats-modal stats-shop-modal">
        <div className="stats-modal__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">SHOP</h2>
          </div>

          <div className="stats-shop-header-right">
            <span
              className={`stats-pill${
                creditsBalance < 0 ? ' stats-pill--debtor' : ' stats-pill--healthy'
              }`}
            >
              BALANCE: {creditsBalance} CR
            </span>
            <button
              type="button"
              className="stats-btn stats-btn--ghost stats-modal__close-btn"
              onClick={onClose}
              aria-label="Close shop"
            >
              ESC · ×
            </button>
          </div>
        </div>

        <div className="stats-modal__body">
          {feedback && (
            <div
              className={`stats-preview-bar${
                feedback.tone === 'neg'
                  ? ' is-neg'
                  : feedback.tone === 'warn'
                    ? ' is-warn'
                    : ''
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* ── Section 1: 1h Gaming ───────────────────────────────────────────────────── */}
          <section className="stats-shop-section" aria-label="1h Gaming">
            <div className="stats-shop-section__head">
              <span className="stats-label">1h Gaming</span>
              {activeComebackCount > 0 && (
                <span className="stats-pill stats-pill--debtor">
                  COMEBACK ACTIVE · 0H GAMING
                </span>
              )}
            </div>

            <div className="stats-shop-gaming-card">
              <div className="stats-shop-gaming-top">
                <div className="stats-gaming-rate">
                  {dynamicPrice.pricePerHour} cr/h
                </div>
                <button
                  type="button"
                  className={`stats-btn ${willGoIntoDebt ? 'stats-btn--danger' : 'stats-btn--accent'}`}
                  disabled={gamingBusy}
                  onClick={() => void handleSpendGaming()}
                >
                  {gamingBusy
                    ? 'Processing…'
                    : `Purchase 1h (-${dynamicPrice.pricePerHour} cr)`}
                </button>
              </div>

              {willGoIntoDebt && (
                <div className="stats-preview-bar is-warn">
                  Insufficient balance ({creditsBalance} cr) — purchase enters {creditsBalance - dynamicPrice.pricePerHour} cr debt.
                </div>
              )}

              {activeFactors.length > 0 && (
                <div className="stats-badges-cluster">
                  {activeFactors.map((f) => {
                    const isDiscount = f.multiplier < 1
                    return (
                      <span
                        key={f.id}
                        title={f.detail}
                        className={`stats-pill ${
                          isDiscount ? 'stats-pill--healthy' : 'stats-pill--warn'
                        }`}
                      >
                        {f.label} ×{f.multiplier}
                      </span>
                    )
                  })}
                </div>
              )}

              <details className="stats-details">
                <summary className="stats-details__summary">Details</summary>
                <div className="stats-details__body">
                  <div className="stats-factor-list">
                    <div className="stats-factor-item is-active">
                      <span>Base Rate</span>
                      <span>{dynamicPrice.basePrice} cr</span>
                    </div>
                    {dynamicPrice.factors.map((f) => {
                      const isActive = f.applied && Math.abs(f.multiplier - 1) > 0.001
                      const toneCls = !isActive
                        ? ''
                        : f.multiplier < 1
                          ? ' is-discount'
                          : ' is-surcharge'
                      return (
                        <div
                          key={f.id}
                          title={f.detail}
                          className={`stats-factor-item${isActive ? ' is-active' : ''}${toneCls}`}
                        >
                          <span>{f.label}</span>
                          <span>×{f.multiplier}</span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </details>
            </div>
          </section>

          <div className="stats-divider" />

          {/* ── Section 2: Custom Rewards ──────────────────────────────────────────────── */}
          <section className="stats-shop-section" aria-label="Custom Rewards">
            <div className="stats-shop-section__head">
              <span className="stats-label">Custom Rewards</span>
              <button
                type="button"
                className="stats-btn stats-btn--ghost"
                onClick={() => setAddOpen((prev) => !prev)}
              >
                {addOpen ? 'Cancel' : '+ Add Reward'}
              </button>
            </div>

            {addOpen && (
              <form className="stats-shop-add-form" onSubmit={(e) => void handleCreateReward(e)}>
                <input
                  ref={titleInputRef}
                  type="text"
                  className="stats-input"
                  placeholder="Reward title"
                  aria-label="Reward title"
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                />
                <input
                  type="number"
                  min="1"
                  step="1"
                  className="stats-input stats-input--compact"
                  placeholder="Cost (cr)"
                  aria-label="Cost in credits"
                  value={costDraft}
                  onChange={(e) => setCostDraft(e.target.value)}
                />
                <button
                  type="submit"
                  className="stats-btn stats-btn--accent"
                  disabled={createBusy}
                >
                  {createBusy ? 'Creating…' : 'Create'}
                </button>
              </form>
            )}

            {shopRewards.length === 0 ? (
              <div className="stats-shop-empty">No custom rewards yet.</div>
            ) : (
              <div className="stats-shop-reward-list">
                {shopRewards.map((reward) => {
                  const cannotAfford = creditsBalance < reward.costCredits
                  const isBusy = busyRewardId === reward.id
                  return (
                    <div key={reward.id} className="stats-shop-reward-row">
                      <div className="stats-shop-reward-row__info">
                        <span className="stats-shop-reward-row__title">{reward.title}</span>
                        <span className="stats-pill">{reward.costCredits} cr</span>
                      </div>
                      <div className="stats-shop-reward-row__actions">
                        <button
                          type="button"
                          className="stats-btn stats-btn--accent"
                          disabled={cannotAfford || Boolean(busyRewardId)}
                          onClick={() => void handleRedeem(reward)}
                        >
                          {isBusy ? 'Redeeming…' : `Redeem (-${reward.costCredits} cr)`}
                        </button>
                        <button
                          type="button"
                          className="stats-btn stats-btn--ghost stats-shop-del-btn"
                          disabled={Boolean(busyRewardId)}
                          onClick={() => void handleDelete(reward)}
                          aria-label={`Delete ${reward.title}`}
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
    </ModalPortal>
  )
}
