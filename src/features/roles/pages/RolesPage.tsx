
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
    return (
      <div className="dashboard-page">
        <div className="table-state is-error">
          Chỉ quản trị viên mới có quyền quản lý vai trò.
        </div>
      </div>
    )
  }

  const save = async (role: HouseRole, permissions: RolePermission[]) => {
    try {
      await saveMutation.mutateAsync({ id: role.id, name: role.name, permissions })
      toast.success(`Đã cập nhật quyền ${role.name}.`)
      setFormOpen(false)
      setEditing(null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể lưu vai trò này.')
    }
  }

  return (
    <div className="dashboard-page">
      <PageHeader
        title="Vai trò & Phân quyền"
        subtitle="Quản lý quyền truy cập của Thành viên và QTV. Vai trò Admin được cố định."
      />

      <section className="data-card">
        {rolesQuery.isLoading ? (
          <div className="table-state">Đang tải danh sách vai trò…</div>
        ) : rolesQuery.isError ? (
          <div className="table-state is-error">
            {rolesQuery.error instanceof Error
              ? rolesQuery.error.message
              : 'Không thể tải danh sách vai trò.'}
          </div>
        ) : (
          <div className="table-scroll">
            <table className="data-table roles-table">
              <thead>
                <tr>
                  <th>Vai trò</th>
                  <th>Quyền truy cập</th>
                  <th>Loại</th>
                  <th>
                    <span className="sr-only">Thao tác</span>
                  </th>
                </tr>
              </thead>

              <tbody>
                {(rolesQuery.data ?? []).map((role) => (
                  <tr key={role.id}>
                    <td>
                      <strong>{role.name}</strong>
                    </td>

                    <td>
                      {role.isSystemAdmin
                        ? 'Toàn quyền trên tất cả trang và chức năng'
                        : role.id === 'qtv'
                          ? `${describePermissions(role.permissions)} · Phê duyệt tài khoản và ghi âm`
                          : describePermissions(role.permissions)}
                    </td>

                    <td>
                      {role.isSystemAdmin ? (
                        <span className="role-badge role-admin">
                          <Shield size={12} /> Hệ thống
                        </span>
                      ) : (
                        <span className="role-badge role-member">
                          {role.id === 'qtv' ? 'Cấu hình được' : 'Tiêu chuẩn'}
                        </span>
                      )}
                    </td>

                    <td>
                      {(role.id === 'member' || role.id === 'qtv') && (
                        <div className="row-actions">
                          <button
                            className="icon-button"
                            aria-label={`Chỉnh sửa quyền của ${role.name}`}
                            title="Chỉnh sửa quyền"
                            onClick={() => {
                              setEditing(role)
                              setFormOpen(true)
                            }}
                          >
                            <Pencil size={15} />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {!rolesQuery.data?.length && (
              <div className="table-state">Chưa có vai trò nào.</div>
            )}
          </div>
        )}
      </section>

      <p className="role-permission-note">
        Các thay đổi về vai trò và quyền truy cập được áp dụng ngay trên Supabase.
        Thành viên có thể cần đăng nhập lại để cập nhật menu và các nút chức năng theo quyền mới.
      </p>

      {formOpen && editing && (
        <RoleFormModal
          role={editing}
          busy={saveMutation.isPending}
          onClose={() => {
            setFormOpen(false)
            setEditing(null)
          }}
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
  const [permissions, setPermissions] = useState<RolePermission[]>(() =>
    role.id === 'qtv'
      ? role.permissions.filter(
          (permission) => permission.page !== 'members' || permission.action === 'view',
        )
      : role.permissions,
  )

  const togglePermission = (page: PermissionPage, action: PermissionAction, checked: boolean) => {
    setPermissions((current) => {
      const exists = current.some((permission) => permission.page === page && permission.action === action)

      if (checked && !exists) return [...current, { page, action }]

      if (!checked && exists) {
        return current.filter((permission) => permission.page !== page || permission.action !== action)
      }

      return current
    })
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void onSave(role, permissions)
  }

  return (
    <Modal
      title={`Chỉnh sửa quyền ${role.name}`}
      description="Vai trò Admin cố định. QTV không thể chỉnh sửa thành viên, đổi trạng thái tài khoản hoặc gán vai trò."
      onClose={onClose}
    >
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
                      checked={permissions.some(
                        (permission) => permission.page === page && permission.action === action
                      )}
                      disabled={
                        page === 'members' &&
                        (
                          ['deactivate', 'assign_role'].includes(action) ||
                          (role.id === 'qtv' && action === 'edit')
                        )
                      }
                      onChange={(event) =>
                        togglePermission(page, action, event.target.checked)
                      }
                    />
                    <span>{actionLabel}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>

        <p className="role-permission-note">
          Chỉ Admin mới có quyền sửa thông tin thành viên, phân vai trò hoặc thay đổi trạng thái tài khoản.
        </p>

        <div className="modal-actions">
          <button
            type="button"
            className="button button-outline"
            onClick={onClose}
            disabled={busy}
          >
            Hủy
          </button>

          <button
            type="submit"
            className="button button-primary"
            disabled={busy}
          >
            {busy ? 'Đang lưu…' : 'Lưu phân quyền'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function describePermissions(permissions: RolePermission[]): string {
  const allowedPages = new Set(permissions.map((permission) => permission.page))
  const actionCount = permissions.length

  if (actionCount === 0) return 'Chưa có quyền truy cập'

  return `${allowedPages.size} trang · ${actionCount} quyền thao tác`
}

export default RolesPage
