import type {
  VoteMonth,
  VoteMonthStatus,
  VoteSong,
  VoteSongStatus,
  VoteStatisticsArtist,
  VoteStatisticsVoter,
} from '../../../dashboard/types'
import { getAuthenticatedSupabaseClient } from '../../../services/auth.service'
import { getAvatarDisplayUrl, resolveAvatarUrls } from '../../../services/avatar-storage.service'

export interface VoteSongInput {
  monthId: string
  title: string
  originalTitle: string
  coverUrl: string
  songUrl: string
  originalArtist: string
  voteDate: string
  status: VoteSongStatus
  notes: string
  artistIds: string[]
}

export interface CreatedVoteSong {
  id: string
  status: VoteSongStatus
}

export async function listVoteStatistics(): Promise<VoteMonth[]> {
  const supabase = await getAuthenticatedSupabaseClient()
  const [{ data, error }, { data: voterData, error: voterError }] = await Promise.all([
    supabase.rpc('list_vote_statistics'),
    supabase.rpc('list_vote_voters'),
  ])
  if (error) throw error
  if (voterError) throw voterError
  if (!Array.isArray(data)) return []

  const votersBySongId = mapVoteVoters(voterData)
  const months = data.map(mapMonth).map((month) => ({
    ...month,
    songs: month.songs.map((song) => ({
      ...song,
      voters: votersBySongId.get(song.id) ?? [],
    })),
  }))
  const signedUrls = await resolveAvatarUrls(
    supabase,
    months.flatMap((month) => month.songs.flatMap((song) =>
      [
        ...song.artists.flatMap((artist) => [artist.avatarPath, artist.accountAvatarUrl]),
        ...song.voters.map((voter) => voter.avatarPath),
      ],
    )),
  )
  return months.map((month) => ({
    ...month,
    songs: month.songs.map((song) => ({
      ...song,
      artists: song.artists.map((artist) => ({
        ...artist,
        avatarUrl: getAvatarDisplayUrl(artist.avatarPath, signedUrls)
          ?? getAvatarDisplayUrl(artist.accountAvatarUrl, signedUrls),
      })),
      voters: song.voters.map((voter) => ({
        ...voter,
        avatarUrl: getAvatarDisplayUrl(voter.avatarPath, signedUrls),
      })),
    })),
  }))
}

export async function createVoteMonth(input: {
  month: number
  year: number
  description: string
  status: VoteMonthStatus
  startAt: string | null
  endAt: string | null
  showPublicResults: boolean
}): Promise<void> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { error } = await supabase.rpc('create_vote_month', {
    p_month: input.month,
    p_year: input.year,
    p_description: input.description,
    p_status: input.status,
    p_start_at: input.startAt,
    p_end_at: input.endAt,
    p_show_public_results: input.showPublicResults,
  })
  if (error) throw error
}

export async function updateVoteMonth(id: string, input: {
  month: number
  year: number
  description: string
  status: VoteMonthStatus
  startAt: string | null
  endAt: string | null
  showPublicResults: boolean
}): Promise<void> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { error } = await supabase.rpc('update_vote_month', {
    p_id: id,
    p_month: input.month,
    p_year: input.year,
    p_description: input.description,
    p_status: input.status,
    p_start_at: input.startAt,
    p_end_at: input.endAt,
    p_show_public_results: input.showPublicResults,
  })
  if (error) throw error
}

export async function deleteVoteMonth(id: string, confirmDeleteSongs: boolean): Promise<void> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { error } = await supabase.rpc('delete_vote_month', {
    p_id: id,
    p_confirm_delete_songs: confirmDeleteSongs,
  })
  if (error) throw error
}

export async function createVoteSong(input: VoteSongInput): Promise<string> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase.rpc('create_vote_song_with_artists', {
    p_month_id: input.monthId,
    p_title: input.title,
    p_original_title: input.originalTitle,
    p_cover_url: input.coverUrl,
    p_song_url: input.songUrl,
    p_original_artist: input.originalArtist,
    p_vote_date: input.voteDate ? new Date(`${input.voteDate}T12:00:00`).toISOString() : null,
    p_status: input.status,
    p_notes: input.notes,
    p_artist_ids: input.artistIds,
  })
  if (error) throw error
  return getVoteSongId(data)
}

