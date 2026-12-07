import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Card } from '../../components/Card'
import { uid } from '../../lib/dates'
import { useDiskFile } from '../../lib/useDiskFile'
import type { Priority, WishlistFile, WishlistItem } from '../../types'

const EMPTY: WishlistFile = { items: [] }
const PRIORITIES: Priority[] = ['high', 'mid', 'low']
const PRIORITY_RANK: Record<Priority, number> = { high: 0, mid: 1, low: 2 }

export function WishlistWidget() {
  const { data, update, status, error } = useDiskFile<WishlistFile>('wishlist', 'json', EMPTY)
  const [isAdding, setIsAdding] = useState(false)
  const [name, setName] = useState('')
  const [type, setType] = useState('')
  const [price, setPrice] = useState('')
  const [priority, setPriority] = useState<Priority>('mid')
  const [description, setDescription] = useState('')
  const nameRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (isAdding) nameRef.current?.focus()
  }, [isAdding])

  const money = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'EUR' })
  const items = [...data.items].sort(
    (a, b) => Number(a.bought) - Number(b.bought) || PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority],
  )
  const pendingTotal = data.items.filter((i) => !i.bought).reduce((s, i) => s + (i.price ?? 0), 0)

  const closeAdd = (): void => {
    setName('')
    setType('')
    setPrice('')
    setDescription('')
    setPriority('mid')
    setIsAdding(false)
  }

  const add = (e: FormEvent): void => {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    const parsed = Number(price.replace(',', '.'))
    const item: WishlistItem = {
      id: uid(),
      name: n,
      type: type.trim(),
      price: price.trim() && Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) / 100 : null,
      priority,
      description: description.trim(),
      bought: false,
    }
    update((prev) => ({ ...prev, items: [...prev.items, item] }))
    closeAdd()
  }

  const onFormKeyDown = (e: KeyboardEvent<HTMLFormElement>): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      closeAdd()
    }
  }

  const toggle = (id: string): void =>
    update((prev) => ({ ...prev, items: prev.items.map((i) => (i.id === id ? { ...i, bought: !i.bought } : i)) }))

  const remove = (id: string): void =>
    update((prev) => ({ ...prev, items: prev.items.filter((i) => i.id !== id) }))

  return (
    <Card
      index="09"
      title="WISHLIST"
      className="span-5 wishlist"
      status={status}
      error={error}
      actions={
        <div className="panel__action-row">
          {data.items.length > 0 && (
            <span className="mono-telemetry">PENDING {money.format(pendingTotal)}</span>
          )}
          <button
            type="button"
            className="bracket-btn"
            onClick={() => (isAdding ? closeAdd() : setIsAdding(true))}
          >
            {isAdding ? '[ × ]' : '[ + ADD ]'}
          </button>
        </div>
      }
    >
      {isAdding && (
        <form className="inline-disclosure inline-disclosure--stack" onSubmit={add} onKeyDown={onFormKeyDown}>
          <div className="inline-disclosure__row">
            <input
              ref={nameRef}
              className="inline-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Item name..."
              aria-label="Item name"
            />
            <input
              className="inline-input inline-input--compact"
              value={type}
              onChange={(e) => setType(e.target.value)}
              placeholder="Category"
              aria-label="Type"
            />
            <input
              className="inline-input inline-input--amount"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="EUR"
              inputMode="decimal"
              aria-label="Price"
            />
          </div>
          <div className="inline-disclosure__row">
            <input
              className="inline-input"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Note (optional)..."
              aria-label="Description"
            />
            <div className="mode-toggle" role="radiogroup" aria-label="Priority">
              {PRIORITIES.map((p) => (
                <button
                  type="button"
                  key={p}
                  role="radio"
                  aria-checked={priority === p}
                  className={`bracket-btn${priority === p ? ' is-selected' : ''}`}
                  onClick={() => setPriority(p)}
                >
                  [ {p.toUpperCase()} ]
                </button>
              ))}
            </div>
            <button className="bracket-btn bracket-btn--accent" type="submit" disabled={!name.trim()}>
              [ SAVE ]
            </button>
            <button className="bracket-btn" type="button" onClick={closeAdd}>
              [ × ]
            </button>
          </div>
        </form>
      )}

      {items.length === 0 ? (
        <p className="empty">NO WISHLIST ITEMS RECORDED</p>
      ) : (
        <div className="table-scroll">
          <table className="wl">
            <thead>
              <tr>
                <th aria-label="Bought" />
                <th>ITEM</th>
                <th>TYPE</th>
                <th className="num">PRICE</th>
                <th>PRIO</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id} className={i.bought ? 'is-done' : undefined}>
                  <td>
                    <label className="check check--solo">
                      <input
                        type="checkbox"
                        checked={i.bought}
                        onChange={() => toggle(i.id)}
                        aria-label={`Mark ${i.name} as bought`}
                      />
                      <span className="check__box" aria-hidden="true" />
                    </label>
                  </td>
                  <td>
                    <span className="wl__name">{i.name}</span>
                    {i.description && <span className="wl__desc">{i.description}</span>}
                  </td>
                  <td>{i.type && <span className="tag">{i.type.toUpperCase()}</span>}</td>
                  <td className="num">{i.price !== null ? money.format(i.price) : '—'}</td>
                  <td>
                    <span className={`tag tag--${i.priority}`}>{i.priority.toUpperCase()}</span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="bracket-btn bracket-btn--danger"
                      onClick={() => remove(i.id)}
                      aria-label={`Delete ${i.name}`}
                    >
                      [ × ]
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
