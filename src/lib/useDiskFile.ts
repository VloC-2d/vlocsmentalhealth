import { useCallback, useEffect, useRef, useState } from 'react'
import { readFile, writeFile, type FileKey, type FileKind } from './api'

export type LoadStatus = 'loading' | 'ready' | 'error'

const SAVE_DELAY_MS = 400

/**
 * Loads a file from ~/DailyOS-Data and keeps it in sync on disk.
 *
 * - Edits are ignored until the file has loaded, so an empty default can never
 *   overwrite real data on disk.
 * - Saves are debounced and flushed on unmount / page hide.
 */
export function useDiskFile<T>(key: FileKey, kind: FileKind, fallback: T) {
  const [data, setData] = useState<T>(fallback)
  const [status, setStatus] = useState<LoadStatus>('loading')
  const [error, setError] = useState<string | null>(null)

  const statusRef = useRef<LoadStatus>('loading')
  const dirtyRef = useRef(false)
  const latestRef = useRef<T>(fallback)
  const lastCommittedRef = useRef<T>(fallback)

  useEffect(() => {
    let cancelled = false
    readFile<T>(key, kind)
      .then((loaded) => {
        if (cancelled) return
        lastCommittedRef.current = loaded
        latestRef.current = loaded
        setData(loaded)
        statusRef.current = 'ready'
        setStatus('ready')
      })
      .catch((err: unknown) => {
        if (cancelled) return
        statusRef.current = 'error'
        setStatus('error')
        setError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      cancelled = true
    }
  }, [key, kind])

  const update = useCallback((updater: T | ((prev: T) => T)) => {
    if (statusRef.current !== 'ready') return
    dirtyRef.current = true
    setData((prev) => {
      const next = typeof updater === 'function' ? (updater as (p: T) => T)(prev) : updater
      latestRef.current = next
      return next
    })
  }, [])

  // Debounced save whenever data changes through `update`.
  useEffect(() => {
    if (!dirtyRef.current) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      const snapshot = data
      dirtyRef.current = false
      writeFile(key, kind, snapshot)
        .then(() => {
          lastCommittedRef.current = snapshot
          if (!cancelled) setError(null)
        })
        .catch((err: unknown) => {
          if (cancelled) return
          dirtyRef.current = false
          latestRef.current = lastCommittedRef.current
          setData(lastCommittedRef.current)
          setError(err instanceof Error ? err.message : String(err))
        })
    }, SAVE_DELAY_MS)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [data, key, kind])

  // Flush pending changes when the page is hidden or the widget unmounts.
  useEffect(() => {
    const flush = (): void => {
      if (!dirtyRef.current) return
      dirtyRef.current = false
      void writeFile(key, kind, latestRef.current, { keepalive: true }).catch(() => undefined)
    }
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [key, kind])

  // Silently refresh when the tab becomes visible again so mobile edits appear without clobbering dirty edits.
  useEffect(() => {
    let cancelled = false
    const onVisibilityChange = (): void => {
      if (document.visibilityState !== 'visible') return
      if (statusRef.current !== 'ready' || dirtyRef.current) return
      void readFile<T>(key, kind)
        .then((loaded) => {
          if (cancelled || dirtyRef.current) return
          lastCommittedRef.current = loaded
          latestRef.current = loaded
          setData(loaded)
        })
        .catch(() => undefined)
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [key, kind])

  return { data, update, status, error }
}
