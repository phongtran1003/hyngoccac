import { beforeEach, describe, expect, it, vi } from 'vitest'

const { rpcMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
}))

vi.mock('../../../services/auth.service', () => ({
  getAuthenticatedSupabaseClient: vi.fn(async () => ({ rpc: rpcMock })),
}))

import { cancelRecordingRequest, listVoiceSubmissions } from './recording.service'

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

  it('maps manual project approvals without requiring an audio submission', async () => {
    rpcMock.mockResolvedValue({
      data: [{
        id: 'project-approval:assignment-1',
        assignment_id: 'assignment-1',
        approval_source: 'project',
        version: 0,
        audio_url: null,
        note: null,
        status: 'approved',
        submitted_at: '2026-12-19T10:00:00.000Z',
        reviewed_by: 'admin-1',
        reviewed_at: '2026-12-19T10:00:00.000Z',
        artist_id: 'profile-1',
        artist_name: 'Artist One',
        song_name: 'Moonlit Avenue',
        cover_url: null,
        role_in_song: 'Thành viên tham gia PJ',
        recording_section: null,
        deadline: null,
        rejection_reason: null,
      }],
      error: null,
    })

    await expect(listVoiceSubmissions()).resolves.toMatchObject([{
      id: 'project-approval:assignment-1',
      assignmentId: 'assignment-1',
      approvalSource: 'project',
      audioUrl: null,
      status: 'approved',
      artistName: 'Artist One',
    }])
    expect(rpcMock).toHaveBeenCalledWith('list_voice_submissions')
  })
})
