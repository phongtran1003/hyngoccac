import type { AppUser } from '../../../dashboard/types'
import { updateDemoProfile } from '../../../services/mockAuth.service'
import { getAuthenticatedSupabaseClient } from '../../../services/auth.service'
import { isSupabaseConfigured } from '../../../lib/supabase/client'
import type { PasswordChangeValues, ProfileFormValues } from '../schemas/settings.schema'

export async function saveProfile(user: AppUser, values: ProfileFormValues): Promise<AppUser> {
  const updatedUser = { ...user, ...values }
  if (!isSupabaseConfigured()) {
    updateDemoProfile(updatedUser)
    return updatedUser
  }

  const supabase = await getAuthenticatedSupabaseClient()
  const { error: authError } = await supabase.auth.updateUser({
    email: values.email,
    data: { username: values.username, stage_name: values.stageName },
  })
  if (authError) throw authError

  const { error: profileError } = await supabase
    .from('profiles')
    .update({ username: values.username.toLowerCase(), stage_name: values.stageName })
    .eq('id', user.id)
  if (profileError) throw profileError
  return updatedUser
}

export async function changePassword(values: PasswordChangeValues): Promise<void> {
  if (!isSupabaseConfigured()) {
    throw new Error('Password changes are unavailable while using local demo authentication.')
  }

  const supabase = await getAuthenticatedSupabaseClient()
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
  if (sessionError) throw sessionError
  const email = sessionData.session?.user.email
  if (!email) throw new Error('Your account does not have an email address.')

  const { error: verifyError } = await supabase.auth.signInWithPassword({
    email,
    password: values.currentPassword,
  })
  if (verifyError) throw new Error('Your current password is incorrect.')

  const { error } = await supabase.auth.updateUser({ password: values.newPassword })
  if (error) throw error
}
