import type { Artist, MemberStatus } from '../../../dashboard/types'
import { getAuthenticatedSupabaseClient } from '../../../services/auth.service'
import {
  AVATAR_BUCKET,
  createArtistAvatarPath,
  getAvatarDisplayUrl,
  isArtistAvatarPath,
  resolveAvatarUrls,
} from '../../../services/avatar-storage.service'

export async function listArtists(): Promise<Artist[]> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase.rpc('list_artists')
  if (error) throw error
  const artists: Artist[] = (data ?? []).map(mapArtist)
  const signedUrls = await resolveAvatarUrls(supabase, artists.flatMap((artist) => [
    artist.avatarPath,
    artist.accountAvatarRef,
  ]))
  return artists.map((artist) => ({
    ...artist,
    avatarUrl: getAvatarDisplayUrl(artist.avatarPath, signedUrls),
    accountAvatarUrl: getAvatarDisplayUrl(artist.accountAvatarRef, signedUrls),
  }))
}

export async function createArtist(
  stageName: string,
  status: MemberStatus = 'active',
  facebookName: string | null = null,
  facebookUrl: string | null = null,
): Promise<string> {
  const name = stageName.trim()
  if (!name) throw new Error('Artist name is required.')

  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase.from('artists').insert({
    stage_name: name,
    status,
    facebook_name: facebookName,
    facebook_url: facebookUrl,
  }).select('id').single()
  if (error) throwArtistError(error)
  if (!data || typeof data.id !== 'string') throw new Error('The artist was created but its ID could not be loaded.')
  return data.id
}

export async function updateArtist(
  id: string,
  stageName: string,
  status: MemberStatus,
  facebookName: string | null = null,
  facebookUrl: string | null = null,
): Promise<void> {
  const name = stageName.trim()
  if (!name) throw new Error('Artist name is required.')

  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase
    .from('artists')
    .update({
      stage_name: name,
      status,
      facebook_name: facebookName,
      facebook_url: facebookUrl,
    })
    .eq('id', id)
    .select('id')
    .maybeSingle()
  if (error) throwArtistError(error)
  if (!data) throw new Error('You are not authorized to update this artist.')
}

export async function setArtistStatus(id: string, status: MemberStatus): Promise<void> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase
    .from('artists')
    .update({ status })
    .eq('id', id)
    .select('id')
    .maybeSingle()
  if (error) throw error
  if (!data) throw new Error('You are not authorized to change this artist’s status.')
}

export async function updateArtistAvatar(
  id: string,
  file: File | null,
  previousPath: string | null,
): Promise<{ cleanupWarning: string | null }> {
  const supabase = await getAuthenticatedSupabaseClient()
  const nextPath = file ? createArtistAvatarPath(id, file) : null

  if (file && nextPath) {
    const { error } = await supabase.storage.from(AVATAR_BUCKET).upload(nextPath, file, {
      contentType: file.type,
      upsert: false,
    })
    if (error) {
      if (error.message.toLowerCase().includes('row-level security')) {
        const { data: canEditMembers, error: permissionError } = await supabase.rpc(
          'has_house_permission',
          { p_page: 'members', p_action: 'edit' },
        )
        if (!permissionError && canEditMembers === false) {
          throw new Error('Your account needs the members.edit permission to upload artist avatars.')
        }
      }
      throw new Error(`Could not upload artist avatar: ${error.message}`)
    }
  }

  try {
    let update = supabase.from('artists').update({ avatar_path: nextPath }).eq('id', id)
    update = previousPath
      ? update.eq('avatar_path', previousPath)
      : update.is('avatar_path', null)
    const { data, error } = await update.select('id').maybeSingle()
    if (error) throwArtistError(error)
    if (!data) throw new Error('The artist avatar changed. Refresh the artist list and try again.')
  } catch (error) {
    if (nextPath) {
      const { error: cleanupError } = await supabase.storage.from(AVATAR_BUCKET).remove([nextPath])
      if (cleanupError) {
        throw new Error(`${errorMessage(error)} The uploaded image could not be cleaned up: ${cleanupError.message}`)
      }
    }
    throw error
  }

  return { cleanupWarning: await removeUnreferencedAvatar(supabase, previousPath, nextPath) }
}

export async function deleteArtist(id: string, avatarPath: string | null = null): Promise<string | null> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { error } = await supabase.rpc('delete_artist', { p_artist_id: id })
  if (error) throw normalizeDeleteError(error)
  return removeUnreferencedAvatar(supabase, avatarPath, null)
}

async function removeUnreferencedAvatar(
  supabase: Awaited<ReturnType<typeof getAuthenticatedSupabaseClient>>,
  previousPath: string | null,
  nextPath: string | null,
): Promise<string | null> {
  if (!previousPath || previousPath === nextPath || !isArtistAvatarPath(previousPath)) return null

  const { data: isReferenced, error } = await supabase.rpc('artist_avatar_path_is_referenced', {
    p_avatar_path: previousPath,
  })
  if (error) return `The old image could not be checked for other references: ${error.message}`
  if (typeof isReferenced !== 'boolean') return 'The old image could not be checked for other references.'
  if (isReferenced) return null

  const { error: removeError } = await supabase.storage.from(AVATAR_BUCKET).remove([previousPath])
  return removeError ? `The old image could not be deleted: ${removeError.message}` : null
}

function normalizeDeleteError(error: unknown): Error {
  if (error instanceof Error) return error
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
    if ('code' in error && error.code === 'PGRST202') {
      return new Error('Artist deletion is not installed yet. Apply migration 20261210030000_artist_delete_and_unique_name.sql in Supabase, then try again.')
    }
    return new Error(error.message)
  }
  return new Error('Could not delete this artist. Check the Supabase migration and your account permissions.')
}

function throwArtistError(error: { code?: string; message: string }): never {
  if (error.code === '23505') throw new Error('An artist with this stage name already exists.')
  throw error
}

function mapArtist(row: unknown): Artist {
  if (!row || typeof row !== 'object') throw new Error('The artist directory returned an invalid record.')
  const value = row as Record<string, unknown>
  if (
    typeof value.id !== 'string'
    || typeof value.stage_name !== 'string'
    || !isMemberStatus(value.status)
    || typeof value.created_at !== 'string'
    || !isNullableString(value.facebook_name)
    || !isNullableString(value.facebook_url)
    || (value.username !== null && typeof value.username !== 'string')
    || !isNullableString(value.account_id)
    || !isNullableString(value.account_stage_name)
    || !isNullableString(value.account_avatar_url)
    || !isNullableString(value.avatar_path)
  ) {
    throw new Error('The artist directory returned a record with an unsupported shape.')
  }
  return {
    id: value.id,
    stageName: value.stage_name,
    facebookName: value.facebook_name,
    facebookUrl: value.facebook_url,
    status: value.status,
    username: typeof value.username === 'string' ? value.username : null,
    accountId: typeof value.account_id === 'string' ? value.account_id : null,
    accountStageName: typeof value.account_stage_name === 'string' ? value.account_stage_name : null,
    accountAvatarUrl: value.account_avatar_url,
    accountAvatarRef: value.account_avatar_url,
    avatarPath: value.avatar_path,
    avatarUrl: null,
    createdAt: value.created_at,
  }
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
    return error.message
  }
  return 'Could not save this artist avatar.'
}

function isMemberStatus(value: unknown): value is MemberStatus {
  return value === 'active' || value === 'inactive'
}
