// Typed UCI Web Worker wrapper for same-origin Stockfish WASM / JS.

export interface StockfishBestMoveOptions {
  /** Engine skill level from 0 (weakest) to 20 (strongest). */
  skillLevel?: number
  /** Search time budget in milliseconds. */
  movetimeMs?: number
  /** Optional fixed search depth in plies. */
  depth?: number
}

interface PendingSearch {
  id: number
  aborted: boolean
  resolve: (move: string | null) => void
}

const WASM_WORKER_URL = '/stockfish/stockfish.wasm.js'
const JS_WORKER_URL = '/stockfish/stockfish.js'
const DEFAULT_MOVETIME_MS = 450

function supportsWebAssembly(): boolean {
  return (
    typeof WebAssembly === 'object' &&
    typeof WebAssembly.instantiate === 'function' &&
    typeof WebAssembly.compile === 'function'
  )
}

function parseBestMoveLine(line: string): string | null {
  const match = /^bestmove\s+(\S+)/.exec(line.trim())
  if (!match) return null
  const token = match[1]
  if (!token || token === '(none)' || token === '0000') return null
  return token
}

export class StockfishClient {
  private worker: Worker | null = null
  private initialized = false
  private terminated = false
  private initPromise: Promise<void> | null = null
  private pendingSearch: PendingSearch | null = null
  private searchSeq = 0
  private readyResolvers: Array<() => void> = []
  private uciOkResolvers: Array<() => void> = []

  /**
   * Boots the same-origin Stockfish worker and completes the UCI `uciok` + `readyok` handshake.
   */
  async init(): Promise<void> {
    if (this.initialized && this.worker && !this.terminated) return
    if (this.initPromise) return this.initPromise

    this.terminated = false
    this.initPromise = this.bootWorker().finally(() => {
      this.initPromise = null
    })
    return this.initPromise
  }

  private async bootWorker(): Promise<void> {
    const primaryUrl = supportsWebAssembly() ? WASM_WORKER_URL : JS_WORKER_URL
    try {
      await this.startWithUrl(primaryUrl)
      this.initialized = true
    } catch (err) {
      if (primaryUrl === WASM_WORKER_URL && !this.terminated) {
        this.cleanupWorkerOnly()
        await this.startWithUrl(JS_WORKER_URL)
        this.initialized = true
        return
      }
      throw err
    }
  }

  private startWithUrl(workerUrl: string): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      if (typeof Worker === 'undefined') {
        reject(new Error('Web Workers are not supported in this environment'))
        return
      }

      let settled = false
      const worker = new Worker(workerUrl)
      this.worker = worker

      const handleStartupFailure = (reason: string) => {
        if (settled) return
        settled = true
        this.cleanupWorkerOnly()
        reject(new Error(reason))
      }

      worker.onmessage = (event: MessageEvent<unknown>) => {
        const raw = typeof event.data === 'string' ? event.data : String(event.data ?? '')
        const lines = raw.split(/\r?\n/)
        for (const rawLine of lines) {
          const line = rawLine.trim()
          if (!line) continue
          this.handleLine(line)
        }
      }

      worker.onerror = (event: ErrorEvent) => {
        const msg = event.message || `Failed to load Stockfish worker (${workerUrl})`
        if (!settled) {
          handleStartupFailure(msg)
        } else if (this.pendingSearch) {
          const active = this.pendingSearch
          this.pendingSearch = null
          active.resolve(null)
        }
      }

      const timeout = setTimeout(() => {
        handleStartupFailure(`Stockfish UCI handshake timed out for ${workerUrl}`)
      }, 15_000)

      this.waitForToken('uciok')
        .then(() => {
          if (this.terminated || this.worker !== worker) {
            throw new Error('Stockfish client terminated during init')
          }
          this.send('isready')
          return this.waitForToken('readyok')
        })
        .then(() => {
          clearTimeout(timeout)
          if (!settled) {
            settled = true
            resolve()
          }
        })
        .catch((err) => {
          clearTimeout(timeout)
          handleStartupFailure(err instanceof Error ? err.message : String(err))
        })

      this.send('uci')
    })
  }

  private waitForToken(token: 'uciok' | 'readyok'): Promise<void> {
    return new Promise<void>((resolve) => {
      if (token === 'uciok') {
        this.uciOkResolvers.push(resolve)
      } else {
        this.readyResolvers.push(resolve)
      }
    })
  }

  private handleLine(line: string): void {
    if (line === 'uciok') {
      const resolvers = this.uciOkResolvers.splice(0)
      for (const r of resolvers) r()
      return
    }

    if (line === 'readyok') {
      const resolvers = this.readyResolvers.splice(0)
      for (const r of resolvers) r()
      return
    }

    if (line.startsWith('bestmove')) {
      const active = this.pendingSearch
      if (!active) return
      this.pendingSearch = null
      if (active.aborted) {
        active.resolve(null)
        return
      }
      active.resolve(parseBestMoveLine(line))
    }
  }

  private send(command: string): void {
    if (!this.worker || this.terminated) return
    this.worker.postMessage(command)
  }

  /**
   * Computes the best UCI move for the given FEN.
   * Stops any in-flight search cleanly before starting the new query.
   */
  async getBestMove(fen: string, opts?: StockfishBestMoveOptions): Promise<string | null> {
    await this.init()
    if (!this.worker || this.terminated) return null

    if (this.pendingSearch) {
      const prev = this.pendingSearch
      prev.aborted = true
      this.pendingSearch = null
      prev.resolve(null)
      this.send('stop')
      this.send('isready')
      await this.waitForToken('readyok')
      if (!this.worker || this.terminated) return null
    }

    const skillLevel =
      typeof opts?.skillLevel === 'number' && Number.isFinite(opts.skillLevel)
        ? Math.max(0, Math.min(20, Math.round(opts.skillLevel)))
        : 10

    const movetimeMs =
      typeof opts?.movetimeMs === 'number' && Number.isFinite(opts.movetimeMs) && opts.movetimeMs > 0
        ? Math.round(opts.movetimeMs)
        : undefined

    const depth =
      typeof opts?.depth === 'number' && Number.isFinite(opts.depth) && opts.depth > 0
        ? Math.round(opts.depth)
        : undefined

    this.send(`setoption name Skill Level value ${skillLevel}`)
    this.send(`position fen ${fen}`)

    const searchId = ++this.searchSeq

    return new Promise<string | null>((resolve) => {
      this.pendingSearch = {
        id: searchId,
        aborted: false,
        resolve,
      }

      if (depth !== undefined && movetimeMs !== undefined) {
        this.send(`go depth ${depth} movetime ${movetimeMs}`)
      } else if (depth !== undefined) {
        this.send(`go depth ${depth}`)
      } else {
        this.send(`go movetime ${movetimeMs ?? DEFAULT_MOVETIME_MS}`)
      }
    })
  }

  /** Terminates the underlying Web Worker and resolves any pending search as aborted (`null`). */
  terminate(): void {
    this.terminated = true
    this.initialized = false
    if (this.pendingSearch) {
      const active = this.pendingSearch
      active.aborted = true
      this.pendingSearch = null
      active.resolve(null)
    }
    this.cleanupWorkerOnly()
  }

  private cleanupWorkerOnly(): void {
    if (this.worker) {
      this.worker.terminate()
      this.worker = null
    }
    for (const resolve of this.uciOkResolvers.splice(0)) resolve()
    for (const resolve of this.readyResolvers.splice(0)) resolve()
  }
}

export function createStockfishClient(): StockfishClient {
  return new StockfishClient()
}
