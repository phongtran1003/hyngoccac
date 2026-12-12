import { beforeEach, describe, expect, it, vi } from 'vitest'

const { rpcMock } = vi.hoisted(() => ({ rpcMock: vi.fn() }))

vi.mock('../../../services/auth.service', () => ({
  getAuthenticatedSupabaseClient: vi.fn(async () => ({ rpc: rpcMock })),
}))

vi.mock('../../../services/avatar-storage.service', () => ({
  getAvatarDisplayUrl: vi.fn(() => null),
  resolveAvatarUrls: vi.fn(async () => new Map()),
}))

import { listVoteStatistics } from './vote-statistics.service'

describe('vote statistics service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('uses the participating artist count as the vote count', async () => {
    rpcMock.mockResolvedValue({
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
    })

    await expect(listVoteStatistics()).resolves.toMatchObject([
      { songs: [{ voteCount: 2, artists: [{ id: 'artist-1' }, { id: 'artist-2' }] }] },
    ])
  })
})
