import { beforeEach, describe, expect, it, vi } from 'vitest'

const { fromMock, selectMock, neqMock, orderMock, rangeMock, storageFromMock, createSignedUrlsMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
  selectMock: vi.fn(),
  neqMock: vi.fn(),
  orderMock: vi.fn(),
  rangeMock: vi.fn(),
  storageFromMock: vi.fn(),
  createSignedUrlsMock: vi.fn(),
}))

vi.mock('../../../services/auth.service', () => ({
  getAuthenticatedSupabaseClient: vi.fn(async () => ({
    from: fromMock,
    storage: { from: storageFromMock },
  })),
}))

import { listRecentActivities } from './activity.service'

const activityRow = {
  id: 'activity-1',
  actor_id: 'member-1',
  actor_name_snapshot: 'Linh',
  actor_avatar_url_snapshot: null,
  action: 'project_progress_updated',
  entity_type: 'project',
  entity_id: 'project-1',
  description: null,
  metadata: { entity_name: 'Paper Sky', old_progress: 25, new_progress: 60 },
  created_at: '2026-12-10T00:00:00.000Z',
}

describe('activity service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    storageFromMock.mockReturnValue({ createSignedUrls: createSignedUrlsMock })
    fromMock.mockReturnValue({ select: selectMock })
    selectMock.mockReturnValue({ neq: neqMock })
    neqMock.mockReturnValue({ order: orderMock })
    orderMock.mockReturnValue({ order: orderMock, range: rangeMock })
  })

  it('loads a bounded, newest-first page and maps database snapshots', async () => {
    rangeMock.mockResolvedValue({ data: [activityRow], error: null })

    await expect(listRecentActivities(5, 10)).resolves.toEqual([{
      id: 'activity-1',
      actorId: 'member-1',
      actorName: 'Linh',
      actorAvatarUrl: null,
      action: 'project_progress_updated',
      entityType: 'project',
      entityId: 'project-1',
      description: null,
      metadata: { entity_name: 'Paper Sky', old_progress: 25, new_progress: 60 },
      createdAt: '2026-12-10T00:00:00.000Z',
    }])
    expect(fromMock).toHaveBeenCalledWith('activity_logs')
    expect(neqMock).toHaveBeenCalledWith('entity_type', 'vote')
    expect(rangeMock).toHaveBeenCalledWith(10, 14)
  })

  it('rejects invalid limits and unknown database event types', async () => {
    await expect(listRecentActivities(0, 0)).rejects.toThrow('positive integer')
    rangeMock.mockResolvedValue({ data: [{ ...activityRow, action: 'made_up_event' }], error: null })
    await expect(listRecentActivities(5, 0)).rejects.toThrow('unsupported shape')
  })

  it('resolves private storage paths in actor avatar snapshots', async () => {
    const avatarPath = 'artists/artist-1/avatar.png'
    rangeMock.mockResolvedValue({
      data: [{ ...activityRow, actor_avatar_url_snapshot: avatarPath }],
      error: null,
    })
    createSignedUrlsMock.mockResolvedValue({
      data: [{ path: avatarPath, signedUrl: 'https://storage.example/actor-avatar', error: null }],
      error: null,
    })

    await expect(listRecentActivities(5, 0)).resolves.toMatchObject([
      { actorAvatarUrl: 'https://storage.example/actor-avatar' },
    ])
    expect(createSignedUrlsMock).toHaveBeenCalledWith([avatarPath], expect.any(Number))
  })

  it('keeps the activity feed available when a historical avatar file no longer exists', async () => {
    const missingPath = 'artists/artist-1/removed.png'
    rangeMock.mockResolvedValue({
      data: [{ ...activityRow, actor_avatar_url_snapshot: missingPath }],
      error: null,
    })
    createSignedUrlsMock.mockResolvedValue({
      data: [{ path: missingPath, signedUrl: null, error: 'Object not found' }],
      error: null,
    })

    await expect(listRecentActivities(5, 0)).resolves.toMatchObject([
      { id: 'activity-1', actorAvatarUrl: null },
    ])
  })
})
