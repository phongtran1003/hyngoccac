import { beforeEach, describe, expect, it, vi } from 'vitest'

const { rpcMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
}))

vi.mock('../../../services/auth.service', () => ({
  getAuthenticatedSupabaseClient: vi.fn(async () => ({ rpc: rpcMock })),
}))

import { cancelRecordingRequest } from './recording.service'

describe('recording request cancellation', () => {
  beforeEach(() => {
    rpcMock.mockReset()
  })

  it('cancels the current user recording assignment through the protected RPC', async () => {
    rpcMock.mockResolvedValue({ error: null })

    await expect(cancelRecordingRequest('assignment-1')).resolves.toBeUndefined()
    expect(rpcMock).toHaveBeenCalledWith('cancel_recording_request', {
      p_assignment_id: 'assignment-1',
    })
  })

  it('surfaces cancellation errors', async () => {
    rpcMock.mockResolvedValue({ error: new Error('This request is already approved.') })

    await expect(cancelRecordingRequest('assignment-1')).rejects.toThrow('already approved')
  })
})
