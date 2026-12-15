import { beforeEach, describe, expect, it, vi } from 'vitest'

const { rpcMock, storageFromMock, createSignedUrlsMock, functionsInvokeMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  storageFromMock: vi.fn(),
  createSignedUrlsMock: vi.fn(),
  functionsInvokeMock: vi.fn(),
}))

vi.mock('../../../services/auth.service', () => ({
  getAuthenticatedSupabaseClient: vi.fn(async () => ({
    rpc: rpcMock,
    storage: { from: storageFromMock },
    functions: { invoke: functionsInvokeMock },
  })),
}))

import { createMember, deactivateMember, hardDeleteMember, listMembers, updateMember } from './member.service'

const directoryRow = {
  id: 'member-1',
  username: 'shyn',
  stage_name: 'Shyn',
  email: 'shyn@example.com',
  role: 'member',
  role_name: 'Member',
  status: 'active',
  joined_at: '2026-12-01T10:00:00.000Z',
  avatar_url: null,
  artist_id: null,
}

describe('Supabase member service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    storageFromMock.mockReturnValue({ createSignedUrls: createSignedUrlsMock })
    createSignedUrlsMock.mockResolvedValue({ data: [], error: null })
    functionsInvokeMock.mockReset()
  })

  it('maps the secure directory response to the existing Member type', async () => {
    rpcMock.mockResolvedValue({ data: [directoryRow], error: null })

    await expect(listMembers()).resolves.toEqual([
      {
        id: 'member-1',
        username: 'shyn',
        stageName: 'Shyn',
        artistId: null,
        email: 'shyn@example.com',
        role: 'member',
        roleName: 'Member',
        status: 'active',
        joinedAt: '2026-12-01T10:00:00.000Z',
        avatarUrl: null,
        avatarRef: null,
      },
    ])
    expect(rpcMock).toHaveBeenCalledWith('list_member_directory')
  })

  it('updates member data through the trusted account-management RPC', async () => {
    rpcMock
      .mockResolvedValueOnce({ data: [directoryRow], error: null })
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({
        data: [{ ...directoryRow, stage_name: 'Shyn New', artist_id: 'artist-1' }],
        error: null,
      })

    await expect(
      updateMember('member-1', {
        username: 'shyn',
        stageName: 'Shyn New',
        artistId: 'artist-1',
        role: 'member',
        status: 'active',
        avatarUrl: '',
      }),
    ).resolves.toMatchObject({ stageName: 'Shyn New', email: 'shyn@example.com', artistId: 'artist-1' })

    expect(rpcMock).toHaveBeenNthCalledWith(2, 'update_member_profile', {
      p_member_id: 'member-1',
      p_username: 'shyn',
      p_stage_name: 'Shyn New',
      p_artist_id: 'artist-1',
      p_avatar_url: null,
      p_role: 'member',
      p_status: 'active',
    })
  })

  it('does not replace a stored artist avatar path with its temporary signed display URL', async () => {
    const avatarPath = 'artists/artist-1/avatar.png'
    const signedUrl = 'https://storage.example/signed-avatar'
    rpcMock
      .mockResolvedValueOnce({ data: [{ ...directoryRow, avatar_url: avatarPath }], error: null })
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: [{ ...directoryRow, avatar_url: avatarPath }], error: null })
    createSignedUrlsMock.mockResolvedValue({
      data: [{ path: avatarPath, signedUrl, error: null }],
      error: null,
    })

    await updateMember('member-1', {
      username: 'shyn',
      stageName: 'Shyn',
      artistId: '',
      role: 'member',
      status: 'active',
      avatarUrl: signedUrl,
    }, signedUrl)

    expect(rpcMock).toHaveBeenNthCalledWith(2, 'update_member_profile', expect.objectContaining({
      p_avatar_url: avatarPath,
    }))
    expect(createSignedUrlsMock).toHaveBeenCalledWith([avatarPath], expect.any(Number))
  })

  it('changes status through the Admin-only status RPC', async () => {
    rpcMock.mockResolvedValue({ data: null, error: null })

    await expect(deactivateMember('member-1')).resolves.toBeUndefined()
    expect(rpcMock).toHaveBeenCalledWith('set_member_status', {
      p_member_id: 'member-1',
      p_status: 'inactive',
    })
  })

  it('permanently deletes a member through the protected Edge Function', async () => {
    functionsInvokeMock.mockResolvedValue({
      data: { ok: true, cleanupWarnings: [] },
      error: null,
    })

    await expect(hardDeleteMember('member-1')).resolves.toEqual([])
    expect(functionsInvokeMock).toHaveBeenCalledWith('hard-delete-member', {
      body: { member_id: 'member-1' },
    })
  })

  it('does not create directory-only member records', async () => {
    await expect(createMember()).rejects.toThrow('Member accounts must be created through registration')
    expect(rpcMock).not.toHaveBeenCalled()
  })
})
