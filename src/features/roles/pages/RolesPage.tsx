import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Shield } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { toast } from 'sonner'
import Modal from '../../../components/shared/Modal'
import PageHeader from '../../../components/shared/PageHeader'
import { permissionCatalog } from '../../../dashboard/permissions'
import type { HouseRole, PermissionAction, PermissionPage, RolePermission } from '../../../dashboard/types'
import { useAuth } from '../../../dashboard/useAuth'
import { listHouseRoles, saveHouseRole } from '../services/role.service'

function RolesPage() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<HouseRole | null>(null)
  const rolesQuery = useQuery({
    queryKey: ['roles'],
    queryFn: listHouseRoles,
    enabled: user?.isAdmin === true,
  })
  const saveMutation = useMutation({
    mutationFn: ({ id, name, permissions }: { id: string; name: string; permissions: RolePermission[] }) =>
      saveHouseRole(id, name, permissions),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['roles'] }),
        queryClient.invalidateQueries({ queryKey: ['members'] }),
        queryClient.invalidateQueries({ queryKey: ['assignable-roles'] }),
      ])
    },
  })
  if (!user?.isAdmin) {
    return <div className="dashboard-page"><div className="table-state is-error">Only an administrator can manage roles.</div></div>
  }

  const save = async (role: HouseRole, permissions: RolePermission[]) => {
    try {
      await saveMutation.mutateAsync({ id: role.id, name: role.name, permissions })
      toast.success('Member permissions updated.')
      setFormOpen(false)
      setEditing(null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save this role.')
    }
  }

  return (
    <div className="dashboard-page">
      <PageHeader
        title="Roles & Permissions"
        subtitle="Manage Member access while keeping Admin and QTV roles fixed."
      />
      <section className="data-card">
        {rolesQuery.isLoading ? (
          <div className="table-state">Loading roles…</div>
        ) : rolesQuery.isError ? (
          <div className="table-state is-error">{rolesQuery.error instanceof Error ? rolesQuery.error.message : 'Could not load roles.'}</div>
        ) : (
          <div className="table-scroll">
            <table className="data-table roles-table">
              <thead><tr><th>Role</th><th>Permissions</th><th>Type</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {(rolesQuery.data ?? []).map((role) => (
                  <tr key={role.id}>
                    <td><strong>{role.name}</strong></td>
                    <td>
                      {role.isSystemAdmin
                        ? 'All pages and actions'
                        : role.id === 'qtv'
                          ? 'Member access plus account approval'
                          : describePermissions(role.permissions)}
                    </td>
                    <td>
                      {role.isSystemAdmin
                        ? <span className="role-badge role-admin"><Shield size={12} /> System</span>
                        : <span className="role-badge role-member">{role.id === 'qtv' ? 'Fixed' : 'Standard'}</span>}
                    </td>
                    <td>
                      {role.id === 'member' && (
                        <div className="row-actions">
                          <button className="icon-button" aria-label={`Edit ${role.name} permissions`} onClick={() => { setEditing(role); setFormOpen(true) }}><Pencil size={15} /></button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rolesQuery.data?.length && <div className="table-state">No roles are available.</div>}
          </div>
        )}
      </section>
      <p className="role-permission-note">Role and permission changes are enforced by Supabase immediately. Members may need to sign in again to refresh their navigation and action buttons.</p>
      {formOpen && editing && (
        <RoleFormModal
          role={editing}
          busy={saveMutation.isPending}
          onClose={() => { setFormOpen(false); setEditing(null) }}
          onSave={save}
        />
      )}
    </div>
  )
}

function RoleFormModal({
  role,
  busy,
  onClose,
  onSave,
}: {
  role: HouseRole
  busy: boolean
  onClose: () => void
  onSave: (role: HouseRole, permissions: RolePermission[]) => Promise<void>
}) {
  const [permissions, setPermissions] = useState<RolePermission[]>(role.permissions)

  const togglePermission = (page: PermissionPage, action: PermissionAction, checked: boolean) => {
    setPermissions((current) => {
      const exists = current.some((permission) => permission.page === page && permission.action === action)
      if (checked && !exists) return [...current, { page, action }]
      if (!checked && exists) return current.filter((permission) => permission.page !== page || permission.action !== action)
      return current
    })
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void onSave(role, permissions)
  }

  return (
    <Modal title="Edit Member permissions" description="Admin and QTV permissions are fixed and cannot be changed here." onClose={onClose}>
      <form className="modal-form" onSubmit={submit}>
        <div className="role-permission-grid">
          {permissionCatalog.map(({ page, label, actions }) => (
            <fieldset className="role-permission-group" key={page}>
              <legend>{label}</legend>
              <div className="role-permission-actions">
                {actions.map(({ action, label: actionLabel }) => (
                  <label key={action} className="role-permission-option">
                    <input
                      type="checkbox"
                      checked={permissions.some((permission) => permission.page === page && permission.action === action)}
                      disabled={page === 'members' && ['deactivate', 'assign_role'].includes(action)}
                      onChange={(event) => togglePermission(page, action, event.target.checked)}
                    />
                    <span>{actionLabel}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
        <p className="role-permission-note">Only Admin can assign roles or change account status.</p>
        <div className="modal-actions">
          <button type="button" className="button button-outline" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Saving…' : 'Save permissions'}</button>
        </div>
      </form>
    </Modal>
  )
}

function describePermissions(permissions: RolePermission[]): string {
  const allowedPages = new Set(permissions.map((permission) => permission.page))
  const actionCount = permissions.length
  if (actionCount === 0) return 'No permissions'
  return `${allowedPages.size} page${allowedPages.size === 1 ? '' : 's'} · ${actionCount} action${actionCount === 1 ? '' : 's'}`
}

export default RolesPage
