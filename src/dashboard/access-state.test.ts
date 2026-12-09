import { describe, expect, it } from 'vitest'
import type { AppUser } from './types'
import { getAccountAccessMessage } from './access-state'

const approvedUser: AppUser = {
  id: 'user-1',
  username: 'member',
  email: 'member@example.com',
  stageName: 'Member',
  role: 'member',
  roleName: 'Member',
  isAdmin: false,
  permissions: [],
  accountStatus: 'active',
  approvalStatus: 'approved',
  emailVerified: true,
  rejectionReason: null,
}

describe('account access state', () => {
  it('allows only verified, approved, active accounts through the route gate', () => {
    expect(getAccountAccessMessage(approvedUser)).toBeNull()
  })

  it('provides a pending-approval state after email verification', () => {
    expect(getAccountAccessMessage({ ...approvedUser, approvalStatus: 'pending' })).toMatchObject({
      title: 'Awaiting approval',
    })
  })

  it('shows rejection details and gives inactive status precedence over approval', () => {
    expect(getAccountAccessMessage({
      ...approvedUser,
      approvalStatus: 'rejected',
      rejectionReason: 'Please contact the house.',
    })?.message).toContain('Please contact the house.')
    expect(getAccountAccessMessage({
      ...approvedUser,
      approvalStatus: 'pending',
      accountStatus: 'inactive',
    })?.title).toBe('Account inactive')
  })

  it('requires email verification even if approval has already been granted', () => {
    expect(getAccountAccessMessage({ ...approvedUser, emailVerified: false })?.title).toBe('Verify your email')
  })
})
