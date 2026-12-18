import { beforeEach, describe, expect, it, vi } from 'vitest'

const { rpcMock } = vi.hoisted(() => ({ rpcMock: vi.fn() }))

vi.mock('../../../services/auth.service', () => ({
  getAuthenticatedSupabaseClient: vi.fn(async () => ({ rpc: rpcMock })),
}))

import { listPublicVotes } from './voting.service'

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
})
