
import { useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { useState } from 'react'
import PageHeader from '../../../components/shared/PageHeader'
import { formatBytes, getStorageUsage } from '../services/storage-usage.service'

const MB = 1024 * 1024
const GB = 1024 * MB

// Hạn mức các gói Supabase (dung lượng cơ sở dữ liệu / lưu trữ tệp).
const plans = {
  free: { label: 'Miễn phí', databaseBytes: 500 * MB, storageBytes: 1 * GB },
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
        <span>trên {formatBytes(limit)}</span>
      </div>

      <div
        className="storage-bar"
        role="progressbar"
        aria-valuenow={Math.round(percent)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <span className={`storage-bar-fill is-${level}`} style={{ width: `${percent}%` }} />
      </div>

      <p className="storage-meta">
        Đã sử dụng {percent.toFixed(1)}% · Còn lại{' '}
        <b>{formatBytes(Math.max(0, limit - used))}</b>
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
        title="Dung lượng lưu trữ"
        subtitle="Theo dõi dung lượng cơ sở dữ liệu và tệp đã sử dụng, cùng với dung lượng còn lại trên Supabase."
        actions={
          <>
            <label className="filter-control">
              <select
                aria-label="Gói Supabase"
                value={plan}
                onChange={(event) => {
                  const next = event.target.value as PlanKey
                  setPlan(next)
                  localStorage.setItem('hnc-supabase-plan', next)
                }}
              >
                {Object.entries(plans).map(([key, item]) => (
                  <option key={key} value={key}>
                    Gói {item.label}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              className="button button-outline"
              onClick={() => void refetch()}
              disabled={isFetching}
            >
              <RefreshCw size={16} />
              Làm mới
            </button>
          </>
        }
      />

      {isLoading ? (
        <div className="table-state">Đang kiểm tra dung lượng lưu trữ…</div>
      ) : isError ? (
        <div className="table-state is-error">
          {error instanceof Error ? error.message : 'Không thể tải thông tin dung lượng.'}{' '}
          Hãy đảm bảo rằng bạn đã áp dụng bản cập nhật cơ sở dữ liệu (migration) mới nhất trên Supabase.
        </div>
      ) : data && (
        <>
          <div className="storage-grid">
            <UsageCard
              title="Cơ sở dữ liệu"
              used={data.databaseBytes}
              limit={limits.databaseBytes}
            />

            <UsageCard
              title="Lưu trữ tệp (ảnh đại diện, hình ảnh)"
              used={data.storageBytes}
              limit={limits.storageBytes}
            />
          </div>

          <section className="data-card">
            <div className="storage-section-title">
              <h2>Các bảng cơ sở dữ liệu</h2>
              <span>{data.tables.length} bảng · Sắp xếp theo dung lượng</span>
            </div>

            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Tên bảng</th>
                    <th>Số dòng (ước tính)</th>
                    <th>Dung lượng</th>
                    <th>Tỷ lệ sử dụng</th>
                  </tr>
                </thead>

                <tbody>
                  {data.tables.map((table) => (
                    <tr key={table.name}>
                      <td>{table.name}</td>
                      <td>{table.rowEstimate.toLocaleString()}</td>
                      <td>{formatBytes(table.bytes)}</td>
                      <td>
                        {data.databaseBytes
                          ? ((table.bytes / data.databaseBytes) * 100).toFixed(1)
                          : '0.0'}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="data-card">
            <div className="storage-section-title">
              <h2>Kho lưu trữ tệp</h2>
              <span>{data.storageObjects.toLocaleString()} tệp</span>
            </div>

            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Tên kho</th>
                    <th>Số lượng tệp</th>
                    <th>Dung lượng</th>
                  </tr>
                </thead>

                <tbody>
                  {data.buckets.map((bucket) => (
                    <tr key={bucket.name}>
                      <td>{bucket.name}</td>
                      <td>{bucket.objects.toLocaleString()}</td>
                      <td>{formatBytes(bucket.bytes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {!data.buckets.length && (
                <div className="table-state">Chưa có tệp nào được lưu trữ.</div>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  )
}

export default StorageUsagePage
