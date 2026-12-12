import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  rpcMock,
  fromMock,
  insertMock,
  updateMock,
  filterBuilder,
  selectMock,
  maybeSingleMock,
  singleMock,
  storageFromMock,
  createSignedUrlsMock,
  uploadMock,
  removeMock,
} = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  fromMock: vi.fn(),
  insertMock: vi.fn(),
  updateMock: vi.fn(),
  selectMock: vi.fn(),
  maybeSingleMock: vi.fn(),
  singleMock: vi.fn(),
  storageFromMock: vi.fn(),
  createSignedUrlsMock: vi.fn(),
  uploadMock: vi.fn(),
  removeMock: vi.fn(),
  filterBuilder: {
    eq: vi.fn(),
    is: vi.fn(),
    select: vi.fn(),
  },
}))

vi.mock('../../../services/auth.service', () => ({
  getAuthenticatedSupabaseClient: vi.fn(async () => ({
    rpc: rpcMock,
    from: fromMock,
    storage: { from: storageFromMock },
  })),
}))

import { createArtist, deleteArtist, listArtists, updateArtist, updateArtistAvatar } from './artist.service'

describe('artist service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    fromMock.mockReturnValue({ insert: insertMock, update: updateMock })
    insertMock.mockReturnValue({ select: selectMock })
    updateMock.mockReturnValue(filterBuilder)
    filterBuilder.eq.mockReturnValue(filterBuilder)
    filterBuilder.is.mockReturnValue(filterBuilder)
    filterBuilder.select.mockReturnValue({ maybeSingle: maybeSingleMock })
    selectMock.mockReturnValue({ maybeSingle: maybeSingleMock, single: singleMock })
    storageFromMock.mockReturnValue({ upload: uploadMock, remove: removeMock, createSignedUrls: createSignedUrlsMock })
  })

  it('maps unlinked stage-name profiles for project assignment', async () => {
    rpcMock.mockResolvedValue({
      data: [{
        id: 'artist-1',
        stage_name: 'Shyn',
        facebook_name: null,
        facebook_url: null,
        status: 'active',
        username: null,
        account_id: null,
        account_stage_name: null,
        account_avatar_url: null,
        avatar_path: null,
        created_at: '2026-12-10T00:00:00.000Z',
      }],
      error: null,
    })

    await expect(listArtists()).resolves.toEqual([{
      id: 'artist-1',
      stageName: 'Shyn',
      facebookName: null,
      facebookUrl: null,
      status: 'active',
      username: null,
      accountId: null,
      accountStageName: null,
      accountAvatarUrl: null,
      accountAvatarRef: null,
      avatarPath: null,
      avatarUrl: null,
      createdAt: '2026-12-10T00:00:00.000Z',
    }])
    expect(rpcMock).toHaveBeenCalledWith('list_artists')
  })

  it('resolves artist and linked account avatars from the same private storage path', async () => {
    const avatarPath = 'artists/artist-1/unique.png'
    rpcMock.mockResolvedValue({
      data: [{
        id: 'artist-1',
        stage_name: 'Shyn',
        facebook_name: 'Shyn Facebook',
        facebook_url: 'https://facebook.com/shyn',
        status: 'active',
        username: 'shyn',
        account_id: 'member-1',
        account_stage_name: 'Shyn',
        account_avatar_url: avatarPath,
        avatar_path: avatarPath,
        created_at: '2026-12-10T00:00:00.000Z',
      }],
      error: null,
    })
    createSignedUrlsMock.mockResolvedValue({
      data: [{ path: avatarPath, signedUrl: 'https://storage.example/avatar', error: null }],
      error: null,
    })

    await expect(listArtists()).resolves.toMatchObject([{
      accountId: 'member-1',
      facebookName: 'Shyn Facebook',
      facebookUrl: 'https://facebook.com/shyn',
      avatarPath,
      avatarUrl: 'https://storage.example/avatar',
      accountAvatarRef: avatarPath,
      accountAvatarUrl: 'https://storage.example/avatar',
    }])
    expect(createSignedUrlsMock).toHaveBeenCalledWith([avatarPath], expect.any(Number))
  })

  it('reports a duplicate stage name returned by the database', async () => {
    singleMock.mockResolvedValue({ data: null, error: { code: '23505', message: 'duplicate key' } })

    await expect(createArtist('  Shyn  ')).rejects.toThrow('An artist with this stage name already exists.')
    expect(insertMock).toHaveBeenCalledWith({
      stage_name: 'Shyn',
      status: 'active',
      facebook_name: null,
      facebook_url: null,
    })
  })

  it('returns the created artist ID for avatar upload after creation', async () => {
    singleMock.mockResolvedValue({ data: { id: 'artist-1' }, error: null })

    await expect(createArtist('Shyn')).resolves.toBe('artist-1')
  })

  it('saves Facebook details when creating and updating an artist', async () => {
    singleMock.mockResolvedValue({ data: { id: 'artist-1' }, error: null })
    maybeSingleMock.mockResolvedValue({ data: { id: 'artist-1' }, error: null })

    await expect(createArtist('Shyn', 'active', 'Shyn Facebook', 'https://facebook.com/shyn')).resolves.toBe('artist-1')
    expect(insertMock).toHaveBeenCalledWith({
      stage_name: 'Shyn',
      status: 'active',
      facebook_name: 'Shyn Facebook',
      facebook_url: 'https://facebook.com/shyn',
    })

    await updateArtist('artist-1', 'Shyn', 'active', 'Shyn FB', 'https://facebook.com/shyn')
    expect(updateMock).toHaveBeenCalledWith({
      stage_name: 'Shyn',
      status: 'active',
      facebook_name: 'Shyn FB',
      facebook_url: 'https://facebook.com/shyn',
    })
  })

  it('reports a duplicate stage name when an artist is edited', async () => {
    maybeSingleMock.mockResolvedValue({ data: null, error: { code: '23505', message: 'duplicate key' } })

    await expect(updateArtist('artist-1', 'Shyn', 'active')).rejects.toThrow(
      'An artist with this stage name already exists.',
    )
  })

  it('deletes artists through the guarded database function', async () => {
    rpcMock.mockResolvedValue({ error: null })

    await expect(deleteArtist('artist-1')).resolves.toBeNull()
    expect(rpcMock).toHaveBeenCalledWith('delete_artist', { p_artist_id: 'artist-1' })
  })

  it('surfaces the database reason when an artist cannot be deleted', async () => {
    rpcMock.mockResolvedValue({
      error: {
        code: 'P0001',
        message: 'This artist is linked to an account or a project. Deactivate the artist to preserve its history.',
      },
    })

    await expect(deleteArtist('artist-1')).rejects.toThrow(
      'This artist is linked to an account or a project. Deactivate the artist to preserve its history.',
    )
  })

  it('explains when the Supabase delete function migration is missing', async () => {
    rpcMock.mockResolvedValue({
      error: { code: 'PGRST202', message: 'Function not found.' },
    })

    await expect(deleteArtist('artist-1')).rejects.toThrow(
      'Artist deletion is not installed yet. Apply migration 20261210030000_artist_delete_and_unique_name.sql in Supabase, then try again.',
    )
  })

  it('removes a newly uploaded object when saving the avatar path fails', async () => {
    uploadMock.mockResolvedValue({ error: null })
    maybeSingleMock.mockResolvedValue({ data: null, error: null })
    removeMock.mockResolvedValue({ error: null })
    const file = new File(['image'], 'avatar.png', { type: 'image/png' })

    await expect(updateArtistAvatar('artist-1', file, null)).rejects.toThrow(
      'The artist avatar changed. Refresh the artist list and try again.',
    )
    expect(uploadMock).toHaveBeenCalledWith(expect.stringMatching(/^artists\/artist-1\/.+\.png$/), file, {
      contentType: 'image/png',
      upsert: false,
    })
    expect(removeMock).toHaveBeenCalledWith([expect.stringMatching(/^artists\/artist-1\/.+\.png$/)])
  })

  it('explains when Storage RLS rejects uploads because the user lacks edit permission', async () => {
    uploadMock.mockResolvedValue({ error: { message: 'new row violates row-level security policy' } })
    rpcMock.mockResolvedValue({ data: false, error: null })
    const file = new File(['image'], 'avatar.png', { type: 'image/png' })

    await expect(updateArtistAvatar('artist-1', file, null)).rejects.toThrow(
      'Your account needs the members.edit permission to upload artist avatars.',
    )
    expect(rpcMock).toHaveBeenCalledWith('has_house_permission', {
      p_page: 'members',
      p_action: 'edit',
    })
  })
})
