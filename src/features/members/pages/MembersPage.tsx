
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { format, parseISO } from 'date-fns'
import { Eye, Pencil, Plus, Search, Trash2, UserRoundX, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import Avatar from '../../../components/shared/Avatar'
import ConfirmDialog from '../../../components/shared/ConfirmDialog'
import PageHeader from '../../../components/shared/PageHeader'
import Modal from '../../../components/shared/Modal'
import type { Member } from '../../../dashboard/types'
import { hasPermission } from '../../../dashboard/permissions'
import { useAuth } from '../../../dashboard/useAuth'
import MemberFormModal from '../components/MemberFormModal'
import type { MemberFormValues } from '../schemas/member.schema'
import { deactivateMember, hardDeleteMember, listMembers, updateMember } from '../services/member.service'
import { listAssignableRoles } from '../../roles/services/role.service'
import { listArtists } from '../../artists/services/artist.service'

function MembersPage() {
  const queryClient = useQueryClient()
  const { user, refreshUser } = useAuth()
  const canEditMembers = hasPermission(user, 'members', 'edit')
  const canChangeStatus = hasPermission(user, 'members', 'deactivate')
  const canAssignRole = hasPermission(user, 'members', 'assign_role')
  const canHardDeleteMembers = user?.isAdmin === true
  const { data: members = [], isLoading, isError, error } = useQuery({ queryKey: ['members'], queryFn: listMembers })
  const { data: artists = [] } = useQuery({ queryKey: ['artists'], queryFn: listArtists })
  const { data: assignableRoles = [] } = useQuery({
    queryKey: ['assignable-roles'],
    queryFn: listAssignableRoles,
    enabled: canAssignRole,
  })
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Member | null>(null)
  const [viewing, setViewing] = useState<Member | null>(null)
  const [removing, setRemoving] = useState<Member | null>(null)
  const [hardRemoving, setHardRemoving] = useState<Member | null>(null)
  const [hardDeleteEmail, setHardDeleteEmail] = useState('')

  const updateMutation = useMutation({
    mutationFn: ({ id, values, originalAvatarUrl }: { id: string; values: MemberFormValues; originalAvatarUrl: string | null }) =>
      updateMember(id, values, originalAvatarUrl),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['members'] })
      await queryClient.invalidateQueries({ queryKey: ['artists'] })
      await queryClient.invalidateQueries({ queryKey: ['activities', 'recent'] })
    },
  })
  const deactivateMutation = useMutation({
    mutationFn: deactivateMember,
    onSuccess: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: ['members'] }),
      queryClient.invalidateQueries({ queryKey: ['activities', 'recent'] }),
    ]),
  })
  const hardDeleteMutation = useMutation({
    mutationFn: hardDeleteMember,
    onSuccess: () => queryClient.invalidateQueries(),
  })

  const visibleMembers = useMemo(
    () =>
      members.filter((member) => {
        const matchesText = `${member.username} ${member.stageName} ${member.email}`.toLowerCase().includes(search.toLowerCase())
        return matchesText && (roleFilter === 'all' || member.role === roleFilter) && (statusFilter === 'all' || member.status === statusFilter)
      }),
    [members, search, roleFilter, statusFilter],
  )
  const roleOptions = [...new Map(members.map((member) => [member.role, member.roleName])).entries()]

  const saveMember = async (values: MemberFormValues) => {
    try {
      if (!editing) return
      await updateMutation.mutateAsync({ id: editing.id, values, originalAvatarUrl: editing.avatarUrl ?? null })
      let profileRefreshError: unknown = null
      if (editing.id === user?.id) {
        try {
          await refreshUser()
        } catch (error) {
          profileRefreshError = error
        }
      }
      toast.success(`Thông tin của ${values.stageName} đã được cập nhật.`)
      if (profileRefreshError) {
        toast.error(`Thành viên đã được lưu, nhưng không thể làm mới hồ sơ hiện tại: ${profileRefreshError instanceof Error ? profileRefreshError.message : 'Vui lòng tải lại trang.'}`)
      }
      setFormOpen(false)
      setEditing(null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể lưu thông tin thành viên này.')
    }
  }

  const removeMember = async () => {
    if (!removing) return
    try {
      await deactivateMutation.mutateAsync(removing.id)
      if (removing.id === user?.id) await refreshUser()
      toast.success(`${removing.stageName} đã được chuyển sang trạng thái không hoạt động.`)
      setRemoving(null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể vô hiệu hóa thành viên này.')
    }
  }

  const removeMemberPermanently = async () => {
    if (!hardRemoving || hardDeleteEmail.trim().toLowerCase() !== hardRemoving.email.toLowerCase()) return
    try {
      const cleanupWarnings = await hardDeleteMutation.mutateAsync(hardRemoving.id)
      toast.success(`Đã xóa vĩnh viễn tài khoản và dữ liệu liên quan của ${hardRemoving.stageName}.`)
      for (const warning of cleanupWarnings) toast.error(warning)
      setHardRemoving(null)
      setHardDeleteEmail('')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể xóa vĩnh viễn thành viên này.')
    }
  }

  return (
    <div className="dashboard-page">
      <PageHeader
        title="Thành viên trong nhà"
        subtitle="Quản lý các tài khoản đã đăng ký và liên kết với hồ sơ nghệ sĩ."
        actions={<Link className="button button-outline" to="/dashboard/artists"><Plus size={17} /> Quản lý nghệ sĩ</Link>}
      />
      <div className="prototype-note directory-note"><Users size={15} /> Hãy thêm nghệ sĩ trước khi họ đăng ký tại trang Nghệ sĩ. Sau khi họ đăng ký, bạn có thể liên kết tài khoản tại đây.</div>
      <section className="data-card">
        <div className="table-toolbar">
          <label className="toolbar-search">
            <Search size={17} />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm theo tên đăng nhập, nghệ danh hoặc email" aria-label="Tìm kiếm thành viên" />
          </label>
          <div className="toolbar-filters">
            <label className="filter-control"><select aria-label="Lọc theo vai trò" value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)}><option value="all">Tất cả vai trò</option>{roleOptions.map(([id, name]) => <option value={id} key={id}>{name}</option>)}</select></label>
            <label className="filter-control"><select aria-label="Lọc theo trạng thái" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">Tất cả trạng thái</option><option value="active">Đang hoạt động</option><option value="inactive">Không hoạt động</option></select></label>
          </div>
        </div>
        {isLoading ? (
          <div className="table-state">Đang tải danh sách thành viên…</div>
        ) : isError ? (
          <div className="table-state is-error">{error instanceof Error ? error.message : 'Không thể tải danh sách thành viên. Vui lòng tải lại trang để thử lại.'}</div>
        ) : (
          <div className="table-scroll">
            <table className="data-table members-table">
              <thead><tr><th>Tài khoản</th><th>Tên đăng nhập</th><th>Nghệ sĩ liên kết</th><th>Email</th><th>Vai trò</th><th>Ngày tham gia</th><th>Trạng thái</th><th><span className="sr-only">Thao tác</span></th></tr></thead>
              <tbody>
                {visibleMembers.map((member) => (
                  <tr key={member.id}>
                    <td><div className="member-identity"><Avatar name={member.stageName} src={member.avatarUrl ?? undefined} /><strong>{member.stageName}</strong></div></td>
                    <td>@{member.username}</td>
                    <td>{artists.find((artist) => artist.id === member.artistId)?.stageName ?? <span className="empty-note">Chưa liên kết</span>}</td>
                    <td>{member.email}</td>
                    <td><span className={`role-badge ${member.role === 'admin' ? 'role-admin' : 'role-member'}`}>{member.roleName}</span></td>
                    <td>{format(parseISO(member.joinedAt), 'dd/MM/yyyy')}</td>
                    <td><span className={`member-status member-${member.status}`}><i />{member.status === 'active' ? 'Đang hoạt động' : 'Không hoạt động'}</span></td>
                    <td>
                      <div className="row-actions">
                        <button className="icon-button" aria-label={`Xem thông tin ${member.stageName}`} onClick={() => setViewing(member)}><Eye size={16} /></button>
                        {(canEditMembers || canAssignRole || canChangeStatus || member.id === user?.id) && <button className="icon-button" aria-label={`Chỉnh sửa ${member.stageName}`} onClick={() => { setEditing(member); setFormOpen(true) }}><Pencil size={15} /></button>}
                        {canChangeStatus && member.id !== user?.id && member.status === 'active' && <button className="icon-button action-delete" aria-label={`Vô hiệu hóa ${member.stageName}`} onClick={() => setRemoving(member)}><Trash2 size={15} /></button>}
                        {canHardDeleteMembers && member.id !== user?.id && <button className="icon-button action-delete" aria-label={`Xóa vĩnh viễn ${member.stageName}`} title="Xóa vĩnh viễn" onClick={() => { setHardRemoving(member); setHardDeleteEmail('') }}><UserRoundX size={15} /></button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!visibleMembers.length && <div className="table-state">{members.length ? 'Không tìm thấy thành viên phù hợp với bộ lọc.' : 'Chưa có thành viên nào đăng ký.'}</div>}
          </div>
        )}
        {!isLoading && !isError && <div className="table-footer"><span>{visibleMembers.length} / {members.length} thành viên</span></div>}
      </section>
      {formOpen && editing && <MemberFormModal member={editing} artists={artists} canEditDetails={canEditMembers || editing.id === user?.id} canMapArtist={canEditMembers} canAssignRole={canAssignRole && editing.id !== user?.id} canChangeStatus={canChangeStatus && editing.id !== user?.id} roles={assignableRoles} busy={updateMutation.isPending} onClose={() => { setFormOpen(false); setEditing(null) }} onSave={saveMember} />}
      {viewing && <MemberDetail member={viewing} mappedArtist={artists.find((artist) => artist.id === viewing.artistId)?.stageName ?? 'Chưa liên kết'} canEdit={canEditMembers || canAssignRole || canChangeStatus || viewing.id === user?.id} onClose={() => setViewing(null)} onEdit={() => { setEditing(viewing); setViewing(null); setFormOpen(true) }} />}
      {removing && <ConfirmDialog title="Vô hiệu hóa thành viên này?" message={`${removing.stageName} sẽ được chuyển sang trạng thái không hoạt động. Tài khoản xác thực và dữ liệu lịch sử của thành viên sẽ không bị xóa.`} onCancel={() => setRemoving(null)} onConfirm={() => void removeMember()} busy={deactivateMutation.isPending} />}
      {hardRemoving && (
        <Modal
          title="Xóa vĩnh viễn thành viên?"
          onClose={() => {
            if (hardDeleteMutation.isPending) return
            setHardRemoving(null)
            setHardDeleteEmail('')
          }}
        >
          <div className="confirm-content">
            <span className="confirm-icon"><Trash2 size={20} /></span>
            <p>
              Tài khoản đăng nhập, hồ sơ nghệ sĩ liên kết, lượt tham gia PJ, dữ liệu ghi âm,
              bình chọn và lịch sử cá nhân sẽ bị xóa vĩnh viễn. PJ và bài hát chung vẫn được giữ,
              nhưng thành viên sẽ bị gỡ khỏi các mục liên quan. Thao tác này không thể hoàn tác.
            </p>
          </div>
          <label className="form-field">
            <span>Nhập email <strong>{hardRemoving.email}</strong> để xác nhận</span>
            <input
              className="field-control"
              type="email"
              autoComplete="off"
              value={hardDeleteEmail}
              onChange={(event) => setHardDeleteEmail(event.target.value)}
              disabled={hardDeleteMutation.isPending}
            />
          </label>
          <div className="modal-actions">
            <button
              type="button"
              className="button button-outline"
              onClick={() => {
                setHardRemoving(null)
                setHardDeleteEmail('')
              }}
              disabled={hardDeleteMutation.isPending}
            >
              Hủy
            </button>
            <button
              type="button"
              className="button button-danger"
              onClick={() => void removeMemberPermanently()}
              disabled={
                hardDeleteMutation.isPending ||
                hardDeleteEmail.trim().toLowerCase() !== hardRemoving.email.toLowerCase()
              }
            >
              {hardDeleteMutation.isPending ? 'Đang xóa…' : 'Xóa vĩnh viễn'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function MemberDetail({ member, mappedArtist, canEdit, onClose, onEdit }: { member: Member; mappedArtist: string; canEdit: boolean; onClose: () => void; onEdit: () => void }) {
  return (
    <Modal title="Thông tin thành viên" onClose={onClose}>
      <div className="member-detail">
        <Avatar name={member.stageName} src={member.avatarUrl ?? undefined} size="lg" />
        <h3>{member.stageName}</h3>
        <p>@{member.username}</p>
        <dl>
          <div><dt>Email</dt><dd>{member.email}</dd></div>
          <div><dt>Nghệ sĩ liên kết</dt><dd>{mappedArtist}</dd></div>
          <div><dt>Vai trò</dt><dd>{member.roleName}</dd></div>
          <div><dt>Trạng thái</dt><dd>{member.status === 'active' ? 'Đang hoạt động' : 'Không hoạt động'}</dd></div>
          <div><dt>Ngày tham gia</dt><dd>{format(parseISO(member.joinedAt), 'dd/MM/yyyy')}</dd></div>
        </dl>
      </div>
      <div className="modal-actions"><button className="button button-outline" onClick={onClose}>Đóng</button>{canEdit && <button className="button button-primary" onClick={onEdit}>Chỉnh sửa thành viên</button>}</div>
    </Modal>
  )
}

export default MembersPage
