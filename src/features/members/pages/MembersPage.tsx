import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { format, parseISO } from 'date-fns'
import { Eye, Pencil, Plus, Search, Trash2, Users } from 'lucide-react'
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
import { deactivateMember, listMembers, updateMember } from '../services/member.service'
import { listAssignableRoles } from '../../roles/services/role.service'
import { listArtists } from '../../artists/services/artist.service'

function MembersPage() {
  const queryClient = useQueryClient()
  const { user, refreshUser } = useAuth()
  const canEditMembers = hasPermission(user, 'members', 'edit')
  const canChangeStatus = hasPermission(user, 'members', 'deactivate')
  const canAssignRole = hasPermission(user, 'members', 'assign_role')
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
      toast.success(`${values.stageName}’s details were updated.`)
      if (profileRefreshError) {
        toast.error(`The member was saved, but the current profile could not be refreshed: ${profileRefreshError instanceof Error ? profileRefreshError.message : 'Please reload the page.'}`)
      }
      setFormOpen(false)
      setEditing(null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save this member.')
    }
  }

  const removeMember = async () => {
    if (!removing) return
    try {
      await deactivateMutation.mutateAsync(removing.id)
      if (removing.id === user?.id) await refreshUser()
      toast.success(`${removing.stageName} was deactivated.`)
      setRemoving(null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not remove this member.')
    }
  }

  return (
    <div className="dashboard-page">
      <PageHeader
        title="House Members"
        subtitle="Manage registered accounts and map them to artist profiles."
        actions={<Link className="button button-outline" to="/dashboard/artists"><Plus size={17} /> Manage Artists</Link>}
      />
      <div className="prototype-note directory-note"><Users size={15} /> Add artists before they register from the Artists page. Map their account here after registration.</div>
      <section className="data-card">
        <div className="table-toolbar">
          <label className="toolbar-search">
            <Search size={17} />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search username, stage name, or email" aria-label="Search members" />
          </label>
          <div className="toolbar-filters">
            <label className="filter-control"><select aria-label="Filter by role" value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)}><option value="all">All roles</option>{roleOptions.map(([id, name]) => <option value={id} key={id}>{name}</option>)}</select></label>
            <label className="filter-control"><select aria-label="Filter by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
          </div>
        </div>
        {isLoading ? (
          <div className="table-state">Loading house members…</div>
        ) : isError ? (
          <div className="table-state is-error">{error instanceof Error ? error.message : 'Could not load members. Refresh to try again.'}</div>
        ) : (
          <div className="table-scroll">
            <table className="data-table members-table">
              <thead><tr><th>Account</th><th>Username</th><th>Mapped Artist</th><th>Email</th><th>Role</th><th>Joined Date</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {visibleMembers.map((member) => (
                  <tr key={member.id}>
                    <td><div className="member-identity"><Avatar name={member.stageName} src={member.avatarUrl ?? undefined} /><strong>{member.stageName}</strong></div></td>
                    <td>@{member.username}</td>
                    <td>{artists.find((artist) => artist.id === member.artistId)?.stageName ?? <span className="empty-note">Not mapped</span>}</td>
                    <td>{member.email}</td>
                    <td><span className={`role-badge ${member.role === 'admin' ? 'role-admin' : 'role-member'}`}>{member.roleName}</span></td>
                    <td>{format(parseISO(member.joinedAt), 'MMM d, yyyy')}</td>
                    <td><span className={`member-status member-${member.status}`}><i />{member.status === 'active' ? 'Active' : 'Inactive'}</span></td>
                    <td>
                      <div className="row-actions">
                        <button className="icon-button" aria-label={`View ${member.stageName}`} onClick={() => setViewing(member)}><Eye size={16} /></button>
                        {(canEditMembers || canAssignRole || canChangeStatus || member.id === user?.id) && <button className="icon-button" aria-label={`Edit ${member.stageName}`} onClick={() => { setEditing(member); setFormOpen(true) }}><Pencil size={15} /></button>}
                        {canChangeStatus && member.id !== user?.id && member.status === 'active' && <button className="icon-button action-delete" aria-label={`Deactivate ${member.stageName}`} onClick={() => setRemoving(member)}><Trash2 size={15} /></button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!visibleMembers.length && <div className="table-state">{members.length ? 'No members match those filters.' : 'No registered members yet.'}</div>}
          </div>
        )}
        {!isLoading && !isError && <div className="table-footer"><span>{visibleMembers.length} of {members.length} house members</span></div>}
      </section>
      {formOpen && editing && <MemberFormModal member={editing} artists={artists} canEditDetails={canEditMembers || editing.id === user?.id} canMapArtist={canEditMembers} canAssignRole={canAssignRole && editing.id !== user?.id} canChangeStatus={canChangeStatus && editing.id !== user?.id} roles={assignableRoles} busy={updateMutation.isPending} onClose={() => { setFormOpen(false); setEditing(null) }} onSave={saveMember} />}
      {viewing && <MemberDetail member={viewing} mappedArtist={artists.find((artist) => artist.id === viewing.artistId)?.stageName ?? 'Not mapped'} canEdit={canEditMembers || canAssignRole || canChangeStatus || viewing.id === user?.id} onClose={() => setViewing(null)} onEdit={() => { setEditing(viewing); setViewing(null); setFormOpen(true) }} />}
      {removing && <ConfirmDialog title="Deactivate this member?" message={`${removing.stageName} will be marked inactive. Their authentication account and historical records will not be deleted.`} onCancel={() => setRemoving(null)} onConfirm={() => void removeMember()} busy={deactivateMutation.isPending} />}
    </div>
  )
}

function MemberDetail({ member, mappedArtist, canEdit, onClose, onEdit }: { member: Member; mappedArtist: string; canEdit: boolean; onClose: () => void; onEdit: () => void }) {
  return (
    <Modal title="Member details" onClose={onClose}>
      <div className="member-detail">
        <Avatar name={member.stageName} src={member.avatarUrl ?? undefined} size="lg" />
        <h3>{member.stageName}</h3>
        <p>@{member.username}</p>
        <dl>
          <div><dt>Email</dt><dd>{member.email}</dd></div>
          <div><dt>Mapped artist</dt><dd>{mappedArtist}</dd></div>
          <div><dt>Role</dt><dd>{member.roleName}</dd></div>
          <div><dt>Status</dt><dd>{member.status === 'active' ? 'Active' : 'Inactive'}</dd></div>
          <div><dt>Joined</dt><dd>{format(parseISO(member.joinedAt), 'MMMM d, yyyy')}</dd></div>
        </dl>
      </div>
      <div className="modal-actions"><button className="button button-outline" onClick={onClose}>Close</button>{canEdit && <button className="button button-primary" onClick={onEdit}>Edit member</button>}</div>
    </Modal>
  )
}

export default MembersPage