export async function createVoteSongsBatch(input: {
  monthId: string
  songs: Omit<VoteSongInput, 'monthId'>[]
}): Promise<CreatedVoteSong[]> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase.rpc('create_vote_songs_batch', {
    p_month_id: input.monthId,
    p_songs: input.songs.map((song) => ({
      title: song.title,
      original_title: song.originalTitle,
      cover_url: song.coverUrl,
      song_url: song.songUrl,
      original_artist: song.originalArtist,
      vote_date: song.voteDate ? new Date(`${song.voteDate}T12:00:00`).toISOString() : null,
      status: song.status,
      notes: song.notes,
      artist_ids: song.artistIds,
    })),
  })
  if (error) throw error
  if (!Array.isArray(data)) throw new Error('Vote service returned an invalid batch result.')
  return data.map((row) => {
    if (
      typeof row !== 'object'
      || row === null
      || !('id' in row)
      || typeof row.id !== 'string'
      || !('status' in row)
      || !isVoteSongStatus(row.status)
    ) {
      throw new Error('Vote service returned an invalid song in the batch result.')
    }
    return { id: row.id, status: row.status }
  })
}

export async function updateVoteSong(id: string, input: VoteSongInput): Promise<string> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase.rpc('update_vote_song_with_artists', {
    p_id: id,
    p_month_id: input.monthId,
    p_title: input.title,
    p_original_title: input.originalTitle,
    p_cover_url: input.coverUrl,
    p_song_url: input.songUrl,
    p_original_artist: input.originalArtist,
    p_vote_date: input.voteDate ? new Date(`${input.voteDate}T12:00:00`).toISOString() : null,
    p_status: input.status,
    p_notes: input.notes,
    p_artist_ids: input.artistIds,
  })
  if (error) throw error
  return getVoteSongId(data)
}

export async function deleteVoteSong(id: string): Promise<void> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { error } = await supabase.rpc('delete_vote_song', { p_id: id })
  if (error) throw error
}

export async function addVoteSongArtists(songId: string, artistIds: string[], role: string, status: string): Promise<void> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { error } = await supabase.rpc('add_vote_song_artists', {
    p_song_id: songId,
    p_artist_ids: artistIds,
    p_role: role,
    p_status: status,
  })
  if (error) throw error
}

export async function updateVoteSongArtist(id: string, role: string, status: string): Promise<void> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { error } = await supabase.rpc('update_vote_song_artist', {
    p_id: id,
    p_role: role,
    p_status: status,
  })
  if (error) throw error
}

export async function removeVoteSongArtist(id: string): Promise<void> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { error } = await supabase.rpc('remove_vote_song_artist', { p_id: id })
  if (error) throw error
}

function getVoteSongId(data: unknown): string {
  if (typeof data !== 'object' || data === null || !('id' in data) || typeof data.id !== 'string') {
    throw new Error('Vote service returned an invalid song identifier.')
  }
  return data.id
}

function isVoteSongStatus(value: unknown): value is VoteSongStatus {
  return value === 'planning' || value === 'voting' || value === 'completed' || value === 'cancelled'
}

function mapMonth(row: unknown): VoteMonth {
  if (!row || typeof row !== 'object') throw new Error('Vote months returned an invalid record.')
  const value = row as Record<string, unknown>
  if (
    typeof value.month !== 'number'
    || typeof value.year !== 'number'
    || typeof value.month_id !== 'string'
    || typeof value.status !== 'string'
    || !Array.isArray(value.songs)
  ) throw new Error('Vote months returned an unsupported record shape.')
  return {
    id: value.month_id,
    month: value.month,
    year: value.year,
    description: typeof value.description === 'string' ? value.description : null,
    status: value.status as VoteMonthStatus,
    startAt: nullableText(value.start_at),
    endAt: nullableText(value.end_at),
    showPublicResults: typeof value.show_public_results === 'boolean' ? value.show_public_results : true,
    songs: value.songs.map(mapSong),
  }
}

