import { getAuthenticatedSupabaseClient } from '../../../services/auth.service'
import type { MemberRole, MemberStatus } from '../../../dashboard/types'

export interface PendingAccountApproval {
  id: string
  username: string
  stageName: string
  email: string
  emailVerified: boolean
  role: MemberRole
  status: MemberStatus
  createdAt: string
}

export function getAccountApprovalErrorMessage(error: unknown): string {
  if (!error || typeof error !== 'object') return 'Could not load account registrations.'

  const value = error as Record<string, unknown>
  if (typeof value.message !== 'string' || value.message.trim() === '') {
    return 'Could not load account registrations.'
  }

  const diagnostic = [
    typeof value.code === 'string' ? `(${value.code})` : null,
    typeof value.details === 'string' && value.details ? value.details : null,
    typeof value.hint === 'string' && value.hint ? `Hint: ${value.hint}` : null,
  ].filter(Boolean)

  return [value.message, ...diagnostic].join(' ')
}

export async function listPendingAccountApprovals(): Promise<PendingAccountApproval[]> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase.rpc('list_pending_account_approvals')
  if (error) throw error
  return (data ?? []).map(mapApproval)
}

export async function approveMemberAccount(memberId: string): Promise<void> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { error } = await supabase.rpc('approve_member_account', { p_member_id: memberId })
  if (error) throw error
}

export async function rejectMemberAccount(memberId: string, reason: string): Promise<void> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { error } = await supabase.rpc('reject_member_account', {
    p_member_id: memberId,
    p_reason: reason.trim() || null,
  })
  if (error) throw error
}

function mapApproval(row: unknown): PendingAccountApproval {
  if (!row || typeof row !== 'object') {
    throw new Error('The account approval list returned an invalid record.')
  }
  const value = row as Record<string, unknown>
  if (
    typeof value.id !== 'string' ||
    typeof value.username !== 'string' ||
    typeof value.stage_name !== 'string' ||
    typeof value.email !== 'string' ||
    typeof value.email_verified !== 'boolean' ||
    !isMemberRole(value.role) ||
    !isMemberStatus(value.status) ||
    typeof value.created_at !== 'string'
  ) {
    throw new Error('The account approval list returned a record with an unsupported shape.')
  }

  return {
    id: value.id,
    username: value.username,
    stageName: value.stage_name,
    email: value.email,
    emailVerified: value.email_verified,
    role: value.role,
    status: value.status,
    createdAt: value.created_at,
  }
}

function isMemberRole(value: unknown): value is MemberRole {
  return value === 'admin' || value === 'qtv' || value === 'member'
}

function isMemberStatus(value: unknown): value is MemberStatus {
  return value === 'active' || value === 'inactive'
}
