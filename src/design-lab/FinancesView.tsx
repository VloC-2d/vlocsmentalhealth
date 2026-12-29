import { useEffect, useMemo, useRef, useState } from 'react'
import { ModalPortal } from '../components/ModalPortal'
import {
  HoldToConfirmButton,
  SmoothCollapse,
  useTabGlide,
} from '../components/MotionPrimitives'
import { todayISO, uid } from '../lib/dates'
import type {
  FinancesFile,
  Priority,
  SavingsVault,
  Transaction,
  TransactionType,
  WishlistItem,
} from '../types'

export interface FinancesViewProps {
  financesFile: FinancesFile
  wishlistItems: WishlistItem[]
  now: Date
  onUpdateFinances: (updater: (prev: FinancesFile) => FinancesFile) => void
  onAddFinance: (label: string, amount: number, type: TransactionType, date?: string) => void
  onUpdateFinance: (id: string, patch: Partial<Omit<Transaction, 'id'>>) => void
  onDeleteFinance: (id: string) => void
  onChangeCurrency: (currency: string) => void
  onAddWishlist: (draft: Omit<WishlistItem, 'id' | 'bought'>) => void
  onUpdateWishlist: (id: string, patch: Partial<Omit<WishlistItem, 'id'>>) => void
  onToggleWishlist: (id: string) => void
  onDeleteWishlist: (id: string) => void
}

type FinancesTab = 'overview' | 'vaults' | 'wishlist'
type WishlistFilter = 'all' | 'pending' | 'bought'
type TransferMode = 'deposit' | 'withdraw'

const VAULT_COLORS = [
  '#A78BFA',
  '#34D399',
  '#60A5FA',
  '#F59E0B',
  '#F472B6',
  '#2DD4BF',
] as const

const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'JPY'] as const
const PRIORITY_RANK: Record<Priority, number> = { high: 0, mid: 1, low: 2 }

function currencySymbol(code: string): string {
  const c = (code || 'EUR').toUpperCase()
  if (c === 'EUR') return '€'
  if (c === 'USD') return '$'
  if (c === 'GBP') return '£'
  if (c === 'JPY') return '¥'
  if (c === 'CHF') return 'CHF '
  return `${c} `
}

function formatMoney(value: number, currency: string): string {
  const sym = currencySymbol(currency)
  const abs = Math.abs(value).toFixed(2)
  const sign = value < 0 ? '−' : ''
  const upper = (currency || 'EUR').toUpperCase()
  if (upper === 'EUR') return `${sign}${abs} €`
  return `${sign}${sym}${abs}`
}

function formatCompactMoney(value: number, currency: string): string {
  const sym = currencySymbol(currency)
  const abs = Math.abs(value)
  const sign = value < 0 ? '−' : ''
  const num = abs >= 1000 ? `${(abs / 1000).toFixed(1)}k` : abs.toFixed(0)
  if ((currency || 'EUR').toUpperCase() === 'EUR') return `${sign}${num}€`
  return `${sign}${sym}${num}`
}

