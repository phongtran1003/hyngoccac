import { beforeEach, describe, expect, it, vi } from 'vitest'

const { invokeMock } = vi.hoisted(() => ({
  invokeMock: vi.fn(),
}))

vi.mock('../../../services/auth.service', () => ({
  getAuthenticatedSupabaseClient: vi.fn(async () => ({
    functions: { invoke: invokeMock },
  })),
}))

import { decodeVapidPublicKey, publishVoteNotification } from './notification.service'

describe('notification service', () => {
  beforeEach(() => {
    invokeMock.mockReset()
  })

  it('decodes a base64url VAPID key for PushManager', () => {
    expect([...new Uint8Array(decodeVapidPublicKey('AQIDBA'))]).toEqual([1, 2, 3, 4])
  })

  it('requests vote notification delivery through the secured edge function', async () => {
    invokeMock.mockResolvedValue({
      data: { notificationsCreated: 12, pushSent: 4, pushFailed: 0 },
      error: null,
    })

    await expect(publishVoteNotification('song-1')).resolves.toEqual({
      notificationsCreated: 12,
      pushSent: 4,
      pushFailed: 0,
    })
    expect(invokeMock).toHaveBeenCalledWith('vote-notifications', {
      body: { action: 'publish-vote', songId: 'song-1' },
    })
  })
})
