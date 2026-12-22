import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { toast } from 'sonner'
import { getCurrentUser, signOut as signOutService } from '../services/auth.service'
import { disableDevicePushNotifications } from '../features/notifications/services/notification.service'
import { isSupabaseConfigured } from '../lib/supabase/client'
import { AuthContext } from './auth-context'
import type { AppUser } from './types'

function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null)
  const [loading, setLoading] = useState(true)

  const refreshUser = useCallback(async () => {
    const refreshedUser = await getCurrentUser()
    setUser(refreshedUser)
    return refreshedUser
  }, [])

  useEffect(() => {
    let active = true
    const restoreSession = async () => {
      try {
        const restoredUser = await getCurrentUser()
        if (active) setUser(restoredUser)
      } catch (error) {
        console.error('Could not restore the signed-in user.', error)
        toast.error('Could not restore your sign-in. Please sign in again.')
      } finally {
        if (active) setLoading(false)
      }
    }

    void restoreSession()
    return () => { active = false }
  }, [])

  const signOut = useCallback(async () => {
    if (isSupabaseConfigured()) {
      try {
        await disableDevicePushNotifications()
      } catch (error) {
        console.error('Could not fully remove the device push subscription during sign-out.', error)
        toast.error('Không thể đồng bộ việc tắt thông báo trên thiết bị.')
      }
    }
    await signOutService()
    setUser(null)
  }, [])

  const updateUser = useCallback((updatedUser: AppUser) => setUser(updatedUser), [])

  const value = useMemo(
    () => ({ user, loading, refreshUser, signOut, updateUser }),
    [user, loading, refreshUser, signOut, updateUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export default AuthProvider
