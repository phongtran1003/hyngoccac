import { getAuthenticatedSupabaseClient } from '../../../services/auth.service'
import { getAvatarDisplayUrl, resolveAvatarUrls } from '../../../services/avatar-storage.service'

export interface PublicVoteSong {
  id: string
  title: string
  originalTitle: string | null
  coverUrl: string | null
  songUrl: string | null
  originalArtist: string | null
  status: 'planning' | 'voting' | 'completed' | 'cancelled'
  notes: string | null
  voteCount: number
  currentUserVoted: boolean
  currentUserVoteSource: 'account' | 'manager' | null
  participatingArtists: { id: string; stageName: string }[]
}

export interface PublicVoteMonth {
  id: string
  month: number
  year: number
  monthKey: string
  description: string | null
  status: 'planning' | 'open' | 'closed'
  startAt: string | null
  endAt: string | null
  showPublicResults: boolean
  songs: PublicVoteSong[]
}

export interface VoteHistoryItem {
  recordId: string
  votedAt: string
  songId: string
  songTitle: string
  songStatus: PublicVoteSong['status']
  monthId: string
  month: number
  year: number
  monthStatus: PublicVoteMonth['status']
  voteSource: 'account' | 'manager'
}

export interface PublicVoteArtist {
  id: string
  stageName: string
  avatarUrl: string | null
}

export async function hasLinkedArtistForVoting(userId: string): Promise<boolean> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase
    .from('profiles')
    .select('artist_id')
    .eq('id', userId)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new Error('Your account profile could not be loaded.')
  return typeof data.artist_id === 'string'
}

export async function listPublicVotes(monthKey?: string): Promise<PublicVoteMonth[]> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase.rpc('list_public_votes', monthKey ? { p_month_key: monthKey } : {})
  if (error) throw error
  if (!Array.isArray(data)) return []
  return data.map(mapMonth)
}

export async function listPublicVoteArtists(songId: string): Promise<PublicVoteArtist[]> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase.rpc('list_public_vote_artists', { p_song_id: songId })
  if (error) throw error
  if (!Array.isArray(data)) throw new Error('Dữ liệu nghệ sĩ bình chọn không hợp lệ.')
  const artists = data.map((row) => {
    if (!row || typeof row !== 'object') throw new Error('Dữ liệu nghệ sĩ bình chọn không hợp lệ.')
    const value = row as Record<string, unknown>
    if (typeof value.id !== 'string' || typeof value.stage_name !== 'string') {
      throw new Error('Dữ liệu nghệ sĩ bình chọn không hợp lệ.')
    }
    return {
      id: value.id,
      stageName: value.stage_name,
      avatarPath: typeof value.avatar_path === 'string' ? value.avatar_path : null,
    }
  })
  const signedUrls = await resolveAvatarUrls(supabase, artists.map((artist) => artist.avatarPath))
  return artists.map((artist) => ({
    id: artist.id,
    stageName: artist.stageName,
    avatarUrl: getAvatarDisplayUrl(artist.avatarPath, signedUrls),
  }))
}

export async function submitVote(songId: string): Promise<{ voteCount: number }> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase.rpc('submit_vote', { p_song_id: songId })
  if (error) throw error
  if (!data || typeof data !== 'object') throw new Error('Máy chủ trả về dữ liệu bình chọn không hợp lệ.')
  const value = data as Record<string, unknown>
  return { voteCount: typeof value.vote_count === 'number' ? value.vote_count : 0 }
}

export async function withdrawVote(songId: string): Promise<void> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { error } = await supabase.rpc('withdraw_vote', { p_song_id: songId })
  if (error) throw error
}

export async function listMyVoteHistory(): Promise<VoteHistoryItem[]> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase.rpc('list_my_vote_history')
  if (error) throw error
  if (!Array.isArray(data)) return []
  return data.map((row) => {
    const value = row as Record<string, unknown>
    return {
      recordId: String(value.record_id),
      votedAt: String(value.voted_at),
      songId: String(value.song_id),
      songTitle: String(value.song_title),
      songStatus: value.song_status as PublicVoteSong['status'],
      monthId: String(value.month_id),
      month: Number(value.month),
      year: Number(value.year),
      monthStatus: value.month_status as PublicVoteMonth['status'],
      voteSource: value.vote_source === 'manager' ? 'manager' : 'account',
    }
  })
}

function mapMonth(row: unknown): PublicVoteMonth {
  if (!row || typeof row !== 'object') throw new Error('Dữ liệu tháng bình chọn không hợp lệ.')
  const value = row as Record<string, unknown>
  if (!Array.isArray(value.songs)) throw new Error('Dữ liệu dự án bình chọn không hợp lệ.')
  return {
    id: String(value.id),
    month: Number(value.month),
    year: Number(value.year),
    monthKey: String(value.month_key),
    description: typeof value.description === 'string' ? value.description : null,
    status: value.status as PublicVoteMonth['status'],
    startAt: typeof value.start_at === 'string' ? value.start_at : null,
    endAt: typeof value.end_at === 'string' ? value.end_at : null,
    showPublicResults: value.show_public_results !== false,
    songs: value.songs.map((songRow) => {
      const song = songRow as Record<string, unknown>
      return {
        id: String(song.id),
        title: String(song.title),
        originalTitle: typeof song.original_title === 'string' ? song.original_title : null,
        coverUrl: typeof song.cover_url === 'string' ? song.cover_url : null,
        songUrl: typeof song.song_url === 'string' ? song.song_url : null,
        originalArtist: typeof song.original_artist === 'string' ? song.original_artist : null,
        status: song.status as PublicVoteSong['status'],
        notes: typeof song.notes === 'string' ? song.notes : null,
        voteCount: typeof song.vote_count === 'number' ? song.vote_count : 0,
        currentUserVoted: song.current_user_voted === true,
        currentUserVoteSource: song.current_user_vote_source === 'manager'
          ? 'manager'
          : song.current_user_vote_source === 'account' ? 'account' : null,
        participatingArtists: Array.isArray(song.participating_artists)
          ? song.participating_artists.map((artistRow) => {
              const artist = artistRow as Record<string, unknown>
              return {
                id: String(artist.id),
                stageName: String(artist.stage_name),
              }
            })
          : [],
      }
    }),
  }
}
