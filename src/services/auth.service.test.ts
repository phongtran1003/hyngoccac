// Runtime validation coverage for Supabase session restoration.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  getSessionMock,
  appProfileMock,
  storageFromMock,
  createSignedUrlsMock,
  functionsInvokeMock,
  setSessionMock,
} = vi.hoisted(() => ({
  getSessionMock: vi.fn(),
  appProfileMock: vi.fn(),
  storageFromMock: vi.fn(),
  createSignedUrlsMock: vi.fn(),
  functionsInvokeMock: vi.fn(),
  setSessionMock: vi.fn(),
}))

vi.mock('../lib/supabase/client', () => ({
  getSupabaseClient: vi.fn(() => Promise.resolve({
    auth: { getSession: getSessionMock, setSession: setSessionMock },
    rpc: appProfileMock,
    storage: { from: storageFromMock },
    functions: { invoke: functionsInvokeMock },
  })),
  isSupabaseConfigured: () => true,
}))

import { getCurrentUser, signIn } from './auth.service'

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>()

  get length(): number {
    return this.values.size
  }

  clear(): void {
    this.values.clear()
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null
  }

  key(index: number): string | null {
    return [...this.values.keys()][index] ?? null
  }

  removeItem(key: string): void {
    this.values.delete(key)
  }

  setItem(key: string, value: string): void {
    this.values.set(key, String(value))
  }
}

describe('Supabase session restoration', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: new MemoryStorage(),
    })
    Object.defineProperty(globalThis, 'sessionStorage', {
      configurable: true,
      value: new MemoryStorage(),
    })
    getSessionMock.mockReset()
    getSessionMock.mockResolvedValue({ data: { session: null }, error: null })
    appProfileMock.mockReset()
    storageFromMock.mockReturnValue({ createSignedUrls: createSignedUrlsMock })
    createSignedUrlsMock.mockReset()
    functionsInvokeMock.mockReset()
    setSessionMock.mockReset()
  })

  it('does not restore a local demo account when Supabase is configured', async () => {
    localStorage.setItem(
      'music-house-demo-session',
      JSON.stringify({
        id: 'm-shyn',
        username: 'shyn',
        email: 'shyn@musichouse.local',
        stageName: 'Shyn',
        role: 'admin',
      }),
    )

    await expect(getCurrentUser()).resolves.toBeNull()
    expect(localStorage.getItem('music-house-demo-session')).toBeNull()
    expect(getSessionMock).toHaveBeenCalledTimes(2)
  })

  it('loads admin permissions and profile details from the authenticated profile row', async () => {
    getSessionMock.mockResolvedValueOnce({
      data: {
        session: {
          user: {
            id: 'auth-user-1',
            email: 'admin@example.com',
            user_metadata: { username: 'metadata-name', stage_name: 'Metadata name' },
          },
        },
      },
      error: null,
    })
    appProfileMock.mockResolvedValue({
      data: {
        id: 'auth-user-1',
        username: 'database-name',
        stage_name: 'Database name',
        role: 'admin',
        role_name: 'Admin',
        is_admin: true,
        avatar_url: 'https://example.com/avatar.png',
        status: 'active',
        approval_status: 'approved',
        rejection_reason: null,
        email_verified: true,
        permissions: [{ page: 'members', action: 'edit' }],
      },
      error: null,
    })

    await expect(getCurrentUser()).resolves.toMatchObject({
      id: 'auth-user-1',
      username: 'database-name',
      stageName: 'Database name',
      role: 'admin',
      roleName: 'Admin',
      isAdmin: true,
      permissions: [{ page: 'members', action: 'edit' }],
      accountStatus: 'active',
      approvalStatus: 'approved',
      emailVerified: true,
      rejectionReason: null,
      avatarUrl: 'https://example.com/avatar.png',
    })
    expect(appProfileMock).toHaveBeenCalledWith('get_current_app_profile')
  })

  it('resolves private artist avatar paths for the authenticated account', async () => {
    getSessionMock.mockResolvedValueOnce({
      data: { session: { user: { id: 'auth-user-1', email: 'member@example.com' } } },
      error: null,
    })
    appProfileMock.mockResolvedValue({
      data: {
        username: 'member',
        stage_name: 'Member',
        role: 'member',
        role_name: 'Member',
        is_admin: false,
        avatar_url: 'artists/artist-1/avatar.png',
        status: 'active',
        approval_status: 'approved',
        rejection_reason: null,
        email_verified: true,
        permissions: [],
      },
      error: null,
    })
    createSignedUrlsMock.mockResolvedValue({
      data: [{ path: 'artists/artist-1/avatar.png', signedUrl: 'https://storage.example/private-avatar', error: null }],
      error: null,
    })

    await expect(getCurrentUser()).resolves.toMatchObject({
      avatarUrl: 'https://storage.example/private-avatar',
    })
    expect(storageFromMock).toHaveBeenCalledWith('avatars')
  })

  it('restores a pending account without granting application permissions', async () => {
    getSessionMock.mockResolvedValueOnce({
      data: { session: { user: { id: 'auth-user-2', email: 'pending@example.com' } } },
      error: null,
    })
    appProfileMock.mockResolvedValue({
      data: {
        username: 'pending',
        stage_name: 'Pending',
        role: 'member',
        role_name: 'Member',
        is_admin: false,
        avatar_url: null,
        status: 'active',
        approval_status: 'pending',
        rejection_reason: null,
        email_verified: true,
        permissions: [],
      },
      error: null,
    })

    await expect(getCurrentUser()).resolves.toMatchObject({
      approvalStatus: 'pending',
      accountStatus: 'active',
      emailVerified: true,
      permissions: [],
    })
  })

  it('does not install a session when username login reports a pending approval', async () => {
    functionsInvokeMock.mockResolvedValue({
      data: {
        access_state: 'pending',
        message: 'Your account is awaiting Admin or QTV approval.',
      },
      error: null,
    })

    await expect(signIn({ identifier: 'newmember', password: 'valid-password' }, true)).resolves.toEqual({
      kind: 'access-blocked',
      accessState: 'pending',
      message: 'Your account is awaiting Admin or QTV approval.',
    })
    expect(setSessionMock).not.toHaveBeenCalled()
  })
})
