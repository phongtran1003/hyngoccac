import { describe, expect, it } from 'vitest'
import type { VoteMonth, VoteSong } from '../../dashboard/types'
import { buildMonthCards, formatMonth } from './pages/VoteStatisticsPage'

const song = (overrides: Partial<VoteSong>): VoteSong => ({
  id: 'song-1',
  monthId: 'month-1',
  title: 'Song',
  originalTitle: null,
  coverUrl: null,
  songUrl: null,
  originalArtist: null,
  voteDate: '2026-12-05',
  status: 'completed',
  notes: null,
  createdAt: '2026-12-05T00:00:00Z',
  updatedAt: '2026-12-05T00:00:00Z',
  voteCount: 10,
  artists: [],
  voters: [],
  ...overrides,
})

describe('vote statistics month grouping', () => {
  it('sorts months newest first and formats month labels', () => {
    const cards = buildMonthCards([
      { id: 'november', month: 11, year: 2026, description: null, status: 'planning', songs: [song({ id: 'november-song', monthId: 'november' })] },
      {
        id: 'december',
        month: 12,
        year: 2026,
        description: null,
        status: 'open',
        songs: [
          song({ id: 'december-a', monthId: 'december', voteCount: 2 }),
          song({ id: 'december-b', monthId: 'december', status: 'voting', voteCount: 1 }),
        ],
      },
    ])

    expect(cards.map((card) => card.key)).toEqual(['2026-12', '2026-11'])
    expect(formatMonth(12, 2026)).toBe('Tháng 12 năm 2026')
    expect(cards[0].totalVotes).toBe(3)
    expect(cards[0].completedSongs).toBe(1)
    expect(cards[0].ongoingSongs).toBe(1)
  })

  it('counts unique Artists across all songs in a month', () => {
    const artist = { id: 'artist-1', stageName: 'One', status: 'active' as const, username: null, accountId: null, accountStageName: null, accountAvatarUrl: null, avatarPath: null, avatarUrl: null, participationRole: null, participationStatus: null }
    const cards = buildMonthCards([
      {
        id: 'month',
        month: 12,
        year: 2026,
        description: null,
        status: 'open',
        songs: [
          song({ id: 'a', artists: [artist] }),
          song({ id: 'b', artists: [artist, { ...artist, id: 'artist-2', stageName: 'Two' }] }),
        ],
      } satisfies VoteMonth,
    ])

    expect(cards[0].participatingArtists).toBe(2)
  })
})
