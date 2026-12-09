import type { HouseRole, RolePermission } from '../../../dashboard/types'
import { isRemovedVotePermission, isRolePermission } from '../../../dashboard/permissions'
import { getAuthenticatedSupabaseClient } from '../../../services/auth.service'

export async function listHouseRoles(): Promise<HouseRole[]> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase.rpc('list_roles_with_permissions')
  if (error) throw error
  return (data ?? []).map(mapHouseRole)
}

export async function listAssignableRoles(): Promise<{ id: string; name: string; isSystemAdmin: boolean }[]> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase.rpc('list_assignable_roles')
  if (error) throw error
  return (data ?? []).map((row: unknown) => {
    if (!row || typeof row !== 'object') throw new Error('The role list returned an invalid record.')
    const value = row as Record<string, unknown>
    if (typeof value.id !== 'string' || typeof value.name !== 'string' || typeof value.is_system_admin !== 'boolean') {
      throw new Error('The role list returned a record with an unsupported shape.')
    }
    return { id: value.id, name: value.name, isSystemAdmin: value.is_system_admin }
  })
}

export async function saveHouseRole(
  roleId: string,
  name: string,
  permissions: RolePermission[],
): Promise<string> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase.rpc('save_house_role', {
    p_role_id: roleId,
    p_name: name.trim(),
    p_permissions: permissions.map(({ page, action }) => ({ page, action })),
  })
  if (error) throw error
  if (typeof data !== 'string') throw new Error('The database did not return the saved role ID.')
  return data
}

function mapHouseRole(row: unknown): HouseRole {
  if (!row || typeof row !== 'object') throw new Error('The role list returned an invalid record.')
  const value = row as Record<string, unknown>
  const rawPermissions = value.permissions
  if (
    typeof value.id !== 'string' ||
    typeof value.name !== 'string' ||
    typeof value.is_system_admin !== 'boolean' ||
    !Array.isArray(rawPermissions)
  ) {
    throw new Error('The role list returned a record with an unsupported shape.')
  }
  const permissions: RolePermission[] = []
  for (const permission of rawPermissions) {
    if (isRemovedVotePermission(permission)) continue
    if (!isRolePermission(permission)) {
      throw new Error('The role list returned invalid permissions.')
    }
    permissions.push(permission)
  }
  return {
    id: value.id,
    name: value.name,
    isSystemAdmin: value.is_system_admin,
    permissions,
  }
}
