import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { format, parseISO } from 'date-fns'
import { vi } from 'date-fns/locale'
import { Check, Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import ConfirmDialog from '../../../components/shared/ConfirmDialog'
import Modal from '../../../components/shared/Modal'
import PageHeader from '../../../components/shared/PageHeader'
import type { VoiceReviewSubmission } from '../../../dashboard/types'
import { useAuth } from '../../../dashboard/useAuth'
import { approveRecording, listVoiceSubmissions, rejectRecording } from '../services/recording.service'

function VoiceReviewPage() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const { data: submissions = [], isLoading, isError } = useQuery({
    queryKey: ['recordings', 'voice-review'],
    queryFn: listVoiceSubmissions,
  })
  const [search, setSearch] = useState('')
  const [onlyPending, setOnlyPending] = useState(true)
  const [approving, setApproving] = useState<VoiceReviewSubmission | null>(null)
  const [rejecting, setRejecting] = useState<VoiceReviewSubmission | null>(null)

  const visible = useMemo(() => submissions.filter((item) =>
    (item.approvalSource === 'project' || !onlyPending || item.status === 'pending_review')
    && `${item.artistName} ${item.songName} ${item.roleInSong}`.toLowerCase().includes(search.toLowerCase()),
  ), [submissions, onlyPending, search])

  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['recordings', 'voice-review'] }),
    queryClient.invalidateQueries({ queryKey: ['recordings', 'my'] }),
  ])
  const approveMutation = useMutation({ mutationFn: approveRecording, onSuccess: refresh })
  const rejectMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => rejectRecording(id, reason),
    onSuccess: refresh,
  })

  const approve = async () => {
    if (!approving) return
    if (approving.artistId === user?.id) {
      toast.error('Bạn không thể duyệt yêu cầu của chính mình.')
      setApproving(null)
      return
    }
    try {
      await approveMutation.mutateAsync(approving.id)
      toast.success(`Đã duyệt yêu cầu của ${approving.artistName}.`)
      setApproving(null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể duyệt yêu cầu.')
    }
  }

  return (
    <div className="dashboard-page">
      <PageHeader title="Yêu cầu ghi âm" subtitle="Duyệt hoặc từ chối yêu cầu ghi âm đã gửi; phần mềm kiểm tra giọng hoạt động độc lập." />
      <div className="recording-toolbar">
        <label className="toolbar-search">
          <Search size={17} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm nghệ sĩ, bài hát hoặc vai trò" />
        </label>
        <label className="filter-control pending-only-filter">
          <input type="checkbox" checked={onlyPending} onChange={(event) => setOnlyPending(event.target.checked)} />
          Chỉ chờ duyệt bản ghi voice
        </label>
      </div>

      {isLoading ? (
        <div className="table-state">Đang tải yêu cầu…</div>
      ) : isError ? (
        <div className="table-state is-error">Không thể tải danh sách yêu cầu.</div>
      ) : !visible.length ? (
        <div className="empty-state"><Check size={28} /><h3>Không có yêu cầu nào</h3><p>Chưa có yêu cầu phù hợp với bộ lọc.</p></div>
      ) : (
        <div className="voice-review-list">
          {visible.map((submission) => (
            <article className="voice-review-card" key={submission.id}>
              <div className="voice-review-heading">
                <div>
                  <h3>{submission.songName}</h3>
                  <p>{submission.artistName} · {submission.roleInSong}{submission.recordingSection ? ` · ${submission.recordingSection}` : ''}</p>
                </div>
                <span className={`status-badge status-${submission.status}`}>{submission.status === 'pending_review' ? 'Chờ duyệt' : submission.status === 'approved' ? 'Đã duyệt' : submission.status === 'cancelled' ? 'Đã hủy' : 'Bị từ chối'}</span>
              </div>
              <div className="voice-review-meta">
                <span>
                  {submission.approvalSource === 'project' ? 'Admin duyệt: ' : 'Nộp: '}
                  {format(parseISO(submission.submittedAt), 'd MMM yyyy HH:mm', { locale: vi })}
                </span>
                {submission.approvalSource === 'submission' && <span>Phiên bản {submission.version}</span>}
                {submission.deadline && <span>Deadline: {format(parseISO(submission.deadline), 'd MMM yyyy', { locale: vi })}</span>}
              </div>
              {submission.approvalSource === 'project' && (
                <p className="artist-note"><strong>Đã được Admin đánh dấu duyệt trong Quản lý PJ.</strong></p>
              )}
              {submission.note && <p className="artist-note"><strong>Ghi chú nghệ sĩ:</strong> {submission.note}</p>}
              {submission.rejectionReason && <p className="rejection-feedback"><strong>Đã từ chối:</strong> {submission.rejectionReason}</p>}
              {submission.status === 'pending_review' && submission.artistId !== user?.id && (
                <div className="modal-actions">
                  <button type="button" className="button button-danger" onClick={() => setRejecting(submission)}><X size={16} /> Từ chối</button>
                  <button type="button" className="button button-primary" onClick={() => setApproving(submission)}><Check size={16} /> Duyệt</button>
                </div>
              )}
              {submission.status === 'pending_review' && submission.artistId === user?.id && (
                <p className="self-review-note">Bạn không thể tự duyệt yêu cầu của chính mình.</p>
              )}
            </article>
          ))}
        </div>
      )}

      {approving && (
        <ConfirmDialog
          title="Duyệt yêu cầu này?"
          message={`Yêu cầu phiên bản ${approving.version} của ${approving.artistName} sẽ được đánh dấu đã duyệt.`}
          confirmLabel="Duyệt yêu cầu"
          busy={approveMutation.isPending}
          onCancel={() => setApproving(null)}
          onConfirm={() => void approve()}
        />
      )}
      {rejecting && (
        <RejectRecordingModal
          submission={rejecting}
          busy={rejectMutation.isPending}
          onClose={() => setRejecting(null)}
          onReject={async (reason) => {
            try {
              await rejectMutation.mutateAsync({ id: rejecting.id, reason })
              toast.success('Đã từ chối yêu cầu và yêu cầu thu lại.')
              setRejecting(null)
            } catch (error) {
              toast.error(error instanceof Error ? error.message : 'Không thể từ chối yêu cầu.')
            }
          }}
        />
      )}
    </div>
  )
}

function RejectRecordingModal({
  submission,
  busy,
  onClose,
  onReject,
}: {
  submission: VoiceReviewSubmission
  busy: boolean
  onClose: () => void
  onReject: (reason: string) => void
}) {
  const [reason, setReason] = useState('')
  return (
    <Modal title="Từ chối yêu cầu" description={`${submission.artistName} · Phiên bản ${submission.version}`} onClose={onClose}>
      <div className="recording-reject-form">
        <label>Lý do bắt buộc
          <textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={5}
            placeholder="Ví dụ: Cao độ chưa đúng, timing chưa ăn nhịp..."
          />
        </label>
      </div>
      <div className="modal-actions">
        <button type="button" className="button button-outline" onClick={onClose} disabled={busy}>Hủy</button>
        <button
          type="button"
          className="button button-danger"
          disabled={busy || !reason.trim()}
          onClick={() => onReject(reason.trim())}
        >
          {busy ? 'Đang lưu...' : 'Từ chối & yêu cầu thu lại'}
        </button>
      </div>
    </Modal>
  )
}

export default VoiceReviewPage
