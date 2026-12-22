import { beforeEach, describe, expect, it, vi } from 'vitest'

const { rpcMock } = vi.hoisted(() => ({ rpcMock: vi.fn() }))

vi.mock('../../../services/auth.service', () => ({
  getAuthenticatedSupabaseClient: vi.fn(async () => ({ rpc: rpcMock })),
}))

vi.mock('../../../services/avatar-storage.service', () => ({
  getAvatarDisplayUrl: vi.fn((reference: string | null, signedUrls: Map<string, string>) =>
    reference ? signedUrls.get(reference) ?? reference : null),
  resolveAvatarUrls: vi.fn(async (_supabase: unknown, references: (string | null)[]) =>
    new Map(references.flatMap((reference) => reference ? [[reference, `signed:${reference}`] as const] : []))),
}))

import { listPublicVoteArtists, listPublicVotes } from './voting.service'

describe('voting service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('maps participating artists and manager-recorded votes for the public poll', async () => {
    rpcMock.mockResolvedValue({
      data: [{
        id: 'month-1',
        month: 12,
        year: 2026,
        month_key: '2026-12',
        status: 'open',
        songs: [{
          id: 'song-1',
          title: 'Song',
          status: 'voting',
          vote_count: 2,
          current_user_voted: true,
          current_user_vote_source: 'manager',
          participating_artists: [
            { id: 'artist-1', stage_name: 'Artist One' },
            { id: 'artist-2', stage_name: 'Artist Two' },
          ],
        }],
      }],
      error: null,
    })

    await expect(listPublicVotes()).resolves.toMatchObject([
      {
        songs: [{
          currentUserVoted: true,
          currentUserVoteSource: 'manager',
          participatingArtists: [
            { id: 'artist-1', stageName: 'Artist One' },
            { id: 'artist-2', stageName: 'Artist Two' },
          ],
        }],
      },
    ])
  })

  it('returns artist stage names for a song without exposing account names', async () => {
    rpcMock.mockResolvedValue({
      data: [{ id: 'artist-1', stage_name: 'Artist One', avatar_path: 'artists/artist-1/avatar.png' }],
      error: null,
    })

    await expect(listPublicVoteArtists('song-1')).resolves.toEqual([
      {
        id: 'artist-1',
        stageName: 'Artist One',
        avatarUrl: 'signed:artists/artist-1/avatar.png',
      },
    ])
    expect(rpcMock).toHaveBeenCalledWith('list_public_vote_artists', { p_song_id: 'song-1' })
  })
})
