import { describe, expect, it } from 'vitest'
import { hasPermission, isRemovedVotePermission, isRolePermission } from './permissions'

describe('role permissions', () => {
  it('requires the exact page action for custom roles', () => {
    const user = {
      isAdmin: false,
      role: 'member' as const,
      permissions: [{ page: 'projects' as const, action: 'view' as const }],
    }

    expect(hasPermission(user, 'projects', 'view')).toBe(true)
    expect(hasPermission(user, 'projects', 'delete')).toBe(false)
    expect(hasPermission(user, 'members', 'view')).toBe(false)
  })

  it('keeps QTV from editing members or changing roles and statuses', () => {
    const user = {
      isAdmin: false,
      role: 'qtv' as const,
      permissions: [
        { page: 'members' as const, action: 'view' as const },
        { page: 'members' as const, action: 'edit' as const },
        { page: 'members' as const, action: 'assign_role' as const },
        { page: 'members' as const, action: 'deactivate' as const },
      ],
    }

    expect(hasPermission(user, 'members', 'view')).toBe(true)
    expect(hasPermission(user, 'members', 'edit')).toBe(false)
    expect(hasPermission(user, 'members', 'assign_role')).toBe(false)
    expect(hasPermission(user, 'members', 'deactivate')).toBe(false)
  })

  it('allows QTV project creation and editing without granting deletion', () => {
    const user = {
      isAdmin: false,
      role: 'qtv' as const,
      permissions: [
        { page: 'projects' as const, action: 'view' as const },
        { page: 'projects' as const, action: 'create' as const },
        { page: 'projects' as const, action: 'edit' as const },
      ],
    }

    expect(hasPermission(user, 'projects', 'create')).toBe(true)
    expect(hasPermission(user, 'projects', 'edit')).toBe(true)
    expect(hasPermission(user, 'projects', 'delete')).toBe(false)
  })

  it('rejects permission pairs that do not belong to a page', () => {
    expect(isRolePermission({ page: 'dashboard', action: 'delete' })).toBe(false)
    expect(isRolePermission({ page: 'members', action: 'edit' })).toBe(true)
  })

  it('recognizes retired vote permissions so old sessions can ignore them', () => {
    const retiredPermission = { page: 'votes', action: 'view' }

    expect(isRemovedVotePermission(retiredPermission)).toBe(true)
    expect(isRolePermission(retiredPermission)).toBe(false)
  })
})
