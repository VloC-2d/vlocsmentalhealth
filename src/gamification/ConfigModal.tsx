import { useEffect, useState } from 'react'
import { ModalPortal } from '../components/ModalPortal'
import { HoldToConfirmButton } from '../components/MotionPrimitives'

export interface ConfigModalProps {
  open: boolean
  weeklyQuota: number
  freeCap: number
  onClose: () => void
  onSaveConfig: (input: { weeklyQuota: number; freeCap: number }) => Promise<void>
  onResetStats?: () => Promise<void>
}

const SHORTCUT_PAYLOAD = '{ "minutes": 45 }'

export function ConfigModal({
  open,
  weeklyQuota,
  freeCap,
  onClose,
  onSaveConfig,
  onResetStats,
}: ConfigModalProps) {
  const [quotaDraft, setQuotaDraft] = useState(String(weeklyQuota))
  const [freeCapDraft, setFreeCapDraft] = useState(String(freeCap))
  const [saving, setSaving] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [savedFlag, setSavedFlag] = useState(false)
  const [copiedJson, setCopiedJson] = useState(false)
  const [formError, setFormError] = useState('')

  useEffect(() => {
    if (!open) return
    setQuotaDraft(String(weeklyQuota))
    setFreeCapDraft(String(freeCap))
    setSaving(false)
    setSavedFlag(false)
    setCopiedJson(false)
    setFormError('')
  }, [open, weeklyQuota, freeCap])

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

  const handleSave = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const parsedQuota = Number.parseFloat(quotaDraft)
    const parsedCap = Number.parseFloat(freeCapDraft)

    if (!Number.isFinite(parsedQuota) || parsedQuota < 0) {
      setFormError('Weekly Quota must be 0 or greater.')
      return
    }
    if (!Number.isFinite(parsedCap) || parsedCap < 0) {
      setFormError('Free Cap must be 0 or greater.')
      return
    }

    setSaving(true)
    setFormError('')
    try {
      await onSaveConfig({
        weeklyQuota: Math.round(parsedQuota),
        freeCap: Math.round(parsedCap * 100) / 100,
      })
      setSavedFlag(true)
      onClose()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save configuration.')
      setSaving(false)
    }
  }

  const handleCopyJson = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(SHORTCUT_PAYLOAD)
      setCopiedJson(true)
      window.setTimeout(() => setCopiedJson(false), 1800)
    } catch {
      setCopiedJson(false)
    }
  }

  return (
    <ModalPortal>
    <div
      className="stats-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="System Configuration"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="stats-modal">
        <div className="stats-modal__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">HUD / System Config</h2>
          </div>
          <button
            type="button"
            className="stats-btn stats-btn--ghost"
            onClick={onClose}
            aria-label="Close config modal"
          >
            [ × ]
          </button>
        </div>

        <form className="stats-modal__form" onSubmit={handleSave}>
          <div className="stats-modal__body">
            <div className="stats-config-section">
              <div className="stats-config-section__head">
                <span className="stats-label">System Thresholds</span>
              </div>

              <div className="stats-config-grid">
                <div className="stats-field">
                  <label className="stats-label" htmlFor="cfg-weekly-quota">
                    Weekly Quota (cr)
                  </label>
                  <input
                    id="cfg-weekly-quota"
                    type="number"
                    min="0"
                    step="5"
                    className="stats-input"
                    value={quotaDraft}
                    onChange={(e) => {
                      setQuotaDraft(e.target.value)
                      if (formError) setFormError('')
                      if (savedFlag) setSavedFlag(false)
                    }}
                  />
                </div>

                <div className="stats-field">
                  <label className="stats-label" htmlFor="cfg-free-cap">
                    Free Cap (€)
                  </label>
                  <input
                    id="cfg-free-cap"
                    type="number"
                    min="0"
                    step="1"
                    className="stats-input"
                    value={freeCapDraft}
                    onChange={(e) => {
                      setFreeCapDraft(e.target.value)
                      if (formError) setFormError('')
                      if (savedFlag) setSavedFlag(false)
                    }}
                  />
                </div>
              </div>
            </div>

            <div className="stats-divider" />

            <div className="stats-config-section">
              <div className="stats-config-section__head">
                <span className="stats-label">iOS Shortcut Endpoint</span>
              </div>
              <div className="stats-endpoint-box">
                <div className="stats-mono stats-endpoint-line">
                  POST /api/gamification/social-leak
                </div>
                <div className="stats-mono stats-endpoint-line">
                  Authorization: Bearer &lt;DAILYOS_SHORTCUT_TOKEN&gt;
                </div>
                <pre className="stats-code-pre">{SHORTCUT_PAYLOAD}</pre>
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
            </div>

            {onResetStats && (
              <>
                <div className="stats-divider" />

                <div className="stats-config-section">
                  <div className="stats-config-section__head">
                    <span className="stats-label">Reset Stats</span>
                  </div>
                  <p
                    className="stats-label"
                    style={{
                      margin: 0,
                      lineHeight: 1.5,
                      color: 'var(--text-secondary)',
                    }}
                  >
                    Resets credits, debt, comebacks, check-ins, streaks, and XP logs back to Day 0.
                    Planning, Study, Personal, Finances, gym routines, and Chess usernames stay intact.
                  </p>
                  <div>
                    <HoldToConfirmButton
                      holdMs={1200}
                      label={resetting ? 'Resetting…' : 'Hold to reset Stats'}
                      holdingLabel="Keep holding to reset…"
                      disabled={saving || resetting}
                      onConfirm={() => {
                        if (!onResetStats || resetting) return
                        setResetting(true)
                        setFormError('')
                        void onResetStats()
                          .catch((err) => {
                            setFormError(
                              err instanceof Error ? err.message : 'Failed to reset Stats.',
                            )
                          })
                          .finally(() => {
                            setResetting(false)
                          })
                      }}
                    />
                  </div>
                </div>
              </>
            )}

            {formError && <div className="stats-preview-bar is-neg">{formError}</div>}
          </div>

          <div className="stats-modal__footer">
            <button
              type="button"
              className="stats-btn stats-btn--ghost"
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="stats-btn stats-btn--accent"
              disabled={saving || resetting}
            >
              {saving ? 'Saving…' : savedFlag ? 'Saved' : 'Save Config'}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  )
}
