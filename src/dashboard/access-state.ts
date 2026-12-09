import type { AppUser } from './types'

export type AccountAccessRestriction = 'email_unverified' | 'pending' | 'rejected' | 'inactive'

export function getAccountAccessMessage(user: AppUser): { title: string; message: string } | null {
  if (!user.emailVerified) {
    return getAccessStateMessage('email_unverified')
  }
  if (user.accountStatus === 'inactive') {
    return getAccessStateMessage('inactive')
  }
  if (user.approvalStatus === 'rejected') {
    return getAccessStateMessage('rejected', user.rejectionReason)
  }
  if (user.approvalStatus === 'pending') {
    return getAccessStateMessage('pending')
  }
  return null
}

export function getAccessStateMessage(
  state: AccountAccessRestriction,
  reason: string | null = null,
): { title: string; message: string } {
  if (state === 'email_unverified') {
    return {
      title: 'Verify your email',
      message: 'Check your email and follow the verification link before accessing the workspace.',
    }
  }
  if (state === 'inactive') {
    return {
      title: 'Account inactive',
      message: 'An Admin has deactivated this account. Contact an Admin if you think this is a mistake.',
    }
  }
  if (state === 'rejected') {
    return {
      title: 'Registration not approved',
      message: reason
        ? `An Admin or QTV did not approve this registration: ${reason}`
        : 'An Admin or QTV did not approve this registration. Contact the house administrator for more information.',
    }
  }
  return {
    title: 'Awaiting approval',
    message: 'Your email is verified. An Admin or QTV must approve your account before you can access the workspace.',
  }
}
