import { useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { useState } from 'react'
import PageHeader from '../../../components/shared/PageHeader'
import { formatBytes, getStorageUsage } from '../services/storage-usage.service'

const MB = 1024 * 1024
const GB = 1024 * MB

// Supabase plan quotas (database size / file storage). Pick the plan that matches your project.
const plans = {
  free: { label: 'Free', databaseBytes: 500 * MB, storageBytes: 1 * GB },
  pro: { label: 'Pro', databaseBytes: 8 * GB, storageBytes: 100 * GB },
} as const
type PlanKey = keyof typeof plans

function loadPlan(): PlanKey {
  const stored = localStorage.getItem('hnc-supabase-plan')
  return stored === 'pro' ? 'pro' : 'free'
}

function UsageCard({ title, used, limit }: { title: string; used: number; limit: number }) {
  const percent = Math.min(100, (used / limit) * 100)
  const level = percent >= 90 ? 'danger' : percent >= 70 ? 'warn' : 'ok'
  return (
    <section className="data-card storage-card">
      <h2>{title}</h2>
      <div className="storage-figures">
        <strong>{formatBytes(used)}</strong>
        <span>of {formatBytes(limit)}</span>
      </div>
      <div className="storage-bar" role="progressbar" aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100}>
        <span className={`storage-bar-fill is-${level}`} style={{ width: `${percent}%` }} />
      </div>
      <p className="storage-meta">
        {percent.toFixed(1)}% used · <b>{formatBytes(Math.max(0, limit - used))}</b> remaining
      </p>
    </section>
  )
}

function StorageUsagePage() {
  const [plan, setPlan] = useState<PlanKey>(loadPlan)
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['storage-usage'],
    queryFn: getStorageUsage,
  })
  const limits = plans[plan]

  return (
    <div className="dashboard-page">
      <PageHeader
        title="Storage"
        subtitle="Monitor how much Supabase database and file storage is used and what is left."
        actions={
          <>
            <label className="filter-control">
              <select
                aria-label="Supabase plan"
                value={plan}
                onChange={(event) => {
                  const next = event.target.value as PlanKey
                  setPlan(next)
                  localStorage.setItem('hnc-supabase-plan', next)
                }}
              >
                {Object.entries(plans).map(([key, item]) => <option key={key} value={key}>{item.label} plan</option>)}
              </select>
            </label>
            <button type="button" className="button button-outline" onClick={() => void refetch()} disabled={isFetching}>
              <RefreshCw size={16} /> Refresh
            </button>
          </>
        }
      />

      {isLoading ? (
        <div className="table-state">Measuring storage…</div>
      ) : isError ? (
        <div className="table-state is-error">
          {error instanceof Error ? error.message : 'Could not load storage usage.'} Make sure the latest Supabase migration has been applied.
        </div>
      ) : data && (
        <>
          <div className="storage-grid">
            <UsageCard title="Database" used={data.databaseBytes} limit={limits.databaseBytes} />
            <UsageCard title="File storage (avatars, images)" used={data.storageBytes} limit={limits.storageBytes} />
          </div>

          <section className="data-card">
            <div className="storage-section-title"><h2>Database tables</h2><span>{data.tables.length} tables · sorted by size</span></div>
            <div className="table-scroll">
              <table className="data-table">
                <thead><tr><th>Table</th><th>Rows (approx.)</th><th>Size</th><th>Share</th></tr></thead>
                <tbody>
                  {data.tables.map((table) => (
                    <tr key={table.name}>
                      <td>{table.name}</td>
                      <td>{table.rowEstimate.toLocaleString()}</td>
                      <td>{formatBytes(table.bytes)}</td>
                      <td>{data.databaseBytes ? ((table.bytes / data.databaseBytes) * 100).toFixed(1) : '0.0'}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="data-card">
            <div className="storage-section-title"><h2>Storage buckets</h2><span>{data.storageObjects.toLocaleString()} files</span></div>
            <div className="table-scroll">
              <table className="data-table">
                <thead><tr><th>Bucket</th><th>Files</th><th>Size</th></tr></thead>
                <tbody>
                  {data.buckets.map((bucket) => (
                    <tr key={bucket.name}><td>{bucket.name}</td><td>{bucket.objects.toLocaleString()}</td><td>{formatBytes(bucket.bytes)}</td></tr>
                  ))}
                </tbody>
              </table>
              {!data.buckets.length && <div className="table-state">No files stored yet.</div>}
            </div>
          </section>
        </>
      )}
    </div>
  )
}

export default StorageUsagePage