function mapSong(row: unknown): VoteSong {
  if (!row || typeof row !== 'object') throw new Error('Vote songs returned an invalid record.')
  const value = row as Record<string, unknown>
  if (
    typeof value.id !== 'string'
    || typeof value.month_id !== 'string'
    || typeof value.title !== 'string'
    || typeof value.status !== 'string'
    || typeof value.vote_count !== 'number'
    || !Array.isArray(value.artists)
  ) throw new Error('Vote songs returned an unsupported record shape.')
  return {
    id: value.id,
    monthId: value.month_id,
    title: value.title,
    originalTitle: nullableText(value.original_title),
    coverUrl: nullableText(value.cover_url),
    songUrl: nullableText(value.song_url),
    originalArtist: nullableText(value.original_artist),
    voteDate: nullableText(value.vote_date),
    status: value.status as VoteSongStatus,
    notes: nullableText(value.notes),
    createdAt: typeof value.created_at === 'string' ? value.created_at : '',
    updatedAt: typeof value.updated_at === 'string' ? value.updated_at : '',
    voteCount: typeof value.vote_count === 'number'
      ? value.vote_count
      : value.artists.length,
    artists: value.artists.map(mapArtist),
    voters: [],
  }
}

function mapVoteVoters(data: unknown): Map<string, VoteStatisticsVoter[]> {
  if (!Array.isArray(data)) return new Map()
  const votersBySongId = new Map<string, VoteStatisticsVoter[]>()
  for (const row of data) {
    if (!row || typeof row !== 'object') throw new Error('Vote voter data returned an invalid record.')
    const value = row as Record<string, unknown>
    if (typeof value.song_id !== 'string' || !Array.isArray(value.voters)) {
      throw new Error('Vote voter data returned an unsupported record shape.')
    }
    votersBySongId.set(value.song_id, value.voters.map(mapVoter))
  }
  return votersBySongId
}

function mapVoter(row: unknown): VoteStatisticsVoter {
  if (!row || typeof row !== 'object') throw new Error('Vote voter returned an invalid record.')
  const value = row as Record<string, unknown>
  if (typeof value.id !== 'string' || typeof value.stage_name !== 'string' || typeof value.voted_at !== 'string') {
    throw new Error('Vote voter returned an unsupported record shape.')
  }
  return {
    id: value.id,
    artistId: nullableText(value.artist_id),
    voteSource: value.vote_source === 'manager' ? 'manager' : 'account',
    stageName: value.stage_name,
    username: nullableText(value.username),
    artistStageName: nullableText(value.artist_stage_name),
    avatarPath: nullableText(value.avatar_url),
    avatarUrl: null,
    votedAt: value.voted_at,
  }
}

function mapArtist(row: unknown): VoteStatisticsArtist {
  if (!row || typeof row !== 'object') throw new Error('Vote artists returned an invalid record.')
  const value = row as Record<string, unknown>
  if (typeof value.id !== 'string' || typeof value.stage_name !== 'string') {
    throw new Error('Vote artists returned an unsupported record shape.')
  }
  return {
    participationId: nullableText(value.participation_id) ?? undefined,
    id: value.id,
    stageName: value.stage_name,
    status: value.status === 'inactive' ? 'inactive' : 'active',
    username: nullableText(value.username),
    accountId: nullableText(value.account_id),
    accountStageName: nullableText(value.account_stage_name),
    accountAvatarUrl: nullableText(value.account_avatar_url),
    avatarPath: nullableText(value.avatar_path),
    avatarUrl: null,
    participationRole: nullableText(value.participation_role),
    participationStatus: nullableText(value.participation_status),
  }
}

function nullableText(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}
