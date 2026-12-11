
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { format, parseISO } from 'date-fns'
import { Check, RefreshCw, X } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import Modal from '../../../components/shared/Modal'
import PageHeader from '../../../components/shared/PageHeader'
import {
  approveMemberAccount,
  getAccountApprovalErrorMessage,
  listPendingAccountApprovals,
  rejectMemberAccount,
} from '../services/account-approval.service'
import type { PendingAccountApproval } from '../services/account-approval.service'

function AccountApprovalsPage() {
  const queryClient = useQueryClient()
  const [rejecting, setRejecting] = useState<PendingAccountApproval | null>(null)
  const [reason, setReason] = useState('')
  const approvalsQuery = useQuery({
    queryKey: ['account-approvals'],
    queryFn: listPendingAccountApprovals,
  })

  const invalidateApprovalData = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['account-approvals'] }),
      queryClient.invalidateQueries({ queryKey: ['members'] }),
      queryClient.invalidateQueries({ queryKey: ['activities', 'recent'] }),
      queryClient.invalidateQueries({ queryKey: ['profile-admin-audit'] }),
    ])
  }

  const approveMutation = useMutation({
    mutationFn: approveMemberAccount,
    onSuccess: invalidateApprovalData,
  })
  const rejectMutation = useMutation({
    mutationFn: ({ id, rejectionReason }: { id: string; rejectionReason: string }) =>
      rejectMemberAccount(id, rejectionReason),
    onSuccess: invalidateApprovalData,
  })
  const approvals = approvalsQuery.data ?? []

  const approve = async (member: PendingAccountApproval) => {
    if (!member.emailVerified) {
      toast.error('Thành viên cần xác minh email trước khi được duyệt.')
      return
    }

    try {
      await approveMutation.mutateAsync(member.id)
      toast.success(`Tài khoản của ${member.stageName} đã được phê duyệt.`)
    } catch (error) {
      toast.error(getAccountApprovalErrorMessage(error, 'Không thể phê duyệt tài khoản này.'))
    }
  }

  const reject = async () => {
    if (!rejecting) return
    try {
      await rejectMutation.mutateAsync({ id: rejecting.id, rejectionReason: reason })
      toast.success(`Đơn đăng ký của ${rejecting.stageName} đã bị từ chối.`)
      setRejecting(null)
      setReason('')
    } catch (error) {
      toast.error(getAccountApprovalErrorMessage(error, 'Không thể từ chối tài khoản này.'))
    }
  }

  return (
    <div className="dashboard-page">
      <PageHeader
        title="Phê duyệt tài khoản"
        subtitle="Kiểm tra các tài khoản đã xác minh email trước khi cấp quyền truy cập vào hệ thống."
        actions={(
          <button
            className="button button-outline"
            type="button"
            onClick={() => void approvalsQuery.refetch()}
            disabled={approvalsQuery.isFetching}
          >
            <RefreshCw size={16} /> Làm mới
          </button>
        )}
      />
      <section className="data-card">
        {approvalsQuery.isLoading ? (
          <div className="table-state">Đang tải danh sách tài khoản đăng ký…</div>
        ) : approvalsQuery.isError ? (
          <div className="table-state is-error">
            <p>{getAccountApprovalErrorMessage(approvalsQuery.error)}</p>
            <button className="button button-outline" type="button" onClick={() => void approvalsQuery.refetch()}>
              Thử lại
            </button>
          </div>
        ) : approvals.length === 0 ? (
          <div className="table-state">Hiện không có tài khoản nào đang chờ phê duyệt.</div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Thành viên</th>
                  <th>Tên đăng nhập</th>
                  <th>Email</th>
                  <th>Xác minh email</th>
                  <th>Ngày đăng ký</th>
                  <th><span className="sr-only">Thao tác</span></th>
                </tr>
              </thead>
              <tbody>
                {approvals.map((member) => (
                  <tr key={member.id}>
                    <td><strong>{member.stageName}</strong></td>
                    <td>@{member.username}</td>
                    <td>{member.email}</td>
                    <td>
                      <span className={`member-status member-${member.emailVerified ? 'active' : 'inactive'}`}>
                        <i />{member.emailVerified ? 'Đã xác minh' : 'Chưa xác minh'}
                      </span>
                    </td>
                    <td>{format(parseISO(member.createdAt), 'dd/MM/yyyy')}</td>
                    <td>
                      <div className="row-actions">
                        <button
                          className="icon-button"
                          aria-label={`Phê duyệt ${member.stageName}`}
                          title={
                            approveMutation.isPending
                              ? 'Đang phê duyệt tài khoản…'
                              : member.emailVerified
                                ? 'Phê duyệt tài khoản'
                                : 'Yêu cầu xác minh email trước'
                          }
                          disabled={approveMutation.isPending || rejectMutation.isPending}
                          onClick={() => void approve(member)}
                        >
                          <Check size={16} />
                        </button>
                        <button
                          className="icon-button action-delete"
                          aria-label={`Từ chối ${member.stageName}`}
                          title="Từ chối đăng ký"
                          disabled={approveMutation.isPending || rejectMutation.isPending}
                          onClick={() => { setRejecting(member); setReason('') }}
                        >
                          <X size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {rejecting && (
        <Modal
          title="Từ chối đăng ký này?"
          description={`Thao tác này sẽ chặn ${rejecting.stageName} truy cập vào hệ thống.`}
          onClose={() => { setRejecting(null); setReason('') }}
        >
          <form
            className="modal-form"
            onSubmit={(event) => {
              event.preventDefault()
              void reject()
            }}
          >
            <label className="form-field">
              <span>Lý do từ chối (không bắt buộc)</span>
              <textarea
                className="field-control"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={500}
                rows={3}
                placeholder="Nhập lý do từ chối đăng ký..."
              />
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="button button-outline"
                onClick={() => { setRejecting(null); setReason('') }}
                disabled={rejectMutation.isPending}
              >
                Hủy
              </button>
              <button type="submit" className="button button-primary" disabled={rejectMutation.isPending}>
                {rejectMutation.isPending ? 'Đang từ chối…' : 'Từ chối đăng ký'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}

export default AccountApprovalsPage
