import { beforeEach, describe, expect, it, vi } from 'vitest'

const { rpcMock } = vi.hoisted(() => ({ rpcMock: vi.fn() }))

vi.mock('../../../services/auth.service', () => ({
  getAuthenticatedSupabaseClient: vi.fn(async () => ({ rpc: rpcMock })),
}))

import { listHouseRoles, saveHouseRole } from './role.service'

describe('role service', () => {
  beforeEach(() => rpcMock.mockReset())

  it('maps database role permissions into the application shape', async () => {
    rpcMock.mockResolvedValue({
      data: [{
        id: 'producer-role',
        name: 'Producer',
        is_system_admin: false,
        permissions: [
          { page: 'projects', action: 'view' },
          { page: 'projects', action: 'edit' },
        ],
      }],
      error: null,
    })

    await expect(listHouseRoles()).resolves.toEqual([{
      id: 'producer-role',
      name: 'Producer',
      isSystemAdmin: false,
      permissions: [
        { page: 'projects', action: 'view' },
        { page: 'projects', action: 'edit' },
      ],
    }])
    expect(rpcMock).toHaveBeenCalledWith('list_roles_with_permissions')
  })

  it('saves permission pairs through the guarded database function', async () => {
    rpcMock.mockResolvedValue({ data: 'producer-role', error: null })

    await expect(saveHouseRole('producer-role', ' Producer ', [
      { page: 'projects', action: 'edit' },
      { page: 'members', action: 'view' },
    ])).resolves.toBe('producer-role')

    expect(rpcMock).toHaveBeenCalledWith('save_house_role', {
      p_role_id: 'producer-role',
      p_name: 'Producer',
      p_permissions: [
        { page: 'projects', action: 'edit' },
        { page: 'members', action: 'view' },
      ],
    })
  })
})
