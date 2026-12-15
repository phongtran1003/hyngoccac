import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { format, parseISO } from 'date-fns'
import { vi } from 'date-fns/locale'
import { CalendarDays, Clock3, ExternalLink, Mic2, Music2, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import ConfirmDialog from '../../../components/shared/ConfirmDialog'
import Modal from '../../../components/shared/Modal'
import PageHeader from '../../../components/shared/PageHeader'
import type { RecordingAssignment, RecordingStatus } from '../../../dashboard/types'
import { cancelRecordingRequest, getRecordingStatistics, listMyRecordings, submitRecording } from '../services/recording.service'

const filters: { value: 'all' | RecordingStatus; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'assigned', label: 'Được giao' },
  { value: 'recording', label: 'Đang thu' },
  { value: 'pending_review', label: 'Chờ duyệt' },
  { value: 'rejected', label: 'Cần thu lại' },
  { value: 'approved', label: 'Đã duyệt' },
]

function MyRecordingsPage() {
  const queryClient = useQueryClient()
  const { data: recordings = [], isLoading, isError } = useQuery({
    queryKey: ['recordings', 'my'],
    queryFn: listMyRecordings,
  })
  const { data: statistics = {} } = useQuery({
    queryKey: ['recordings', 'statistics'],
    queryFn: getRecordingStatistics,
  })
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<(typeof filters)[number]['value']>('all')
  const [selected, setSelected] = useState<RecordingAssignment | null>(null)
  const [canceling, setCanceling] = useState<RecordingAssignment | null>(null)

  const visible = useMemo(() => recordings.filter((item) =>
    item.songName.toLowerCase().includes(search.toLowerCase())
    && (filter === 'all' || item.status === filter),
  ), [recordings, search, filter])

  const invalidate = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['recordings', 'my'] }),
    queryClient.invalidateQueries({ queryKey: ['recordings', 'voice-review'] }),
    queryClient.invalidateQueries({ queryKey: ['recordings', 'statistics'] }),
  ])

  const submitMutation = useMutation({
    mutationFn: ({ id, note }: { id: string; note: string }) => submitRecording(id, null, note),
    onSuccess: invalidate,
  })
  const cancelMutation = useMutation({
    mutationFn: cancelRecordingRequest,
    onSuccess: invalidate,
  })

  const handleCancelRequest = async () => {
    if (!canceling) return
    try {
      await cancelMutation.mutateAsync(canceling.id)
      toast.success('Đã hủy yêu cầu duyệt. Bạn có thể gửi lại khi sẵn sàng.')
      setCanceling(null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể hủy yêu cầu duyệt.')
    }
  }

  return (
    <div className="dashboard-page">
      <PageHeader title="Ghi âm của tôi" subtitle="Các bài hát được giao, tiến độ thu âm và kết quả duyệt giọng." />

      <div className="stat-grid recording-stat-grid">
        {[
          ['Tổng giao', statistics.total_assignments],
          ['Cần thu', statistics.recording],
          ['Chờ duyệt', statistics.pending_review],
          ['Cần thu lại', statistics.rejected],
          ['Đã duyệt', statistics.approved],
        ].map(([label, value]) => (
          <div className="stat-card" key={String(label)}>
            <span className="stat-label">{String(label)}</span>
            <strong>{Number(value ?? 0)}</strong>
          </div>
        ))}
      </div>

      <div className="recording-toolbar">
        <label className="toolbar-search">
          <Search size={17} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm tên bài hát" />
        </label>
        <div className="recording-filters">
          {filters.map((item) => (
            <button
              type="button"
              key={item.value}
              className={filter === item.value ? 'is-active' : ''}
              onClick={() => setFilter(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="recording-grid">{[1, 2, 3].map((key) => <div className="recording-card is-skeleton" key={key} />)}</div>
      ) : isError ? (
        <div className="table-state is-error">Không thể tải danh sách ghi âm.</div>
      ) : !visible.length ? (
        <div className="empty-state"><Mic2 size={28} /><h3>Chưa có bài ghi âm nào</h3><p>Bài hát được giao cho bạn sẽ xuất hiện tại đây.</p></div>
      ) : (
        <div className="recording-grid">
          {visible.map((item) => (
            <article className="recording-card" key={item.id}>
              <button type="button" className="recording-card-main" onClick={() => setSelected(item)}>
                <div className="recording-cover">
                  {item.coverUrl ? <img src={item.coverUrl} alt="" /> : <Music2 size={28} />}
                </div>
                <div className="recording-card-copy">
                  <h3>{item.songName}</h3>
                  <p>{item.roleInSong}{item.recordingSection ? ` · ${item.recordingSection}` : ''}</p>
                  <span className={`status-badge status-${item.status}`}>{recordingStatusLabel(item.status)}</span>
                </div>
              </button>
              <div className="recording-card-meta">
                <span><CalendarDays size={14} /> {item.deadline ? format(parseISO(item.deadline), 'd MMM yyyy', { locale: vi }) : 'Chưa có deadline'}</span>
                <span><Clock3 size={14} /> Phiên bản {item.submissions.length}</span>
              </div>
            </article>
          ))}
        </div>
      )}

      {selected && (
        <RecordingDetailsModal
          recording={selected}
          busy={submitMutation.isPending}
          onClose={() => setSelected(null)}
          onCancelRequest={() => {
            setCanceling(selected)
            setSelected(null)
          }}
          onSubmit={async (note) => {
            try {
              await submitMutation.mutateAsync({ id: selected.id, note })
              toast.success('Đã gửi yêu cầu duyệt.')
              setSelected(null)
            } catch (error) {
              toast.error(error instanceof Error ? error.message : 'Không thể gửi yêu cầu duyệt.')
            }
          }}
        />
      )}
      {canceling && (
        <ConfirmDialog
          title="Hủy yêu cầu duyệt?"
          message={`Yêu cầu duyệt “${canceling.songName}” sẽ được hủy. Bạn có thể gửi lại sau; lịch sử sẽ được giữ với trạng thái Đã hủy.`}
          confirmLabel="Hủy yêu cầu"
          onCancel={() => setCanceling(null)}
          onConfirm={() => void handleCancelRequest()}
          busy={cancelMutation.isPending}
        />
      )}
    </div>
  )
}

function RecordingDetailsModal({
  recording,
  busy,
  onClose,
  onCancelRequest,
  onSubmit,
}: {
  recording: RecordingAssignment
  busy: boolean
  onClose: () => void
  onCancelRequest: () => void
  onSubmit: (note: string) => void
}) {
  const [note, setNote] = useState('')

  return (
    <Modal title={recording.songName} description="Chi tiết nhiệm vụ ghi âm" onClose={onClose} size="lg">
      <div className="recording-detail">
        <div className="recording-detail-info">
          <span className={`status-badge status-${recording.status}`}>{recordingStatusLabel(recording.status)}</span>
          <dl>
            <div><dt>Vai trò</dt><dd>{recording.roleInSong}</dd></div>
            <div><dt>Đoạn thu</dt><dd>{recording.recordingSection || 'Toàn bộ bài'}</dd></div>
            <div><dt>Deadline</dt><dd>{recording.deadline ? format(parseISO(recording.deadline), 'd MMM yyyy HH:mm', { locale: vi }) : 'Chưa đặt'}</dd></div>
          </dl>
          {recording.description && <p>{recording.description}</p>}
          {recording.instruction && <div className="recording-note"><strong>Hướng dẫn</strong><p>{recording.instruction}</p></div>}
          {recording.beatLink && <a className="text-link" href={recording.beatLink} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Mở instrumental/beat</a>}
          {recording.referenceLink && <a className="text-link" href={recording.referenceLink} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Tài liệu tham khảo</a>}
        </div>

        {recording.status !== 'approved' && recording.status !== 'pending_review' && (
          <div className="recording-submit-form">
            <label>Ghi chú tùy chọn
              <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} />
            </label>
            <button type="button" className="button button-primary" onClick={() => onSubmit(note)} disabled={busy}>
              Gửi yêu cầu duyệt
            </button>
          </div>
        )}
        {recording.status === 'pending_review' && (
          <div className="recording-submit-form">
            <p>Đã gửi yêu cầu duyệt. Nếu gửi nhầm, bạn có thể hủy khi yêu cầu chưa được xét duyệt.</p>
            <button type="button" className="button button-outline" onClick={onCancelRequest}>
              Hủy yêu cầu duyệt
            </button>
          </div>
        )}

        <div className="submission-history">
          <h3>Lịch sử yêu cầu duyệt</h3>
          {!recording.submissions.length ? <p className="muted">Chưa có yêu cầu nào.</p> : recording.submissions.map((submission) => (
            <div className="submission-row" key={submission.id}>
              <div><strong>Phiên bản {submission.version}</strong><small>{format(parseISO(submission.submittedAt), 'd MMM yyyy HH:mm', { locale: vi })}</small></div>
              <span className={`status-badge status-${submission.status}`}>{submission.status === 'approved' ? 'Đã duyệt' : submission.status === 'rejected' ? 'Bị từ chối' : submission.status === 'cancelled' ? 'Đã hủy' : 'Chờ duyệt'}</span>
              {submission.rejectionReason && <p className="rejection-feedback"><strong>Lý do:</strong> {submission.rejectionReason}</p>}
            </div>
          ))}
        </div>
      </div>
    </Modal>
  )
}

function recordingStatusLabel(status: RecordingStatus): string {
  const labels: Record<RecordingStatus, string> = {
    assigned: 'Được giao',
    recording: 'Đang ghi âm',
    pending_review: 'Chờ duyệt',
    rejected: 'Cần thu lại',
    approved: 'Đã duyệt',
  }
  return labels[status]
}

export default MyRecordingsPage
