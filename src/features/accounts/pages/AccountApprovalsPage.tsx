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
      toast.error('This member must verify their email before approval.')
      return
    }

    try {
      await approveMutation.mutateAsync(member.id)
      toast.success(`${member.stageName}’s account was approved.`)
    } catch (error) {
      toast.error(getAccountApprovalErrorMessage(error, 'Could not approve this account.'))
    }
  }

  const reject = async () => {
    if (!rejecting) return
    try {
      await rejectMutation.mutateAsync({ id: rejecting.id, rejectionReason: reason })
      toast.success(`${rejecting.stageName}’s registration was rejected.`)
      setRejecting(null)
      setReason('')
    } catch (error) {
      toast.error(getAccountApprovalErrorMessage(error, 'Could not reject this account.'))
    }
  }

  return (
    <div className="dashboard-page">
      <PageHeader
        title="Account Approvals"
        subtitle="Review verified registrations before granting workspace access."
        actions={(
          <button
            className="button button-outline"
            type="button"
            onClick={() => void approvalsQuery.refetch()}
            disabled={approvalsQuery.isFetching}
          >
            <RefreshCw size={16} /> Refresh
          </button>
        )}
      />
      <section className="data-card">
        {approvalsQuery.isLoading ? (
          <div className="table-state">Loading account registrations…</div>
        ) : approvalsQuery.isError ? (
          <div className="table-state is-error">
            <p>{getAccountApprovalErrorMessage(approvalsQuery.error)}</p>
            <button className="button button-outline" type="button" onClick={() => void approvalsQuery.refetch()}>
              Try again
            </button>
          </div>
        ) : approvals.length === 0 ? (
          <div className="table-state">No registrations are awaiting approval.</div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Username</th>
                  <th>Email</th>
                  <th>Email verification</th>
                  <th>Registered</th>
                  <th><span className="sr-only">Actions</span></th>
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
                        <i />{member.emailVerified ? 'Verified' : 'Not verified'}
                      </span>
                    </td>
                    <td>{format(parseISO(member.createdAt), 'MMM d, yyyy')}</td>
                    <td>
                      <div className="row-actions">
                        <button
                          className="icon-button"
                          aria-label={`Approve ${member.stageName}`}
                          title={
                            approveMutation.isPending
                              ? 'Approving account…'
                              : member.emailVerified
                                ? 'Approve account'
                                : 'Email verification required'
                          }
                          disabled={approveMutation.isPending || rejectMutation.isPending}
                          onClick={() => void approve(member)}
                        >
                          <Check size={16} />
                        </button>
                        <button
                          className="icon-button action-delete"
                          aria-label={`Reject ${member.stageName}`}
                          title="Reject registration"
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
          title="Reject this registration?"
          description={`This will block ${rejecting.stageName} from accessing the workspace.`}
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
              <span>Reason (optional)</span>
              <textarea
                className="field-control"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={500}
                rows={3}
              />
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="button button-outline"
                onClick={() => { setRejecting(null); setReason('') }}
                disabled={rejectMutation.isPending}
              >
                Cancel
              </button>
              <button type="submit" className="button button-primary" disabled={rejectMutation.isPending}>
                {rejectMutation.isPending ? 'Rejecting…' : 'Reject registration'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}

export default AccountApprovalsPage
