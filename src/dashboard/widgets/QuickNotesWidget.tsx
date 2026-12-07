import { useSyncExternalStore } from 'react'
import { Card } from '../../components/Card'
import { getSyncState, subscribeSync } from '../../lib/api'
import { useDiskFile } from '../../lib/useDiskFile'

export function QuickNotesWidget() {
  const { data, update, status, error } = useDiskFile<string>('quick-notes', 'text', '')
  const sync = useSyncExternalStore(subscribeSync, getSyncState)

  return (
    <Card
      index="05"
      title="QUICK NOTES"
      className="span-5 notes"
      status={status}
      error={error}
      actions={<span className="mono-telemetry">quick-notes.md</span>}
    >
      <textarea
        className="notes__area"
        value={data}
        onChange={(e) => update(e.target.value)}
        placeholder="// Write Markdown notes here — persisted directly to ~/DailyOS-Data/dashboard/quick-notes.md"
        spellCheck
        aria-label="Quick notes"
      />
      <p className="notes__meta">
        <span>{data.length} CHARS</span>
        <span>{sync.pending > 0 ? 'SYNCING...' : 'SAVED'}</span>
      </p>
    </Card>
  )
}
