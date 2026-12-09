import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import AuthCard from '../../components/auth/AuthCard'
import AuthLayout from '../../components/auth/AuthLayout'
import { getAccessStateMessage, getAccountAccessMessage } from '../../dashboard/access-state'
import type { AccountAccessRestriction } from '../../dashboard/access-state'
import { useAuth } from '../../dashboard/useAuth'

function AccountAccessPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { user, loading, refreshUser, signOut } = useAuth()
  const [checking, setChecking] = useState(false)

  if (loading) {
    return <main className="auth-restoring"><span className="spinner" />Checking account access…</main>
  }
  const accessState = parseAccessRestriction(searchParams.get('state'))
  if (!user && !accessState) return <Navigate to="/login" replace />

  const accessMessage = user
    ? getAccountAccessMessage(user)
    : accessState
      ? getAccessStateMessage(accessState)
      : null
  if (!accessMessage) return <Navigate to="/dashboard" replace />

  const checkStatus = async () => {
    setChecking(true)
    try {
      const currentUser = await refreshUser()
      if (!currentUser) {
        navigate('/login', { replace: true })
      } else if (!getAccountAccessMessage(currentUser)) {
        navigate('/dashboard', { replace: true })
        toast.success('Your account is approved. Welcome to the workspace.')
      } else {
        toast.info('Your account is still awaiting access.')
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not refresh account status.')
    } finally {
      setChecking(false)
    }
  }

  const handleSignOut = async () => {
    try {
      await signOut()
      navigate('/login', { replace: true })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not sign out. Please try again.')
    }
  }

  return (
    <AuthLayout>
      <AuthCard
        title={accessMessage.title}
        subtitle={accessMessage.message}
        footer={
          user
            ? <button className="text-link" type="button" onClick={() => void handleSignOut()}>Sign out</button>
            : <Link to="/login">Back to sign in</Link>
        }
      >
        {user?.approvalStatus === 'pending' && user.emailVerified && user.accountStatus === 'active' && (
          <button className="auth-submit" type="button" onClick={() => void checkStatus()} disabled={checking}>
            {checking ? 'Checking…' : 'Check approval status'}
          </button>
        )}
      </AuthCard>
    </AuthLayout>
  )
}

function parseAccessRestriction(value: string | null): AccountAccessRestriction | null {
  if (value === 'email_unverified' || value === 'pending' || value === 'rejected' || value === 'inactive') {
    return value
  }
  return null
}

export default AccountAccessPage
