import type { AppUser, PermissionAction, PermissionPage, RolePermission } from './types'

export const permissionCatalog: {
  page: PermissionPage
  label: string
  actions: { action: PermissionAction; label: string }[]
}[] = [
  { page: 'dashboard', label: 'Dashboard', actions: [{ action: 'view', label: 'View' }] },
  {
    page: 'projects',
    label: 'Projects',
    actions: [
      { action: 'view', label: 'View' },
      { action: 'create', label: 'Create' },
      { action: 'edit', label: 'Edit' },
      { action: 'delete', label: 'Delete' },
    ],
  },
  {
    page: 'members',
    label: 'Members',
    actions: [
      { action: 'view', label: 'View' },
      { action: 'edit', label: 'Edit' },
      { action: 'deactivate', label: 'Change status' },
      { action: 'assign_role', label: 'Assign role' },
    ],
  },
  {
    page: 'vote_statistics',
    label: 'Vote Statistics',
    actions: [
      { action: 'view', label: 'View' },
      { action: 'create', label: 'Create' },
      { action: 'edit', label: 'Edit' },
      { action: 'delete', label: 'Delete' },
    ],
  },
  {
    page: 'settings',
    label: 'Settings',
    actions: [
      { action: 'view', label: 'View' },
      { action: 'edit', label: 'Edit' },
    ],
  },
]

export function hasPermission(
  user: Pick<AppUser, 'isAdmin' | 'permissions' | 'role'> | null,
  page: PermissionPage,
  action: PermissionAction,
): boolean {
  if (!user) return false
  if (user.isAdmin) return true
  if (
    page === 'members' &&
    (action === 'deactivate' || action === 'assign_role' || (user.role === 'qtv' && action === 'edit'))
  ) {
    return false
  }
  return user.permissions.some((permission) => permission.page === page && permission.action === action)
}

export function isPermissionPage(value: unknown): value is PermissionPage {
  return permissionCatalog.some((entry) => entry.page === value)
}

export function isPermissionAction(value: unknown): value is PermissionAction {
  return permissionCatalog.some((entry) => entry.actions.some((action) => action.action === value))
}

export function isRolePermission(value: unknown): value is RolePermission {
  if (!value || typeof value !== 'object') return false
  const permission = value as Record<string, unknown>
  if (!isPermissionPage(permission.page) || !isPermissionAction(permission.action)) return false
  const page = permissionCatalog.find((entry) => entry.page === permission.page)
  return page?.actions.some((action) => action.action === permission.action) ?? false
}

export function isRemovedVotePermission(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false
  const permission = value as Record<string, unknown>
  return (
    permission.page === 'votes'
    && ['view', 'create', 'edit', 'delete'].includes(String(permission.action))
  )
}
