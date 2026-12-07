import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Card } from '../../components/Card'
import { fromISODate, monthKey, monthTitle, shortDate, todayISO, uid } from '../../lib/dates'
import { useDiskFile } from '../../lib/useDiskFile'
import type { FinancesFile, Transaction, TransactionType } from '../../types'

const EMPTY: FinancesFile = { currency: 'EUR', transactions: [] }

export function FinancesWidget() {
  const { data, update, status, error } = useDiskFile<FinancesFile>('finances', 'json', EMPTY)
  const [cursor, setCursor] = useState(() => new Date())
  const [isAdding, setIsAdding] = useState(false)
  const [type, setType] = useState<TransactionType>('expense')
  const [label, setLabel] = useState('')
  const [amount, setAmount] = useState('')
  const labelRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (isAdding) labelRef.current?.focus()
  }, [isAdding])

  const money = new Intl.NumberFormat('en-GB', { style: 'currency', currency: data.currency || 'EUR' })
  const key = monthKey(cursor)
  const monthTx = data.transactions
    .filter((t) => t.date.startsWith(key))
    .sort((a, b) => b.date.localeCompare(a.date))

  const income = monthTx.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  const expenses = monthTx.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0)
  const net = income - expenses

  const parsedAmount = Number(amount.replace(',', '.'))
  const valid = label.trim() !== '' && Number.isFinite(parsedAmount) && parsedAmount > 0

  const closeAdd = (): void => {
    setLabel('')
    setAmount('')
    setType('expense')
    setIsAdding(false)
  }

  const add = (e: FormEvent): void => {
    e.preventDefault()
    if (!valid) return
    const isCurrentMonth = key === monthKey(new Date())
    const tx: Transaction = {
      id: uid(),
      type,
      label: label.trim(),
      amount: Math.round(parsedAmount * 100) / 100,
      date: isCurrentMonth ? todayISO() : `${key}-01`,
    }
    update((prev) => ({ ...prev, transactions: [...prev.transactions, tx] }))
    closeAdd()
  }

  const onFormKeyDown = (e: KeyboardEvent<HTMLFormElement>): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      closeAdd()
    }
  }

  const remove = (id: string): void =>
    update((prev) => ({ ...prev, transactions: prev.transactions.filter((t) => t.id !== id) }))

  const shift = (delta: number): void =>
    setCursor((c) => new Date(c.getFullYear(), c.getMonth() + delta, 1))

  return (
    <Card
      index="07"
      title="FINANCES"
      className="span-4 finances"
      status={status}
      error={error}
      actions={
        <div className="panel__action-row">
          <div className="cal-nav">
            <button type="button" className="bracket-btn" onClick={() => shift(-1)} aria-label="Previous month">
              [ &lt; ]
            </button>
            <span className="cal-nav__title">{monthTitle.format(cursor).toUpperCase()}</span>
            <button type="button" className="bracket-btn" onClick={() => shift(1)} aria-label="Next month">
              [ &gt; ]
            </button>
          </div>
          <button
            type="button"
            className="bracket-btn"
            onClick={() => (isAdding ? closeAdd() : setIsAdding(true))}
          >
            {isAdding ? '[ × ]' : '[ + LOG ]'}
          </button>
        </div>
      }
    >
      <dl className="fin-summary">
        <div className="fin-summary__cell">
          <dt>INCOME</dt>
          <dd className="pos">{money.format(income)}</dd>
        </div>
        <div className="fin-summary__cell">
          <dt>EXPENSES</dt>
          <dd className="neg">{money.format(expenses)}</dd>
        </div>
        <div className="fin-summary__cell fin-summary__net">
          <dt>NET</dt>
          <dd className={net >= 0 ? 'pos' : 'neg'}>{money.format(net)}</dd>
        </div>
      </dl>

      {isAdding && (
        <form className="inline-disclosure inline-disclosure--stack" onSubmit={add} onKeyDown={onFormKeyDown}>
          <div className="inline-disclosure__meta">
            <div className="mode-toggle" role="radiogroup" aria-label="Transaction type">
              {(['expense', 'income'] as TransactionType[]).map((t) => (
                <button
                  type="button"
                  key={t}
                  role="radio"
                  aria-checked={type === t}
                  className={`bracket-btn${type === t ? ' is-selected' : ''}`}
                  onClick={() => setType(t)}
                >
                  [ {t.toUpperCase()} ]
                </button>
              ))}
            </div>
          </div>
          <div className="inline-disclosure__row">
            <input
              ref={labelRef}
              className="inline-input"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Movement label..."
              aria-label="Label"
            />
            <input
              className="inline-input inline-input--amount"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              inputMode="decimal"
              aria-label="Amount"
            />
            <button className="bracket-btn bracket-btn--accent" type="submit" disabled={!valid}>
              [ SAVE ]
            </button>
            <button className="bracket-btn" type="button" onClick={closeAdd}>
              [ × ]
            </button>
          </div>
        </form>
      )}

      {monthTx.length === 0 ? (
        <p className="empty">NO MOVEMENTS THIS MONTH</p>
      ) : (
        <ul className="tx-list">
          {monthTx.map((t) => (
            <li key={t.id} className="tx">
              <span className="mono-telemetry tx__date">
                {shortDate.format(fromISODate(t.date)).toUpperCase()}
              </span>
              <span className="tx__label">{t.label}</span>
              <span className={`tx__amt ${t.type === 'income' ? 'pos' : 'neg'}`}>
                {t.type === 'income' ? '+' : '−'}
                {money.format(t.amount)}
              </span>
              <button
                type="button"
                className="bracket-btn bracket-btn--danger"
                onClick={() => remove(t.id)}
                aria-label={`Delete ${t.label}`}
              >
                [ × ]
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
