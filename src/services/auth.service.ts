import type { Session } from '@supabase/supabase-js'
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase/client'
import type { LoginValues, RegisterValues } from '../schemas/auth.schema'
import type { AppUser, ApprovalStatus, MemberRole, MemberStatus, RolePermission } from '../dashboard/types'
import { isRemovedVotePermission, isRolePermission } from '../dashboard/permissions'
import { getAvatarDisplayUrl, resolveAvatarUrls } from './avatar-storage.service'
import {
  clearDemoSession,
  createDemoAccount,
  createDemoSession,
  readDemoSession,
} from './mockAuth.service'

export type AuthResult =
  | { kind: 'signed-in'; session: Session | null; user: AppUser }
  | {
      kind: 'access-blocked'
      accessState: 'email_unverified' | 'pending' | 'rejected' | 'inactive'
      message: string
    }
  | { kind: 'email-already-registered' }
  | { kind: 'verification-required' }
  | { kind: 'mock-account-created' }

async function loadAppUser(
  supabase: Awaited<ReturnType<typeof getSupabaseClient>>,
  user: Session['user'],
): Promise<AppUser> {
  const { data, error } = await supabase.rpc('get_current_app_profile')
  console.log('[AUTH RPC RESULT]', {
  data,
  error,
  currentUser: supabase.auth.getUser(),
})
  if (error) throw error
  if (!data || typeof data !== 'object') throw new Error('Your application profile could not be loaded.')

  const profile = data as Record<string, unknown>
  const permissions = profile.permissions
  const role = isMemberRole(profile.role) ? profile.role : null
  const accountStatus = isMemberStatus(profile.status) ? profile.status : null
  const approvalStatus = isApprovalStatus(profile.approval_status) ? profile.approval_status : null
  if (
    typeof profile.username !== 'string' ||
    typeof profile.stage_name !== 'string' ||
    !role ||
    typeof profile.role_name !== 'string' ||
    typeof profile.is_admin !== 'boolean' ||
    !accountStatus ||
    !approvalStatus ||
    typeof profile.email_verified !== 'boolean' ||
    !Array.isArray(permissions) ||
    !permissions.every((permission) => isRolePermission(permission) || isRemovedVotePermission(permission))
  ) {
    throw new Error('Your application profile has an unsupported format. Please contact an administrator.')
  }

  const rolePermissions: RolePermission[] = permissions.filter(isRolePermission)

  const avatarRef = typeof profile.avatar_url === 'string' ? profile.avatar_url : null
  const avatarUrls = await resolveAvatarUrls(supabase, [avatarRef])

  return {
    id: user.id,
    username: profile.username,
    email: user.email ?? '',
    stageName: profile.stage_name,
    role,
    roleName: profile.role_name,
    isAdmin: profile.is_admin,
    permissions: rolePermissions,
    accountStatus,
    approvalStatus,
    emailVerified: profile.email_verified,
    rejectionReason: typeof profile.rejection_reason === 'string' ? profile.rejection_reason : null,
    avatarUrl: getAvatarDisplayUrl(avatarRef, avatarUrls),
  }
}

export async function registerAccount(values: RegisterValues): Promise<AuthResult> {
  if (!isSupabaseConfigured()) {
    createDemoAccount({
      id: crypto.randomUUID(),
      username: values.username.toLowerCase(),
      email: values.email.toLowerCase(),
      stageName: values.stageName,
    })
    return { kind: 'mock-account-created' }
  }

  const supabase = await getSupabaseClient()
  const { data, error } = await supabase.auth.signUp({
    email: values.email.trim().toLowerCase(),
    password: values.password,
    options: {
      data: {
        username: values.username.toLowerCase(),
        stage_name: values.stageName,
      },
      emailRedirectTo: `${window.location.origin}/auth/callback`,
    },
  })

  if (error) {
    if (isEmailAlreadyRegisteredError(error.message)) {
      return { kind: 'email-already-registered' }
    }
    throw error
  }
  if (data.user?.identities?.length === 0) {
    return { kind: 'email-already-registered' }
  }
  if (data.session) {
    return { kind: 'signed-in', session: data.session, user: await loadAppUser(supabase, data.session.user) }
  }
  return { kind: 'verification-required' }
}

function isEmailAlreadyRegisteredError(message: string): boolean {
  const normalizedMessage = message.toLowerCase()
  return (
    normalizedMessage.includes('already registered') ||
    normalizedMessage.includes('email already exists') ||
    normalizedMessage.includes('email address already exists')
  )
}

