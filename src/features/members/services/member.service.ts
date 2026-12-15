import type { Member, MemberInput, MemberRole, MemberStatus } from '../../../dashboard/types'
import { getAuthenticatedSupabaseClient } from '../../../services/auth.service'
import { getAvatarDisplayUrl, resolveAvatarUrls } from '../../../services/avatar-storage.service'
import { memberSchema } from '../schemas/member.schema'

export async function listMembers(): Promise<Member[]> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase.rpc('list_member_directory')
  if (error) throw error
  const members: Member[] = (data ?? []).map(mapMember)
  const signedUrls = await resolveAvatarUrls(supabase, members.map((member) => member.avatarRef))
  return members.map((member) => ({
    ...member,
    avatarUrl: getAvatarDisplayUrl(member.avatarRef, signedUrls),
  }))
}

export async function createMember(): Promise<never> {
  throw new Error('Member accounts must be created through registration. Invitations are not available yet.')
}

export async function updateMember(
  id: string,
  input: MemberInput,
  originalAvatarUrl?: string | null,
): Promise<Member> {
  const values = memberSchema.parse({
    ...input,
    artistId: input.artistId ?? '',
    avatarUrl: input.avatarUrl ?? '',
  })
  const existing = (await listMembers()).find((member) => member.id === id)
  if (!existing) throw new Error('This member no longer exists.')

  const supabase = await getAuthenticatedSupabaseClient()
  const originalAvatar = originalAvatarUrl !== undefined ? originalAvatarUrl : existing.avatarUrl ?? null
  const nextAvatarRef = (values.avatarUrl || null) === originalAvatar
    ? existing.avatarRef
    : values.avatarUrl || null
  const { error } = await supabase.rpc('update_member_profile', {
    p_member_id: id,
    p_username: values.username.toLowerCase(),
    p_stage_name: values.stageName,
    p_artist_id: values.artistId || null,
    p_avatar_url: nextAvatarRef,
    p_role: values.role,
    p_status: values.status,
  })
  if (error) throw error

  const updatedMembers = await listMembers()
  const updated = updatedMembers.find((member) => member.id === id)
  if (!updated) throw new Error('The updated member could not be reloaded.')
  return updated
}

export async function deactivateMember(id: string): Promise<void> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { error } = await supabase.rpc('set_member_status', {
    p_member_id: id,
    p_status: 'inactive',
  })
  if (error) throw error
}

export async function hardDeleteMember(id: string): Promise<string[]> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase.functions.invoke<{
    ok: boolean
    cleanupWarnings: string[]
    error?: string
  }>('hard-delete-member', {
    body: { member_id: id },
  })

  if (error) {
    if ('context' in error && error.context instanceof Response) {
      let body: unknown
      try {
        body = await error.context.clone().json()
      } catch {
        throw error
      }
      if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') {
        throw new Error(body.error)
      }
    }
    throw error
  }
  if (!data || data.ok !== true || !Array.isArray(data.cleanupWarnings)) {
    throw new Error('The member deletion service returned an invalid response.')
  }
  return data.cleanupWarnings
}

function mapMember(row: unknown): Member {
  if (!row || typeof row !== 'object') throw new Error('The member directory returned an invalid record.')
  const value = row as Record<string, unknown>
  const role = value.role
  const roleName = value.role_name
  const status = value.status
  const artistId = value.artist_id

  if (
    typeof value.id !== 'string' ||
    typeof value.username !== 'string' ||
    typeof value.stage_name !== 'string' ||
    typeof value.email !== 'string' ||
    !isMemberRole(role) ||
    typeof roleName !== 'string' ||
    !isMemberStatus(status) ||
    typeof value.joined_at !== 'string' ||
    (artistId !== null && artistId !== undefined && typeof artistId !== 'string')
  ) {
    throw new Error('The member directory returned a record with an unsupported shape.')
  }

  return {
    id: value.id,
    username: value.username,
    stageName: value.stage_name,
    email: value.email,
    role,
    roleName,
    status,
    artistId: typeof artistId === 'string' ? artistId : null,
    joinedAt: value.joined_at,
    avatarRef: typeof value.avatar_url === 'string' ? value.avatar_url : null,
    avatarUrl: null,
  }
}

function isMemberRole(value: unknown): value is MemberRole {
  return value === 'admin' || value === 'qtv' || value === 'member'
}

function isMemberStatus(value: unknown): value is MemberStatus {
  return value === 'active' || value === 'inactive'
}
