import { beforeEach, describe, expect, it, vi } from 'vitest'

const { rpcMock } = vi.hoisted(() => ({ rpcMock: vi.fn() }))

vi.mock('../../../services/auth.service', () => ({
  getAuthenticatedSupabaseClient: vi.fn(async () => ({ rpc: rpcMock })),
}))

vi.mock('../../../services/avatar-storage.service', () => ({
  getAvatarDisplayUrl: vi.fn(() => null),
  resolveAvatarUrls: vi.fn(async () => new Map()),
}))

import { createVoteSong, createVoteSongsBatch, listVoteStatistics } from './vote-statistics.service'

describe('vote statistics service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('uses the submitted vote-record count as the vote count', async () => {
    rpcMock.mockImplementation((functionName: string) => Promise.resolve(functionName === 'list_vote_statistics'
      ? {
          data: [{
            month: 12,
            year: 2026,
            month_id: 'month-1',
            status: 'open',
            songs: [{
              id: 'song-1',
              month_id: 'month-1',
              title: 'Song',
              status: 'voting',
              vote_count: 7,
              artists: [
                { id: 'artist-1', stage_name: 'Artist One' },
                { id: 'artist-2', stage_name: 'Artist Two' },
              ],
            }],
          }],
          error: null,
        }
      : {
          data: [{
            song_id: 'song-1',
            voters: [{
              id: 'vote-record-1',
              artist_id: 'artist-1',
              stage_name: 'Account Name',
              username: 'account',
              artist_stage_name: 'Artist Name',
              avatar_url: null,
              vote_source: 'account',
              voted_at: '2026-12-19T00:00:00Z',
            }, {
              id: 'vote-record-2',
              artist_id: 'artist-2',
              stage_name: '',
              username: null,
              artist_stage_name: 'Artist Two',
              avatar_url: null,
              vote_source: 'manager',
              voted_at: '2026-12-19T00:00:00Z',
            }],
          }],
          error: null,
        }))

    await expect(listVoteStatistics()).resolves.toMatchObject([
      {
        songs: [{
          voteCount: 7,
          artists: [{ id: 'artist-1' }, { id: 'artist-2' }],
          voters: [{
            id: 'vote-record-1',
            artistId: 'artist-1',
            voteSource: 'account',
            stageName: 'Account Name',
            artistStageName: 'Artist Name',
            votedAt: '2026-12-19T00:00:00Z',
          }, {
            id: 'vote-record-2',
            artistId: 'artist-2',
            voteSource: 'manager',
            stageName: '',
            artistStageName: 'Artist Two',
            votedAt: '2026-12-19T00:00:00Z',
          }],
        }],
      },
    ])
  })

  it('returns the created vote song id for notification dispatch', async () => {
    rpcMock.mockResolvedValue({ data: { id: 'song-1' }, error: null })

    await expect(createVoteSong({
      monthId: 'month-1',
      title: 'New song',
      originalTitle: '',
      coverUrl: '',
      songUrl: '',
      originalArtist: '',
      voteDate: '',
      status: 'voting',
      notes: '',
      artistIds: [],
    })).resolves.toBe('song-1')

    expect(rpcMock).toHaveBeenCalledWith('create_vote_song_with_artists', expect.objectContaining({
      p_month_id: 'month-1',
      p_title: 'New song',
      p_status: 'voting',
    }))
  })

  it('creates multiple vote songs in one atomic RPC and returns their statuses', async () => {
    rpcMock.mockResolvedValue({
      data: [
        { id: 'song-1', status: 'voting' },
        { id: 'song-2', status: 'planning' },
      ],
      error: null,
    })

    await expect(createVoteSongsBatch({
      monthId: 'month-1',
      songs: [
        {
          title: 'First song',
          originalTitle: '',
          coverUrl: '',
          songUrl: '',
          originalArtist: '',
          voteDate: '',
          status: 'voting',
          notes: '',
          artistIds: ['artist-1'],
        },
        {
          title: 'Second song',
          originalTitle: '',
          coverUrl: '',
          songUrl: '',
          originalArtist: '',
          voteDate: '',
          status: 'planning',
          notes: '',
          artistIds: [],
        },
      ],
    })).resolves.toEqual([
      { id: 'song-1', status: 'voting' },
      { id: 'song-2', status: 'planning' },
    ])

    expect(rpcMock).toHaveBeenCalledWith('create_vote_songs_batch', {
      p_month_id: 'month-1',
      p_songs: [
        {
          title: 'First song',
          original_title: '',
          cover_url: '',
          song_url: '',
          original_artist: '',
          vote_date: null,
          status: 'voting',
          notes: '',
          artist_ids: ['artist-1'],
        },
        {
          title: 'Second song',
          original_title: '',
          cover_url: '',
          song_url: '',
          original_artist: '',
          vote_date: null,
          status: 'planning',
          notes: '',
          artist_ids: [],
        },
      ],
    })
  })
})