export async function signIn(values: LoginValues, rememberMe: boolean): Promise<AuthResult> {
  const identifier = values.identifier.trim()

  if (!isSupabaseConfigured()) {
    return {
      kind: 'signed-in',
      session: null,
      user: createDemoSession(identifier, rememberMe),
    }
  }

  if (identifier.includes('@')) {
    const supabase = await getSupabaseClient(rememberMe)
    const { data, error } = await supabase.auth.signInWithPassword({
      email: identifier,
      password: values.password,
    })

    if (error) throw error
    if (!data.session) throw new Error('Unable to start your session. Please try again.')
    return { kind: 'signed-in', session: data.session, user: await loadAppUser(supabase, data.session.user) }
  }

  const supabase = await getSupabaseClient(rememberMe)
  const { data, error } = await supabase.functions.invoke<{
    access_token?: string
    refresh_token?: string
    access_state?: 'email_unverified' | 'pending' | 'rejected' | 'inactive'
    message?: string
  }>('username-login', {
    body: {
      username: identifier.trim().toLowerCase(),
      password: values.password,
    },
  })

  if (error) throw error
  if (data?.access_state && isAccountAccessRestriction(data.access_state)) {
    return {
      kind: 'access-blocked',
      accessState: data.access_state,
      message: accessStateMessage(data.access_state),
    }
  }
  if (data?.access_state) throw new Error('The username sign-in service returned an unsupported account state.')
  if (!data?.access_token || !data.refresh_token) {
    throw new Error('The username sign-in service returned an invalid response.')
  }

  const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
    access_token: data.access_token,
    refresh_token: data.refresh_token,
  })

  if (sessionError) throw sessionError
  if (!sessionData.session) throw new Error('Unable to start your session. Please try again.')
  return {
    kind: 'signed-in',
    session: sessionData.session,
    user: await loadAppUser(supabase, sessionData.session.user),
  }
}

export async function sendPasswordReset(identifier: string): Promise<void> {
  if (!isSupabaseConfigured()) {
    throw new Error('Password reset is unavailable while using local demo authentication.')
  }

  const email = identifier.trim()
  if (!email.includes('@')) {
    throw new Error('Enter your email address above to receive a password reset link.')
  }

  const supabase = await getSupabaseClient()
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/login`,
  })
  if (error) throw error
}

export async function getCurrentUser(): Promise<AppUser | null> {
  if (!isSupabaseConfigured()) return readDemoSession()
  clearDemoSession()

  for (const rememberMe of [true, false]) {
    const supabase = await getSupabaseClient(rememberMe)
    const { data, error } = await supabase.auth.getSession()
    if (error) throw error
    if (data.session) return loadAppUser(supabase, data.session.user)
  }
  return null
}

export async function getAuthenticatedSupabaseClient() {
  if (!isSupabaseConfigured()) throw new Error('Supabase is not configured.')
  for (const rememberMe of [true, false]) {
    const client = await getSupabaseClient(rememberMe)
    const { data, error } = await client.auth.getSession()
    if (error) throw error
    if (data.session) return client
  }
  throw new Error('Your session has expired. Please sign in again.')
}

export async function signOut(): Promise<void> {
  clearDemoSession()
  if (!isSupabaseConfigured()) return

  for (const rememberMe of [true, false]) {
    const supabase = await getSupabaseClient(rememberMe)
    const { data, error } = await supabase.auth.getSession()
    if (error) throw error
    if (data.session) {
      const { error: signOutError } = await supabase.auth.signOut()
      if (signOutError) throw signOutError
    }
  }
}

export function getAuthErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : ''
  const normalizedMessage = message.toLowerCase()
  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? error.status
      : typeof error === 'object' &&
          error !== null &&
          'context' in error &&
          typeof error.context === 'object' &&
          error.context !== null &&
          'status' in error.context
        ? error.context.status
        : undefined

  if (normalizedMessage.includes('already registered') || normalizedMessage.includes('duplicate key')) {
    return 'That email address or username is already in use.'
  }
  if (normalizedMessage.includes('database error saving new user')) {
    return 'Could not create your account. The username may already be in use; try another username.'
  }
  if (status === 401) {
    return 'The username/email or password you entered is incorrect.'
  }
  if (
    normalizedMessage.includes('invalid login credentials') ||
    normalizedMessage.includes('invalid username or password')
  ) {
    return 'The username/email or password you entered is incorrect.'
  }
  if (normalizedMessage.includes('email not confirmed')) {
    return 'Please verify your email address before signing in.'
  }
  if (normalizedMessage.includes('failed to fetch')) {
    return 'Could not reach the authentication service. Check your connection and try again.'
  }
  return message || 'Something went wrong. Please try again.'
}

function isMemberRole(value: unknown): value is MemberRole {
  return value === 'admin' || value === 'qtv' || value === 'member'
}

function isMemberStatus(value: unknown): value is MemberStatus {
  return value === 'active' || value === 'inactive'
}

function isApprovalStatus(value: unknown): value is ApprovalStatus {
  return value === 'pending' || value === 'approved' || value === 'rejected'
}

function isAccountAccessRestriction(
  value: unknown,
): value is 'email_unverified' | 'pending' | 'rejected' | 'inactive' {
  return value === 'email_unverified' || value === 'pending' || value === 'rejected' || value === 'inactive'
}

function accessStateMessage(state: 'email_unverified' | 'pending' | 'rejected' | 'inactive'): string {
  if (state === 'email_unverified') return 'Please verify your email address before signing in.'
  if (state === 'pending') return 'Your account is awaiting Admin or QTV approval.'
  if (state === 'rejected') return 'This account was not approved.'
  return 'This account is inactive.'
}
