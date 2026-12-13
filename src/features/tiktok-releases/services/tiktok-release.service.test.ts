import { beforeEach, describe, expect, it, vi } from 'vitest'

const { rpcMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
}))

vi.mock('../../../services/auth.service', () => ({
  getAuthenticatedSupabaseClient: vi.fn(async () => ({ rpc: rpcMock })),
}))

import { deleteTikTokRelease, listTikTokReleases, upsertTikTokRelease } from './tiktok-release.service'

const releaseRow = {
  id: 'release-1',
  project_id: 'project-1',
  status: 'pending',
  assigned_to: null,
  notes: null,
  tiktok_url: null,
  published_at: null,
  completed_at: '2026-12-10T10:00:00.000Z',
  created_at: '2026-12-10T10:00:00.000Z',
  updated_at: '2026-12-10T10:00:00.000Z',
  song_name: 'Moonlit Avenue',
  start_date: '2026-12-01',
  deadline: '2026-12-20',
  project_completed: true,
  project_updated_at: '2026-12-10T10:00:00.000Z',
  member_ids: ['artist-1', 'artist-2'],
  assigned_to_name: null,
}

describe('Supabase TikTok release service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('lists and maps release rows', async () => {
    rpcMock.mockResolvedValue({ data: [releaseRow], error: null })

    await expect(listTikTokReleases()).resolves.toEqual([
      {
        id: 'release-1',
        projectId: 'project-1',
        status: 'pending',
        assignedTo: null,
        notes: null,
        tiktokUrl: null,
        publishedAt: null,
        completedAt: '2026-12-10T10:00:00.000Z',
        createdAt: '2026-12-10T10:00:00.000Z',
        updatedAt: '2026-12-10T10:00:00.000Z',
        songName: 'Moonlit Avenue',
        startDate: '2026-12-01',
        deadline: '2026-12-20',
        projectCompleted: true,
        projectUpdatedAt: '2026-12-10T10:00:00.000Z',
        memberIds: ['artist-1', 'artist-2'],
        assignedToName: null,
      },
    ])
    expect(rpcMock).toHaveBeenCalledWith('list_tiktok_releases')
  })

  it('tolerates get_tiktok_release rows without project_updated_at (old RPC)', async () => {
    const { project_updated_at: _omitted, ...legacyRow } = releaseRow
    rpcMock.mockResolvedValue({ data: legacyRow, error: null })

    const release = await upsertTikTokRelease({
      releaseId: null,
      projectId: 'project-1',
      status: 'pending',
      assignedTo: null,
      notes: null,
      tiktokUrl: null,
      publishedAt: null,
    })
    expect(release.projectUpdatedAt).toBe(releaseRow.updated_at)
  })

  it('upserts with project id and normalizes empty strings / local datetime', async () => {
    rpcMock.mockResolvedValue({ data: releaseRow, error: null })

    await upsertTikTokRelease({
      releaseId: null,
      projectId: 'project-1',
      status: 'preparing',
      assignedTo: null,
      notes: '  ',
      tiktokUrl: '',
      publishedAt: '2026-12-12T21:30',
    })

    expect(rpcMock).toHaveBeenCalledWith('upsert_tiktok_release', {
      p_release_id: null,
      p_project_id: 'project-1',
      p_status: 'preparing',
      p_assigned_to: null,
      p_notes: null,
      p_tiktok_url: null,
      p_published_at: expect.any(String),
    })
    const call = rpcMock.mock.calls[0][1] as { p_published_at: string }
    expect(new Date(call.p_published_at).toISOString()).toBe(call.p_published_at)
  })

  it('rejects upsert without a project', async () => {
    await expect(upsertTikTokRelease({
      releaseId: null,
      projectId: '',
      status: 'pending',
      assignedTo: null,
      notes: null,
      tiktokUrl: null,
      publishedAt: null,
    })).rejects.toThrow('chọn PJ')
    expect(rpcMock).not.toHaveBeenCalled()
  })

  it('deletes only the selected release through the RPC', async () => {
    rpcMock.mockResolvedValue({ data: null, error: null })

    await expect(deleteTikTokRelease('release-1')).resolves.toBeUndefined()
    expect(rpcMock).toHaveBeenCalledWith('delete_tiktok_release', { p_release_id: 'release-1' })
  })
})
