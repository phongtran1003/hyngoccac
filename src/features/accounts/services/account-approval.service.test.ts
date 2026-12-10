import { beforeEach, describe, expect, it, vi } from 'vitest'

const { rpcMock } = vi.hoisted(() => ({ rpcMock: vi.fn() }))

vi.mock('../../../services/auth.service', () => ({
  getAuthenticatedSupabaseClient: vi.fn(async () => ({ rpc: rpcMock })),
}))

import {
  approveMemberAccount,
  getAccountApprovalErrorMessage,
  listPendingAccountApprovals,
  rejectMemberAccount,
} from './account-approval.service'

describe('account approval service', () => {
  beforeEach(() => vi.clearAllMocks())

  it('maps the database approval queue without accepting invalid role or status values', async () => {
    rpcMock.mockResolvedValue({
      data: [{
        id: 'member-1',
        username: 'newmember',
        stage_name: 'New Member',
        email: 'new@example.com',
        email_verified: true,
        role: 'member',
        status: 'active',
        created_at: '2026-12-01T10:00:00.000Z',
      }],
      error: null,
    })

    await expect(listPendingAccountApprovals()).resolves.toEqual([{
      id: 'member-1',
      username: 'newmember',
      stageName: 'New Member',
      email: 'new@example.com',
      emailVerified: true,
      role: 'member',
      status: 'active',
      createdAt: '2026-12-01T10:00:00.000Z',
    }])
    expect(rpcMock).toHaveBeenCalledWith('list_pending_account_approvals')
  })

  it('records approval through the trusted RPC', async () => {
    rpcMock.mockResolvedValue({ data: null, error: null })

    await expect(approveMemberAccount('member-1')).resolves.toBeUndefined()
    expect(rpcMock).toHaveBeenCalledWith('approve_member_account', { p_member_id: 'member-1' })
  })

  it('trims rejection reasons before sending them to the trusted RPC', async () => {
    rpcMock.mockResolvedValue({ data: null, error: null })

    await rejectMemberAccount('member-1', '  Not a house member  ')
    expect(rpcMock).toHaveBeenCalledWith('reject_member_account', {
      p_member_id: 'member-1',
      p_reason: 'Not a house member',
    })
  })

  it('shows Supabase RPC diagnostics when the error is a plain object', () => {
    expect(getAccountApprovalErrorMessage({
      code: 'PGRST202',
      message: 'Could not find the function in the schema cache.',
      details: 'Searched for public.list_pending_account_approvals.',
      hint: 'Reload the schema cache.',
    })).toBe(
      'Could not find the function in the schema cache. (PGRST202) Searched for public.list_pending_account_approvals. Hint: Reload the schema cache.',
    )
  })

  it('uses the action-specific fallback when an error has no message', () => {
    expect(getAccountApprovalErrorMessage({}, 'Could not approve this account.'))
      .toBe('Could not approve this account.')
  })
})
