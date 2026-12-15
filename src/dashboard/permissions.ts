import type { AppUser, PermissionAction, PermissionPage, RolePermission } from './types'

export const permissionCatalog: {
  page: PermissionPage
  label: string
  actions: { action: PermissionAction; label: string }[]
}[] = [
  { page: 'dashboard', label: 'Tổng quan', actions: [{ action: 'view', label: 'Xem' }] },
  {
    page: 'projects',
    label: 'Dự án',
    actions: [
      { action: 'view', label: 'Xem' },
      { action: 'create', label: 'Tạo' },
      { action: 'edit', label: 'Sửa' },
      { action: 'delete', label: 'Xóa' },
    ],
  },
  {
    page: 'members',
    label: 'Thành viên',
    actions: [
      { action: 'view', label: 'Xem' },
      { action: 'edit', label: 'Sửa' },
      { action: 'deactivate', label: 'Đổi trạng thái' },
      { action: 'assign_role', label: 'Gán vai trò' },
    ],
  },
  {
    page: 'vote_statistics',
    label: 'Thống kê Vote',
    actions: [
      { action: 'view', label: 'Xem' },
      { action: 'create', label: 'Tạo' },
      { action: 'edit', label: 'Sửa' },
      { action: 'delete', label: 'Xóa' },
    ],
  },
  {
    page: 'settings',
    label: 'Cài đặt',
    actions: [
      { action: 'view', label: 'Xem' },
      { action: 'edit', label: 'Sửa' },
    ],
  },
  {
    page: 'tiktok_releases',
    label: 'Phát hành TikTok',
    actions: [
      { action: 'view', label: 'Xem' },
      { action: 'create', label: 'Tạo' },
      { action: 'edit', label: 'Sửa' },
      { action: 'delete', label: 'Xóa' },
    ],
  },
  {
    page: 'recordings',
    label: 'Ghi âm của tôi',
    actions: [
      { action: 'view', label: 'Xem' },
      { action: 'create', label: 'Tạo' },
      { action: 'edit', label: 'Sửa' },
      { action: 'delete', label: 'Xóa' },
    ],
  },
  {
    page: 'voice_review',
    label: 'Duyệt giọng',
    actions: [{ action: 'view', label: 'Xem' }],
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