function isSafeHttpUrl(raw?: string): boolean {
  if (!raw) return false
  try {
    const parsed = new URL(raw.trim())
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

function monthKeyFromDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

function shortMonthLabel(d: Date): string {
  return d.toLocaleDateString('en-US', { month: 'short' })
}

function parsePositiveAmount(raw: string): number | null {
  const parsed = Number.parseFloat(raw.trim().replace(',', '.'))
  if (!Number.isFinite(parsed) || parsed <= 0) return null
  return Math.round(parsed * 100) / 100
}

function parseOptionalPrice(raw: string): { valid: boolean; value: number | null } {
  const normalized = raw.trim().replace(',', '.')
  if (!normalized) return { valid: true, value: null }
  const parsed = Number.parseFloat(normalized)
  if (!Number.isFinite(parsed) || parsed < 0) return { valid: false, value: null }
  return { valid: true, value: Math.round(parsed * 100) / 100 }
}

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return ''
  if (points.length === 1) return `M ${points[0]!.x.toFixed(1)} ${points[0]!.y.toFixed(1)}`
  let d = `M ${points[0]!.x.toFixed(1)} ${points[0]!.y.toFixed(1)}`
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i === 0 ? i : i - 1]!
    const p1 = points[i]!
    const p2 = points[i + 1]!
    const p3 = points[i + 2 < points.length ? i + 2 : i + 1]!
    const cp1x = p1.x + (p2.x - p0.x) / 6
    const cp1y = p1.y + (p2.y - p0.y) / 6
    const cp2x = p2.x - (p3.x - p1.x) / 6
    const cp2y = p2.y - (p3.y - p1.y) / 6
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`
  }
  return d
}

export function FinancesView({
  financesFile,
  wishlistItems,
  now,
  onUpdateFinances,
  onAddFinance,
  onUpdateFinance,
  onDeleteFinance,
  onChangeCurrency,
  onAddWishlist,
  onUpdateWishlist,
  onToggleWishlist,
  onDeleteWishlist,
}: FinancesViewProps) {
  const [activeTab, setActiveTab] = useState<FinancesTab>('overview')
  const [wishlistFilter, setWishlistFilter] = useState<WishlistFilter>('all')
  const [archivedOpen, setArchivedOpen] = useState(false)
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null)

  // Modal states
  const [txModalOpen, setTxModalOpen] = useState(false)
  const [editingTx, setEditingTx] = useState<Transaction | null>(null)
  const [txType, setTxType] = useState<TransactionType>('expense')
  const [txLabel, setTxLabel] = useState('')
  const [txAmount, setTxAmount] = useState('')
  const [txDate, setTxDate] = useState(() => todayISO())
  const [txError, setTxError] = useState('')

  const [vaultModalOpen, setVaultModalOpen] = useState(false)
  const [editingVault, setEditingVault] = useState<SavingsVault | null>(null)
  const [vaultName, setVaultName] = useState('')
  const [vaultTarget, setVaultTarget] = useState('500')
  const [vaultColor, setVaultColor] = useState<string>(VAULT_COLORS[0])
  const [vaultIsPrimary, setVaultIsPrimary] = useState(false)
  const [vaultError, setVaultError] = useState('')

  // Inline vault transfer state
  const [transferVaultId, setTransferVaultId] = useState<string | null>(null)
  const [transferMode, setTransferMode] = useState<TransferMode>('deposit')
  const [transferAmount, setTransferAmount] = useState('')
  const [transferError, setTransferError] = useState('')

  // Wishlist modal & buy-confirm modal
  const [wlModalOpen, setWlModalOpen] = useState(false)
  const [editingWl, setEditingWl] = useState<WishlistItem | null>(null)
  const [wlName, setWlName] = useState('')
  const [wlPrice, setWlPrice] = useState('')
  const [wlPriority, setWlPriority] = useState<Priority>('mid')
  const [wlUrl, setWlUrl] = useState('')
  const [wlNote, setWlNote] = useState('')
  const [wlError, setWlError] = useState('')

  const [buyConfirmItem, setBuyConfirmItem] = useState<WishlistItem | null>(null)

  const tabsRef = useRef<HTMLDivElement>(null)
  const tabGlide = useTabGlide(tabsRef, activeTab)

  const currency = financesFile.currency || 'EUR'
  const sym = currencySymbol(currency)

  // Close any open modal on Escape
  const anyModalOpen = txModalOpen || vaultModalOpen || wlModalOpen || buyConfirmItem !== null
  useEffect(() => {
    if (!anyModalOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setTxModalOpen(false)
        setVaultModalOpen(false)
        setWlModalOpen(false)
        setBuyConfirmItem(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [anyModalOpen])

  // Core computed metrics
  const allVaults = financesFile.vaults ?? []
  const activeVaults = useMemo(
    () => allVaults.filter((v) => !v.archived),
    [allVaults],
  )
  const archivedVaults = useMemo(
    () => allVaults.filter((v) => Boolean(v.archived)),
    [allVaults],
  )

  const { txIncome, txExpense, totalBalance, totalReserved, toSpend } = useMemo(() => {
    let income = 0
    let expense = 0
    for (const tx of financesFile.transactions) {
      if (tx.type === 'income') income += tx.amount
      else expense += tx.amount
    }
    const opening = financesFile.openingBalance ?? 0
    const balance = Math.round((opening + income - expense) * 100) / 100
    const reserved =
      Math.round(
        activeVaults.reduce((sum, v) => sum + Math.max(0, v.savedAmount), 0) * 100,
      ) / 100
    const spendable = Math.round((balance - reserved) * 100) / 100
    return {
      txIncome: Math.round(income * 100) / 100,
      txExpense: Math.round(expense * 100) / 100,
      totalBalance: balance,
      totalReserved: reserved,
      toSpend: spendable,
    }
  }, [financesFile.openingBalance, financesFile.transactions, activeVaults])

  const selectedVaultIndex = useMemo(() => {
    if (activeVaults.length === 0) return -1
    if (financesFile.activeVaultId) {
      const idx = activeVaults.findIndex((v) => v.id === financesFile.activeVaultId)
      if (idx >= 0) return idx
    }
    const primaryIdx = activeVaults.findIndex((v) => v.isPrimary)
    return primaryIdx >= 0 ? primaryIdx : 0
  }, [activeVaults, financesFile.activeVaultId])

  const selectedVault = selectedVaultIndex >= 0 ? activeVaults[selectedVaultIndex]! : null

  const sortedWishlist = useMemo(
    () =>
      [...wishlistItems].sort(
        (a, b) =>
          Number(a.bought) - Number(b.bought) ||
          PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority],
      ),
    [wishlistItems],
  )

  const pendingWishlist = useMemo(
    () => sortedWishlist.filter((i) => !i.bought),
    [sortedWishlist],
  )

  const filteredWishlist = useMemo(() => {
    if (wishlistFilter === 'pending') return sortedWishlist.filter((i) => !i.bought)
    if (wishlistFilter === 'bought') return sortedWishlist.filter((i) => i.bought)
    return sortedWishlist
  }, [sortedWishlist, wishlistFilter])

  const sortedTransactions = useMemo(
    () =>
      [...financesFile.transactions].sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date)
        return b.id.localeCompare(a.id)
      }),
    [financesFile.transactions],
  )

  // 6-Month Cashflow & Balance Series
  const sixMonthSeries = useMemo(() => {
    const months: Array<{
      key: string
      label: string
      income: number
      expense: number
      net: number
      endBalance: number
    }> = []

    const anchor = new Date(now.getFullYear(), now.getMonth(), 1)
    const keys: string[] = []
    for (let i = 5; i >= 0; i--) {
      const d = new Date(anchor.getFullYear(), anchor.getMonth() - i, 1)
      const key = monthKeyFromDate(d)
      keys.push(key)
      months.push({
        key,
        label: shortMonthLabel(d),
        income: 0,
        expense: 0,
        net: 0,
        endBalance: 0,
      })
    }

    const firstKey = keys[0]!
    let runningBalance = financesFile.openingBalance ?? 0

    for (const tx of financesFile.transactions) {
      const txMonth = tx.date.slice(0, 7)
      const delta = tx.type === 'income' ? tx.amount : -tx.amount
      if (txMonth < firstKey) {
        runningBalance += delta
      } else {
        const bucket = months.find((m) => m.key === txMonth)
        if (bucket) {
          if (tx.type === 'income') bucket.income += tx.amount
          else bucket.expense += tx.amount
        }
      }
    }

    for (const m of months) {
      m.income = Math.round(m.income * 100) / 100
      m.expense = Math.round(m.expense * 100) / 100
      m.net = Math.round((m.income - m.expense) * 100) / 100
      runningBalance = Math.round((runningBalance + m.net) * 100) / 100
      m.endBalance = runningBalance
    }

    return months
  }, [financesFile.openingBalance, financesFile.transactions, now])

  // SVG chart geometry
  const chartGeom = useMemo(() => {
    const W = 560
    const H = 190
    const padL = 44
    const padR = 16
    const padT = 18
    const padB = 28
    const innerW = W - padL - padR
    const innerH = H - padT - padB
    const balances = sixMonthSeries.map((m) => m.endBalance)
    const minRaw = Math.min(...balances, 0)
    const maxRaw = Math.max(...balances, 100)
    const range = Math.max(20, maxRaw - minRaw)
    const minVal = minRaw - range * 0.12
    const maxVal = maxRaw + range * 0.14

    const points = sixMonthSeries.map((m, idx) => {
      const x =
        sixMonthSeries.length === 1
          ? padL + innerW / 2
          : padL + (idx / (sixMonthSeries.length - 1)) * innerW
      const y = padT + (1 - (m.endBalance - minVal) / (maxVal - minVal)) * innerH
      return { x, y, month: m }
    })

    const linePath = buildSmoothPath(points)
    const firstPt = points[0]!
    const lastPt = points[points.length - 1]!
    const areaPath = `${linePath} L ${lastPt.x.toFixed(1)} ${(padT + innerH).toFixed(1)} L ${firstPt.x.toFixed(1)} ${(padT + innerH).toFixed(1)} Z`

    const maxFlow = Math.max(
      1,
      ...sixMonthSeries.map((m) => Math.max(m.income, m.expense)),
    )

    const gridTicks = [0, 0.5, 1].map((t) => {
      const val = minVal + (maxVal - minVal) * t
      const y = padT + (1 - t) * innerH
      return { val, y }
    })

    return { W, H, padL, padR, padT, padB, innerW, innerH, points, linePath, areaPath, maxFlow, gridTicks }
  }, [sixMonthSeries])

  // Actions
  const handleSelectActiveVault = (vaultId: string) => {
    onUpdateFinances((prev) => ({
      ...prev,
      activeVaultId: vaultId,
    }))
  }

  const handleCycleVault = (dir: -1 | 1) => {
    if (activeVaults.length <= 1) return
    const nextIdx = (selectedVaultIndex + dir + activeVaults.length) % activeVaults.length
    handleSelectActiveVault(activeVaults[nextIdx]!.id)
  }

  const openNewTxModal = () => {
    setEditingTx(null)
    setTxType('expense')
    setTxLabel('')
    setTxAmount('')
    setTxDate(todayISO())
    setTxError('')
    setTxModalOpen(true)
  }

  const openEditTxModal = (tx: Transaction) => {
    setEditingTx(tx)
    setTxType(tx.type)
    setTxLabel(tx.label)
    setTxAmount(tx.amount.toFixed(2))
    setTxDate(tx.date)
    setTxError('')
    setTxModalOpen(true)
  }

  const handleSaveTx = (e: React.FormEvent) => {
    e.preventDefault()
    const cleanLabel = txLabel.trim()
    const parsed = parsePositiveAmount(txAmount)
    if (!cleanLabel) {
      setTxError('Enter a label for this transaction.')
      return
    }
    if (parsed === null) {
      setTxError('Enter a valid amount greater than 0.')
      return
    }
    const cleanDate = txDate || todayISO()
    if (editingTx) {
      onUpdateFinance(editingTx.id, {
        type: txType,
        label: cleanLabel,
        amount: parsed,
        date: cleanDate,
      })
    } else {
      onAddFinance(cleanLabel, parsed, txType, cleanDate)
    }
    setTxModalOpen(false)
  }

  const openNewVaultModal = () => {
    setEditingVault(null)
    setVaultName('')
    setVaultTarget('500')
    setVaultColor(VAULT_COLORS[allVaults.length % VAULT_COLORS.length]!)
    setVaultIsPrimary(activeVaults.length === 0)
    setVaultError('')
    setVaultModalOpen(true)
  }

  const openEditVaultModal = (vault: SavingsVault) => {
    setEditingVault(vault)
    setVaultName(vault.name)
    setVaultTarget(String(vault.targetAmount))
    setVaultColor(vault.accentColor || VAULT_COLORS[0])
    setVaultIsPrimary(Boolean(vault.isPrimary))
    setVaultError('')
    setVaultModalOpen(true)
  }

  const handleSaveVault = (e: React.FormEvent) => {
    e.preventDefault()
    const cleanName = vaultName.trim()
    const target = parsePositiveAmount(vaultTarget)
    if (!cleanName) {
      setVaultError('Enter a vault name.')
      return
    }
    if (target === null) {
      setVaultError('Enter a positive target amount.')
      return
    }

    onUpdateFinances((prev) => {
      const existing = prev.vaults ?? []
      if (editingVault) {
        const nextVaults = existing.map((v) => {
          if (v.id === editingVault.id) {
            return {
              ...v,
              name: cleanName,
              targetAmount: target,
              accentColor: vaultColor,
              isPrimary: vaultIsPrimary ? true : v.isPrimary && !vaultIsPrimary ? false : v.isPrimary,
            }
          }
          return vaultIsPrimary ? { ...v, isPrimary: false } : v
        })
        return { ...prev, vaults: nextVaults }
      }

      const newVault: SavingsVault = {
        id: `vault-${uid()}`,
        name: cleanName,
        accentColor: vaultColor,
        targetAmount: target,
        savedAmount: 0,
        isPrimary: vaultIsPrimary || existing.filter((v) => !v.archived).length === 0,
        createdAt: todayISO(),
      }
      const nextVaults = vaultIsPrimary
        ? [...existing.map((v) => ({ ...v, isPrimary: false })), newVault]
        : [...existing, newVault]
      return {
        ...prev,
        vaults: nextVaults,
        activeVaultId: newVault.id,
      }
    })

    setVaultModalOpen(false)
  }

  const handleSetPrimaryVault = (vaultId: string) => {
    onUpdateFinances((prev) => ({
      ...prev,
      vaults: (prev.vaults ?? []).map((v) => ({
        ...v,
        isPrimary: v.id === vaultId,
      })),
      activeVaultId: vaultId,
    }))
  }

  const applyVaultTransfer = (vault: SavingsVault, mode: TransferMode, amount: number) => {
    if (!Number.isFinite(amount) || amount <= 0) {
      setTransferError('Enter an amount greater than 0.')
      return
    }
    const clean = Math.round(amount * 100) / 100
    if (mode === 'deposit') {
      if (clean > toSpend + 0.001) {
        setTransferError(`Only ${formatMoney(Math.max(0, toSpend), currency)} available in To Spend.`)
        return
      }
    } else if (clean > vault.savedAmount + 0.001) {
      setTransferError(`Max withdrawable is ${formatMoney(vault.savedAmount, currency)}.`)
      return
    }

    onUpdateFinances((prev) => ({
      ...prev,
      vaults: (prev.vaults ?? []).map((v) => {
        if (v.id !== vault.id) return v
        const nextSaved =
          mode === 'deposit'
            ? v.savedAmount + clean
            : Math.max(0, v.savedAmount - clean)
        return { ...v, savedAmount: Math.round(nextSaved * 100) / 100 }
      }),
    }))
    setTransferAmount('')
    setTransferError('')
  }

  const handleArchiveVault = (vaultId: string) => {
    onUpdateFinances((prev) => {
      const nextVaults = (prev.vaults ?? []).map((v) =>
        v.id === vaultId ? { ...v, archived: true, savedAmount: 0, isPrimary: false } : v,
      )
      const remainingActive = nextVaults.filter((v) => !v.archived)
      const nextActiveId =
        prev.activeVaultId === vaultId ? (remainingActive[0]?.id ?? null) : prev.activeVaultId
      return {
        ...prev,
        vaults: nextVaults,
        activeVaultId: nextActiveId,
      }
    })
    if (transferVaultId === vaultId) setTransferVaultId(null)
  }

  const handleRestoreVault = (vaultId: string) => {
    onUpdateFinances((prev) => ({
      ...prev,
      vaults: (prev.vaults ?? []).map((v) =>
        v.id === vaultId ? { ...v, archived: false } : v,
      ),
    }))
  }

  const handleDeleteVaultPermanently = (vaultId: string) => {
    onUpdateFinances((prev) => {
      const nextVaults = (prev.vaults ?? []).filter((v) => v.id !== vaultId)
      const remainingActive = nextVaults.filter((v) => !v.archived)
      const nextActiveId =
        prev.activeVaultId === vaultId ? (remainingActive[0]?.id ?? null) : prev.activeVaultId
      return {
        ...prev,
        vaults: nextVaults,
        activeVaultId: nextActiveId,
      }
    })
    if (transferVaultId === vaultId) setTransferVaultId(null)
  }

  // Wishlist actions
  const openNewWishlistModal = () => {
    setEditingWl(null)
    setWlName('')
    setWlPrice('')
    setWlPriority('mid')
    setWlUrl('')
    setWlNote('')
    setWlError('')
    setWlModalOpen(true)
  }

  const openEditWishlistModal = (item: WishlistItem) => {
    setEditingWl(item)
    setWlName(item.name)
    setWlPrice(item.price !== null ? item.price.toFixed(2) : '')
    setWlPriority(item.priority)
    setWlUrl(item.url ?? '')
    setWlNote(item.description ?? '')
    setWlError('')
    setWlModalOpen(true)
  }

  const handleSaveWishlist = (e: React.FormEvent) => {
    e.preventDefault()
    const cleanName = wlName.trim()
    if (!cleanName) {
      setWlError('Enter an item name.')
      return
    }
    const parsedPrice = parseOptionalPrice(wlPrice)
    if (!parsedPrice.valid) {
      setWlError('Enter a valid non-negative price.')
      return
    }
    const trimmedUrl = wlUrl.trim()
    if (trimmedUrl && !isSafeHttpUrl(trimmedUrl)) {
      setWlError('URL must start with https:// or http://')
      return
    }

    if (editingWl) {
      onUpdateWishlist(editingWl.id, {
        name: cleanName,
        price: parsedPrice.value,
        priority: wlPriority,
        description: wlNote.trim(),
        url: trimmedUrl || undefined,
      })
    } else {
      onAddWishlist({
        name: cleanName,
        type: '',
        price: parsedPrice.value,
        priority: wlPriority,
        description: wlNote.trim(),
        ...(trimmedUrl ? { url: trimmedUrl } : {}),
      })
    }
    setWlModalOpen(false)
  }

  const handleMarkBoughtClick = (item: WishlistItem) => {
    if (item.bought) {
      onToggleWishlist(item.id)
      return
    }
    if (item.price !== null && item.price > 0) {
      setBuyConfirmItem(item)
    } else {
      onToggleWishlist(item.id)
    }
  }

  const confirmBuy = (logAsExpense: boolean) => {
    if (!buyConfirmItem) return
    onToggleWishlist(buyConfirmItem.id)
    if (logAsExpense && buyConfirmItem.price !== null && buyConfirmItem.price > 0) {
      onAddFinance(buyConfirmItem.name, buyConfirmItem.price, 'expense', todayISO())
    }
    setBuyConfirmItem(null)
  }

  const renderAffordBadge = (item: WishlistItem) => {
    if (item.bought) {
      return <span className="fin-wl-badge is-bought">Bought</span>
    }
    if (item.price === null) {
      return <span className="fin-wl-badge is-neutral">No price</span>
    }
    if (item.price <= toSpend) {
      return <span className="fin-wl-badge is-affordable">Affordable</span>
    }
    const diff = Math.round((item.price - toSpend) * 100) / 100
    return (
      <span className="fin-wl-badge is-needed">
        {`${formatMoney(diff, currency)} needed`}
      </span>
    )
  }

  const activeVaultPct = selectedVault
    ? Math.min(
        100,
        Math.max(
          0,
          selectedVault.targetAmount > 0
            ? Math.round((selectedVault.savedAmount / selectedVault.targetAmount) * 100)
            : 0,
        ),
      )
    : 0

  const hoveredMonth = hoveredMonthIdx !== null ? sixMonthSeries[hoveredMonthIdx] ?? null : null

  return (
    <div className="fin-root">
      {/* ── Top Underline Tabs + Actions ─────────────────────────────── */}
      <div className="fin-topbar">
        <div
          ref={tabsRef}
          className="fin-tabs dos-tab-track"
          role="tablist"
          aria-label="Finances sections"
        >
          <span
            className="dos-tab-indicator dos-tab-indicator--underline"
            aria-hidden="true"
            style={{
              transform: `translate3d(${tabGlide.x}px, 0, 0) scaleX(${tabGlide.width})`,
              opacity: tabGlide.ready ? 1 : 0,
            }}
          />
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'overview'}
            data-tab-active={activeTab === 'overview' ? 'true' : undefined}
            className={`fin-tab${activeTab === 'overview' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('overview')}
          >
            Overview
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'vaults'}
            data-tab-active={activeTab === 'vaults' ? 'true' : undefined}
            className={`fin-tab${activeTab === 'vaults' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('vaults')}
          >
            <span>Vaults</span>
            <span className="fin-tab__count">{activeVaults.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'wishlist'}
            data-tab-active={activeTab === 'wishlist' ? 'true' : undefined}
            className={`fin-tab${activeTab === 'wishlist' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('wishlist')}
          >
            <span>Wishlist</span>
            <span className="fin-tab__count">{pendingWishlist.length}</span>
          </button>
        </div>

        <div className="fin-topbar__actions">
          {activeTab === 'wishlist' ? (
            <button
              type="button"
              className="personal-action-btn"
              onClick={openNewWishlistModal}
            >
              + Add Item
            </button>
          ) : (
            <>
              <button
                type="button"
                className="personal-action-btn personal-action-btn--ghost"
                onClick={openNewVaultModal}
              >
                + New Vault
              </button>
              <button
                type="button"
                className="personal-action-btn"
                onClick={openNewTxModal}
              >
                + Transaction
              </button>
            </>
          )}
        </div>
      </div>

      {/* ── Top 3-Metric Hairline Strip ──────────────────────────────── */}
      <section className="fin-strip" aria-label="Balance summary">
        <div className="fin-strip__cell">
          <span className="fin-strip__label">Total Balance</span>
          <span className="fin-strip__value">{formatMoney(totalBalance, currency)}</span>
          <span className="fin-strip__sub">
            {`+${formatCompactMoney(txIncome, currency)} in · −${formatCompactMoney(txExpense, currency)} out`}
          </span>
        </div>

        <div className="fin-strip__cell">
          <span className="fin-strip__label">To Spend</span>
          <span className={`fin-strip__value${toSpend < 0 ? ' is-neg' : ''}`}>
            {formatMoney(toSpend, currency)}
          </span>
          <span className="fin-strip__sub">
            {`After ${formatMoney(totalReserved, currency)} reserved`}
          </span>
        </div>

        <div className="fin-strip__cell fin-strip__cell--vault">
          {selectedVault ? (
            <>
              <div className="fin-strip__vault-head">
                <span className="fin-strip__label">
                  <span
                    className="fin-vault-dot"
                    style={{ background: selectedVault.accentColor || '#A78BFA' }}
                    aria-hidden="true"
                  />
                  <span>Active Vault</span>
                </span>
                {activeVaults.length > 1 && (
                  <div className="fin-vault-switcher">
                    <button
                      type="button"
                      className="fin-vault-nav-btn"
                      onClick={() => handleCycleVault(-1)}
                      aria-label="Previous vault"
                    >
                      ‹
                    </button>
                    <select
                      className="fin-vault-select"
                      aria-label="Select active vault"
                      value={selectedVault.id}
                      onChange={(e) => handleSelectActiveVault(e.target.value)}
                    >
                      {activeVaults.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="fin-vault-nav-btn"
                      onClick={() => handleCycleVault(1)}
                      aria-label="Next vault"
                    >
                      ›
                    </button>
                  </div>
                )}
              </div>

              <div className="fin-strip__vault-row">
                <span className="fin-strip__vault-name">{selectedVault.name}</span>
                <span className="fin-strip__vault-nums">
                  {`${formatMoney(selectedVault.savedAmount, currency)} / ${formatMoney(selectedVault.targetAmount, currency)}`}
                </span>
              </div>

              <div
                className="fin-progress-track"
                role="progressbar"
                aria-label={`${selectedVault.name} savings progress`}
                aria-valuemin={0}
                aria-valuemax={selectedVault.targetAmount}
                aria-valuenow={Math.round(selectedVault.savedAmount)}
              >
                <div
                  className="fin-progress-fill"
                  style={{
                    width: `${activeVaultPct}%`,
                    background: selectedVault.accentColor || '#A78BFA',
                  }}
                />
              </div>

              <span className="fin-strip__sub">
                {`${activeVaultPct}% · ${formatMoney(totalReserved, currency)} reserved across ${activeVaults.length} vault${activeVaults.length === 1 ? '' : 's'}`}
              </span>
            </>
          ) : (
            <>
              <span className="fin-strip__label">Active Vault</span>
              <span className="fin-strip__sub">No active savings vaults yet.</span>
              <button
                type="button"
                className="fin-link-btn"
                onClick={openNewVaultModal}
              >
                + Create your first vault →
              </button>
            </>
          )}
        </div>
      </section>

      {/* ── OVERVIEW TAB ─────────────────────────────────────────────── */}
      {activeTab === 'overview' && (
        <div className="fin-overview-grid">
          <div className="fin-overview-main">
            {/* Balance & Cashflow 6M */}
            <article className="fin-card">
              <header className="fin-card__head">
                <div>
                  <h2 className="fin-card__title">Balance &amp; Cashflow (6M)</h2>
                </div>
                <div className="fin-legend">
                  <span className="fin-legend__item">
                    <span className="fin-legend__swatch fin-legend__swatch--line" />
                    Balance
                  </span>
                  <span className="fin-legend__item">
                    <span className="fin-legend__swatch fin-legend__swatch--in" />
                    Income
                  </span>
                  <span className="fin-legend__item">
                    <span className="fin-legend__swatch fin-legend__swatch--out" />
                    Expense
                  </span>
                </div>
              </header>

              <div
                className="fin-chart-wrap"
                onMouseLeave={() => setHoveredMonthIdx(null)}
              >
                {hoveredMonth && (
                  <div className="fin-chart-tooltip" role="status">
                    <strong className="fin-chart-tooltip__month">{hoveredMonth.label}</strong>
                    <span className="fin-chart-tooltip__row">
                      <span>Balance</span>
                      <span>{formatMoney(hoveredMonth.endBalance, currency)}</span>
                    </span>
                    <span className="fin-chart-tooltip__row is-in">
                      <span>Income</span>
                      <span>{`+${formatMoney(hoveredMonth.income, currency)}`}</span>
                    </span>
                    <span className="fin-chart-tooltip__row is-out">
                      <span>Expense</span>
                      <span>{`−${formatMoney(hoveredMonth.expense, currency)}`}</span>
                    </span>
                  </div>
                )}

                <svg
                  className="fin-chart-svg"
                  viewBox={`0 0 ${chartGeom.W} ${chartGeom.H}`}
                  preserveAspectRatio="xMidYMid meet"
                  role="img"
                  aria-label="6-month balance trend and cashflow chart"
                >
                  <defs>
                    <linearGradient id="finAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.18" />
                      <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>

                  {chartGeom.gridTicks.map((tick, idx) => (
                    <g key={idx}>
                      <line
                        x1={chartGeom.padL}
                        x2={chartGeom.W - chartGeom.padR}
                        y1={tick.y}
                        y2={tick.y}
                        className="fin-chart-gridline"
                      />
                      <text
                        x={chartGeom.padL - 8}
                        y={tick.y + 4}
                        textAnchor="end"
                        className="fin-chart-axis"
                      >
                        {formatCompactMoney(tick.val, currency)}
                      </text>
                    </g>
                  ))}

                  {/* Monthly Income / Expense Bars */}
                  {chartGeom.points.map((pt, idx) => {
                    const barBaseY = chartGeom.padT + chartGeom.innerH
                    const maxBarH = chartGeom.innerH * 0.42
                    const inH = (pt.month.income / chartGeom.maxFlow) * maxBarH
                    const outH = (pt.month.expense / chartGeom.maxFlow) * maxBarH
                    const bw = 9
                    const isHovered = hoveredMonthIdx === idx
                    return (
                      <g
                        key={pt.month.key}
                        opacity={hoveredMonthIdx === null || isHovered ? 1 : 0.45}
                      >
                        {inH > 0 && (
                          <rect
                            x={pt.x - bw - 1}
                            y={barBaseY - inH}
                            width={bw}
                            height={Math.max(2, inH)}
                            rx={3}
                            className="fin-chart-bar fin-chart-bar--in"
                          />
                        )}
                        {outH > 0 && (
                          <rect
                            x={pt.x + 1}
                            y={barBaseY - outH}
                            width={bw}
                            height={Math.max(2, outH)}
                            rx={3}
                            className="fin-chart-bar fin-chart-bar--out"
                          />
                        )}
                      </g>
                    )
                  })}

                  {/* Balance Area & Trend Line */}
                  <path d={chartGeom.areaPath} fill="url(#finAreaGrad)" />
                  <path
                    d={chartGeom.linePath}
                    fill="none"
                    className="fin-chart-line"
                  />

                  {/* Points & Hover Hit Targets */}
                  {chartGeom.points.map((pt, idx) => {
                    const isHovered = hoveredMonthIdx === idx
                    return (
                      <g
                        key={pt.month.key}
                        onMouseEnter={() => setHoveredMonthIdx(idx)}
                        style={{ cursor: 'crosshair' }}
                      >
                        {isHovered && (
                          <line
                            x1={pt.x}
                            x2={pt.x}
                            y1={chartGeom.padT}
                            y2={chartGeom.padT + chartGeom.innerH}
                            className="fin-chart-cursor"
                          />
                        )}
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={isHovered ? 5 : 3.2}
                          className={`fin-chart-dot${isHovered ? ' is-hovered' : ''}`}
                        />
                        <text
                          x={pt.x}
                          y={chartGeom.H - 8}
                          textAnchor="middle"
                          className={`fin-chart-axis${isHovered ? ' is-active' : ''}`}
                        >
                          {pt.month.label}
                        </text>
                        <rect
                          x={pt.x - 36}
                          y={chartGeom.padT}
                          width={72}
                          height={chartGeom.innerH + chartGeom.padB}
                          fill="transparent"
                        />
                      </g>
                    )
                  })}
                </svg>
              </div>
            </article>

            {/* Recent Ledger */}
            <article className="fin-card">
              <header className="fin-card__head">
                <h2 className="fin-card__title">Recent Ledger</h2>
                <div className="fin-ledger-controls">
                  <select
                    className="fin-currency-select"
                    aria-label="Currency"
                    value={currency}
                    onChange={(e) => onChangeCurrency(e.target.value)}
                  >
                    {CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </header>

              {sortedTransactions.length === 0 ? (
                <div className="fin-empty">
                  <p className="fin-empty__text">No transactions logged yet.</p>
                  <button
                    type="button"
                    className="personal-action-btn personal-action-btn--ghost"
                    onClick={openNewTxModal}
                  >
                    + Log first transaction
                  </button>
                </div>
              ) : (
                <div className="fin-ledger-list">
                  {sortedTransactions.slice(0, 12).map((tx) => (
                    <div key={tx.id} className="fin-ledger-row">
                      <span
                        className={`fin-ledger-type${tx.type === 'income' ? ' is-income' : ' is-expense'}`}
                      >
                        {tx.type === 'income' ? 'IN' : 'OUT'}
                      </span>
                      <div className="fin-ledger-main">
                        <span className="fin-ledger-label">{tx.label}</span>
                        <span className="fin-ledger-date">{tx.date}</span>
                      </div>
                      <span
                        className={`fin-ledger-amount${tx.type === 'income' ? ' is-income' : ''}`}
                      >
                        {`${tx.type === 'income' ? '+' : '−'}${formatMoney(tx.amount, currency)}`}
                      </span>
                      <div className="fin-ledger-actions">
                        <button
                          type="button"
                          className="fin-icon-btn"
                          onClick={() => openEditTxModal(tx)}
                          aria-label={`Edit ${tx.label}`}
                          title="Edit"
                        >
                          ✎
                        </button>
                        <button
                          type="button"
                          className="fin-icon-btn is-danger"
                          onClick={() => onDeleteFinance(tx.id)}
                          aria-label={`Delete ${tx.label}`}
                          title="Delete"
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </article>
          </div>

          {/* Right Preview Card: Wishlist */}
          <aside className="fin-overview-side">
            <article className="fin-card fin-wl-preview">
              <header className="fin-card__head">
                <h2 className="fin-card__title">Wishlist</h2>
                <button
                  type="button"
                  className="fin-link-btn"
                  onClick={() => setActiveTab('wishlist')}
                >
                  View all →
                </button>
              </header>

              {pendingWishlist.length === 0 ? (
                <div className="fin-empty">
                  <p className="fin-empty__text">Nothing pending on your wishlist.</p>
                  <button
                    type="button"
                    className="fin-link-btn"
                    onClick={openNewWishlistModal}
                  >
                    + Add item
                  </button>
                </div>
              ) : (
                <div className="fin-wl-preview__list">
                  {pendingWishlist.slice(0, 4).map((item) => (
                    <div key={item.id} className="fin-wl-preview__row">
                      <div className="fin-wl-preview__info">
                        <span className="fin-wl-preview__name">{item.name}</span>
                        <span className="fin-wl-preview__meta">
                          <span className="fin-wl-prio">{item.priority.toUpperCase()}</span>
                          {item.price !== null && (
                            <span className="fin-wl-price">
                              {formatMoney(item.price, currency)}
                            </span>
                          )}
                        </span>
                      </div>
                      {renderAffordBadge(item)}
                    </div>
                  ))}
                </div>
              )}
            </article>
          </aside>
        </div>
      )}

      {/* ── VAULTS TAB ───────────────────────────────────────────────── */}
      {activeTab === 'vaults' && (
        <div className="fin-vaults-view">
          {activeVaults.length === 0 ? (
            <div className="fin-card fin-empty">
              <p className="fin-empty__text">
                No active savings vaults yet. Create one to set money aside from To Spend.
              </p>
              <button
                type="button"
                className="personal-action-btn"
                onClick={openNewVaultModal}
              >
                + New Vault
              </button>
            </div>
          ) : (
            <div className="fin-vaults-grid">
              {activeVaults.map((vault) => {
                const pct = Math.min(
                  100,
                  Math.max(
                    0,
                    vault.targetAmount > 0
                      ? Math.round((vault.savedAmount / vault.targetAmount) * 100)
                      : 0,
                  ),
                )
                const isTransferOpen = transferVaultId === vault.id
                return (
                  <article key={vault.id} className="fin-vault-card">
                    <span
                      className="fin-vault-card__accent"
                      style={{ background: vault.accentColor || '#A78BFA' }}
                      aria-hidden="true"
                    />
                    <header className="fin-vault-card__head">
                      <div className="fin-vault-card__title-wrap">
                        <span
                          className="fin-vault-dot"
                          style={{ background: vault.accentColor || '#A78BFA' }}
                          aria-hidden="true"
                        />
                        <h3 className="fin-vault-card__title">{vault.name}</h3>
                        {vault.isPrimary && (
                          <span className="fin-primary-pill">Primary</span>
                        )}
                      </div>
                      <span className="fin-vault-card__pct">{`${pct}%`}</span>
                    </header>

                    <div className="fin-vault-card__amounts">
                      <span className="fin-vault-card__saved">
                        {formatMoney(vault.savedAmount, currency)}
                      </span>
                      <span className="fin-vault-card__target">
                        {`/ ${formatMoney(vault.targetAmount, currency)}`}
                      </span>
                    </div>

                    <div
                      className="fin-progress-track"
                      role="progressbar"
                      aria-label={`${vault.name} progress`}
                      aria-valuemin={0}
                      aria-valuemax={vault.targetAmount}
                      aria-valuenow={Math.round(vault.savedAmount)}
                    >
                      <div
                        className="fin-progress-fill"
                        style={{
                          width: `${pct}%`,
                          background: vault.accentColor || '#A78BFA',
                        }}
                      />
                    </div>

                    <div className="fin-vault-card__actions">
                      <button
                        type="button"
                        className={`fin-btn-soft${isTransferOpen && transferMode === 'deposit' ? ' is-active' : ''}`}
                        onClick={() => {
                          if (isTransferOpen && transferMode === 'deposit') {
                            setTransferVaultId(null)
                          } else {
                            setTransferVaultId(vault.id)
                            setTransferMode('deposit')
                            setTransferAmount('')
                            setTransferError('')
                          }
                        }}
                      >
                        Deposit
                      </button>
                      <button
                        type="button"
                        className={`fin-btn-soft${isTransferOpen && transferMode === 'withdraw' ? ' is-active' : ''}`}
                        onClick={() => {
                          if (isTransferOpen && transferMode === 'withdraw') {
                            setTransferVaultId(null)
                          } else {
                            setTransferVaultId(vault.id)
                            setTransferMode('withdraw')
                            setTransferAmount('')
                            setTransferError('')
                          }
                        }}
                      >
                        Withdraw
                      </button>
                      {!vault.isPrimary && (
                        <button
                          type="button"
                          className="fin-btn-soft"
                          onClick={() => handleSetPrimaryVault(vault.id)}
                        >
                          Set Primary
                        </button>
                      )}
                      <button
                        type="button"
                        className="fin-btn-soft"
                        onClick={() => openEditVaultModal(vault)}
                      >
                        Edit
                      </button>
                      <HoldToConfirmButton
                        compact
                        holdMs={750}
                        label="Archive"
                        holdingLabel="Release funds…"
                        title="Hold to archive vault and return funds to To Spend"
                        onConfirm={() => handleArchiveVault(vault.id)}
                      />
                    </div>

                    <SmoothCollapse open={isTransferOpen}>
                      <div className="fin-transfer-box">
                        <div className="fin-transfer-presets">
                          {[10, 20, 50].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              className="fin-preset-chip"
                              onClick={() => applyVaultTransfer(vault, transferMode, preset)}
                            >
                              {`${transferMode === 'deposit' ? '+' : '−'}${sym}${preset}`}
                            </button>
                          ))}
                        </div>
                        <form
                          className="fin-transfer-form"
                          onSubmit={(e) => {
                            e.preventDefault()
                            const amt = parsePositiveAmount(transferAmount)
                            if (amt === null) {
                              setTransferError('Enter a valid amount.')
                              return
                            }
                            applyVaultTransfer(vault, transferMode, amt)
                          }}
                        >
                          <input
                            type="text"
                            inputMode="decimal"
                            className="fin-transfer-input"
                            placeholder={`Amount (${currency})`}
                            value={transferAmount}
                            onChange={(e) => {
                              setTransferAmount(e.target.value)
                              if (transferError) setTransferError('')
                            }}
                          />
                          <button type="submit" className="personal-action-btn">
                            {transferMode === 'deposit' ? 'Move in' : 'Withdraw'}
                          </button>
                        </form>
                        {transferError && (
                          <p className="fin-field-error">{transferError}</p>
                        )}
                      </div>
                    </SmoothCollapse>
                  </article>
                )
              })}
            </div>
          )}

          {archivedVaults.length > 0 && (
            <section className="fin-archived-section">
              <button
                type="button"
                className="fin-archived-toggle"
                onClick={() => setArchivedOpen((v) => !v)}
                aria-expanded={archivedOpen}
              >
                <span>{`Archived Vaults (${archivedVaults.length})`}</span>
                <span>{archivedOpen ? '▴' : '▾'}</span>
              </button>
              <SmoothCollapse open={archivedOpen}>
                <div className="fin-archived-list">
                  {archivedVaults.map((vault) => (
                    <div key={vault.id} className="fin-archived-row">
                      <div className="fin-vault-card__title-wrap">
                        <span
                          className="fin-vault-dot"
                          style={{ background: vault.accentColor || '#A78BFA' }}
                          aria-hidden="true"
                        />
                        <span className="fin-archived-name">{vault.name}</span>
                        <span className="fin-archived-target">
                          {`Target ${formatMoney(vault.targetAmount, currency)}`}
                        </span>
                      </div>
                      <div className="fin-archived-actions">
                        <button
                          type="button"
                          className="fin-btn-soft"
                          onClick={() => handleRestoreVault(vault.id)}
                        >
                          Restore
                        </button>
                        <HoldToConfirmButton
                          compact
                          holdMs={750}
                          label="Delete"
                          holdingLabel="Deleting…"
                          onConfirm={() => handleDeleteVaultPermanently(vault.id)}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </SmoothCollapse>
            </section>
          )}
        </div>
      )}

      {/* ── WISHLIST TAB ─────────────────────────────────────────────── */}
      {activeTab === 'wishlist' && (
        <div className="fin-wishlist-view">
          <div className="fin-wl-filters" role="group" aria-label="Filter wishlist">
            {(['all', 'pending', 'bought'] as const).map((f) => (
              <button
                key={f}
                type="button"
                className={`fin-filter-pill${wishlistFilter === f ? ' is-active' : ''}`}
                onClick={() => setWishlistFilter(f)}
              >
                {f === 'all' ? 'All' : f === 'pending' ? 'Pending' : 'Bought'}
              </button>
            ))}
          </div>

          {filteredWishlist.length === 0 ? (
            <div className="fin-card fin-empty">
              <p className="fin-empty__text">No wishlist items in this view.</p>
              <button
                type="button"
                className="personal-action-btn"
                onClick={openNewWishlistModal}
              >
                + Add Item
              </button>
            </div>
          ) : (
            <div className="fin-wl-grid">
              {filteredWishlist.map((item) => (
                <article
                  key={item.id}
                  className={`fin-wl-card${item.bought ? ' is-bought' : ''}`}
                >
                  <div className="fin-wl-card__head">
                    <div className="fin-wl-card__title-group">
                      <button
                        type="button"
                        className={`fin-wl-check${item.bought ? ' is-checked' : ''}`}
                        onClick={() => handleMarkBoughtClick(item)}
                        aria-label={item.bought ? `Mark ${item.name} pending` : `Mark ${item.name} bought`}
                      >
                        {item.bought ? '✓' : ''}
                      </button>
                      <h3 className="fin-wl-card__title">{item.name}</h3>
                    </div>
                    {renderAffordBadge(item)}
                  </div>

                  {item.description && (
                    <p className="fin-wl-card__note">{item.description}</p>
                  )}

                  <div className="fin-wl-card__meta">
                    <span className="fin-wl-prio">{item.priority.toUpperCase()}</span>
                    <span className="fin-wl-price">
                      {item.price !== null ? formatMoney(item.price, currency) : 'No price'}
                    </span>
                    {item.url && isSafeHttpUrl(item.url) && (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="fin-wl-link"
                        title="Open link"
                      >
                        Link ↗
                      </a>
                    )}
                  </div>

                  <div className="fin-wl-card__actions">
                    <button
                      type="button"
                      className="fin-btn-soft"
                      onClick={() => handleMarkBoughtClick(item)}
                    >
                      {item.bought ? 'Mark pending' : 'Mark bought'}
                    </button>
                    <button
                      type="button"
                      className="fin-btn-soft"
                      onClick={() => openEditWishlistModal(item)}
                    >
                      Edit
                    </button>
                    <HoldToConfirmButton
                      compact
                      holdMs={750}
                      label="Delete"
                      holdingLabel="Deleting…"
                      onConfirm={() => onDeleteWishlist(item.id)}
                    />
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Transaction Modal ────────────────────────────────────────── */}
      {txModalOpen && (
        <ModalPortal open={txModalOpen}>
          <div
            className="personal-modal-backdrop dos-backdrop-enter"
            onClick={(e) => {
              if (e.target === e.currentTarget) setTxModalOpen(false)
            }}
          >
            <form
              className="personal-modal dos-modal-enter"
              role="dialog"
              aria-modal="true"
              aria-label={editingTx ? 'Edit transaction' : 'New transaction'}
              onSubmit={handleSaveTx}
            >
              <div className="personal-modal__head">
                <h3 className="personal-modal__title">
                  {editingTx ? 'Edit Transaction' : 'New Transaction'}
                </h3>
                <button
                  type="button"
                  className="personal-modal__close"
                  onClick={() => setTxModalOpen(false)}
                  aria-label="Close modal"
                >
                  ×
                </button>
              </div>

              <div className="fin-type-toggle">
                <button
                  type="button"
                  className={`fin-type-btn${txType === 'expense' ? ' is-active' : ''}`}
                  onClick={() => setTxType('expense')}
                >
                  Expense
                </button>
                <button
                  type="button"
                  className={`fin-type-btn${txType === 'income' ? ' is-active' : ''}`}
                  onClick={() => setTxType('income')}
                >
                  Income
                </button>
              </div>

              <label className="personal-modal__field">
                <span className="personal-modal__label">Label</span>
                <input
                  type="text"
                  autoFocus
                  className="personal-modal__input"
                  placeholder="e.g. Saturday match or groceries"
                  value={txLabel}
                  onChange={(e) => {
                    setTxLabel(e.target.value)
                    if (txError) setTxError('')
                  }}
                />
              </label>

              <div className="personal-modal__row">
                <label className="personal-modal__field">
                  <span className="personal-modal__label">{`Amount (${currency})`}</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    className="personal-modal__input"
                    placeholder="0.00"
                    value={txAmount}
                    onChange={(e) => {
                      setTxAmount(e.target.value)
                      if (txError) setTxError('')
                    }}
                  />
                </label>
                <label className="personal-modal__field">
                  <span className="personal-modal__label">Date</span>
                  <input
                    type="date"
                    className="personal-modal__input"
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                  />
                </label>
              </div>

              {txError && <p className="fin-field-error">{txError}</p>}

              <div className="personal-modal__actions">
                <button
                  type="button"
                  className="personal-action-btn personal-action-btn--ghost"
                  onClick={() => setTxModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="personal-action-btn">
                  {editingTx ? 'Save changes' : 'Add transaction'}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* ── Vault Modal ──────────────────────────────────────────────── */}
      {vaultModalOpen && (
        <ModalPortal open={vaultModalOpen}>
          <div
            className="personal-modal-backdrop dos-backdrop-enter"
            onClick={(e) => {
              if (e.target === e.currentTarget) setVaultModalOpen(false)
            }}
          >
            <form
              className="personal-modal dos-modal-enter"
              role="dialog"
              aria-modal="true"
              aria-label={editingVault ? 'Edit vault' : 'New vault'}
              onSubmit={handleSaveVault}
            >
              <div className="personal-modal__head">
                <h3 className="personal-modal__title">
                  {editingVault ? 'Edit Vault' : 'New Vault'}
                </h3>
                <button
                  type="button"
                  className="personal-modal__close"
                  onClick={() => setVaultModalOpen(false)}
                  aria-label="Close modal"
                >
                  ×
                </button>
              </div>

              <label className="personal-modal__field">
                <span className="personal-modal__label">Name</span>
                <input
                  type="text"
                  autoFocus
                  className="personal-modal__input"
                  placeholder="e.g. Interrail, New Laptop, Emergency"
                  value={vaultName}
                  onChange={(e) => {
                    setVaultName(e.target.value)
                    if (vaultError) setVaultError('')
                  }}
                />
              </label>

              <label className="personal-modal__field">
                <span className="personal-modal__label">{`Target (${currency})`}</span>
                <input
                  type="text"
                  inputMode="decimal"
                  className="personal-modal__input"
                  placeholder="500"
                  value={vaultTarget}
                  onChange={(e) => {
                    setVaultTarget(e.target.value)
                    if (vaultError) setVaultError('')
                  }}
                />
              </label>

              <div className="personal-modal__field">
                <span className="personal-modal__label">Accent color</span>
                <div className="fin-color-swatches" role="radiogroup" aria-label="Vault accent color">
                  {VAULT_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      role="radio"
                      aria-checked={vaultColor === hex}
                      className={`fin-color-swatch${vaultColor === hex ? ' is-selected' : ''}`}
                      style={{ background: hex }}
                      onClick={() => setVaultColor(hex)}
                      aria-label={hex}
                    />
                  ))}
                </div>
              </div>

              <label className="fin-checkbox-row">
                <input
                  type="checkbox"
                  checked={vaultIsPrimary}
                  onChange={(e) => setVaultIsPrimary(e.target.checked)}
                />
                <span>Set as primary vault</span>
              </label>

              {vaultError && <p className="fin-field-error">{vaultError}</p>}

              <div className="personal-modal__actions">
                <button
                  type="button"
                  className="personal-action-btn personal-action-btn--ghost"
                  onClick={() => setVaultModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="personal-action-btn">
                  {editingVault ? 'Save vault' : 'Create vault'}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* ── Wishlist Modal ───────────────────────────────────────────── */}
      {wlModalOpen && (
        <ModalPortal open={wlModalOpen}>
          <div
            className="personal-modal-backdrop dos-backdrop-enter"
            onClick={(e) => {
              if (e.target === e.currentTarget) setWlModalOpen(false)
            }}
          >
            <form
              className="personal-modal dos-modal-enter"
              role="dialog"
              aria-modal="true"
              aria-label={editingWl ? 'Edit wishlist item' : 'Add wishlist item'}
              onSubmit={handleSaveWishlist}
            >
              <div className="personal-modal__head">
                <h3 className="personal-modal__title">
                  {editingWl ? 'Edit Item' : 'Add Wishlist Item'}
                </h3>
                <button
                  type="button"
                  className="personal-modal__close"
                  onClick={() => setWlModalOpen(false)}
                  aria-label="Close modal"
                >
                  ×
                </button>
              </div>

              <label className="personal-modal__field">
                <span className="personal-modal__label">Name</span>
                <input
                  type="text"
                  autoFocus
                  className="personal-modal__input"
                  placeholder="e.g. Mechanical keyboard"
                  value={wlName}
                  onChange={(e) => {
                    setWlName(e.target.value)
                    if (wlError) setWlError('')
                  }}
                />
              </label>

              <div className="personal-modal__row">
                <label className="personal-modal__field">
                  <span className="personal-modal__label">{`Price (${currency})`}</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    className="personal-modal__input"
                    placeholder="Optional"
                    value={wlPrice}
                    onChange={(e) => {
                      setWlPrice(e.target.value)
                      if (wlError) setWlError('')
                    }}
                  />
                </label>
                <label className="personal-modal__field">
                  <span className="personal-modal__label">Priority</span>
                  <select
                    className="personal-modal__select"
                    value={wlPriority}
                    onChange={(e) => setWlPriority(e.target.value as Priority)}
                  >
                    <option value="high">High</option>
                    <option value="mid">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </label>
              </div>

              <label className="personal-modal__field">
                <span className="personal-modal__label">URL (optional)</span>
                <input
                  type="url"
                  className="personal-modal__input"
                  placeholder="https://..."
                  value={wlUrl}
                  onChange={(e) => {
                    setWlUrl(e.target.value)
                    if (wlError) setWlError('')
                  }}
                />
              </label>

              <label className="personal-modal__field">
                <span className="personal-modal__label">Note (optional)</span>
                <textarea
                  className="personal-modal__textarea"
                  placeholder="Why you want it or specs…"
                  value={wlNote}
                  onChange={(e) => setWlNote(e.target.value)}
                />
              </label>

              {wlError && <p className="fin-field-error">{wlError}</p>}

              <div className="personal-modal__actions">
                <button
                  type="button"
                  className="personal-action-btn personal-action-btn--ghost"
                  onClick={() => setWlModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="personal-action-btn">
                  {editingWl ? 'Save item' : 'Add item'}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* ── Mark Bought Confirmation Modal ───────────────────────────── */}
      {buyConfirmItem && (
        <ModalPortal open={buyConfirmItem !== null}>
          <div
            className="personal-modal-backdrop dos-backdrop-enter"
            onClick={(e) => {
              if (e.target === e.currentTarget) setBuyConfirmItem(null)
            }}
          >
            <div
              className="personal-modal dos-modal-enter"
              role="dialog"
              aria-modal="true"
              aria-label="Confirm purchase"
            >
              <div className="personal-modal__head">
                <h3 className="personal-modal__title">Mark as bought</h3>
                <button
                  type="button"
                  className="personal-modal__close"
                  onClick={() => setBuyConfirmItem(null)}
                  aria-label="Close modal"
                >
                  ×
                </button>
              </div>
              <p className="fin-confirm-text">
                {`Mark "${buyConfirmItem.name}" (${formatMoney(buyConfirmItem.price ?? 0, currency)}) as bought. Do you also want to log it as an expense?`}
              </p>
              <div className="personal-modal__actions">
                <button
                  type="button"
                  className="personal-action-btn personal-action-btn--ghost"
                  onClick={() => confirmBuy(false)}
                >
                  Mark only
                </button>
                <button
                  type="button"
                  className="personal-action-btn"
                  onClick={() => confirmBuy(true)}
                >
                  Mark &amp; log expense
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  )
}
