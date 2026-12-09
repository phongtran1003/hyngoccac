import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import type { Artist, Member } from '../../../dashboard/types'
import Modal from '../../../components/shared/Modal'
import { memberSchema, type MemberFormValues } from '../schemas/member.schema'

interface MemberFormModalProps {
  member?: Member | null
  artists: Artist[]
  canEditDetails: boolean
  canMapArtist: boolean
  canAssignRole: boolean
  canChangeStatus: boolean
  roles: { id: string; name: string }[]
  busy?: boolean
  onClose: () => void
  onSave: (values: MemberFormValues) => Promise<void>
}

function MemberFormModal({
  member,
  artists,
  canEditDetails,
  canMapArtist,
  canAssignRole,
  canChangeStatus,
  roles,
  busy = false,
  onClose,
  onSave,
}: MemberFormModalProps) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<MemberFormValues>({
    resolver: zodResolver(memberSchema),
    defaultValues: { username: '', stageName: '', artistId: '', role: 'member', status: 'active', avatarUrl: '' },
  })

  useEffect(() => {
    reset(
      member
        ? {
            username: member.username,
            stageName: member.stageName,
            artistId: member.artistId ?? '',
            role: member.role,
            status: member.status,
            avatarUrl: member.avatarUrl ?? '',
          }
        : { username: '', stageName: '', artistId: '', role: 'member', status: 'active', avatarUrl: '' },
    )
  }, [member, reset])

  return (
    <Modal title="Edit member" description="Update the member's Supabase profile." onClose={onClose}>
      <form className="modal-form" onSubmit={(event) => void handleSubmit(onSave)(event)}>
        <label className="form-field">
          <span>Username</span>
          <input className={`field-control${errors.username ? ' has-error' : ''}`} placeholder="e.g. shyn" autoComplete="off" readOnly={!canEditDetails} {...register('username')} />
          {errors.username && <small className="field-error">{errors.username.message}</small>}
        </label>
        <label className="form-field">
          <span>Email</span>
          <input className="field-control" type="email" value={member?.email ?? ''} disabled />
          <small>Email comes from the authenticated account and cannot be changed here.</small>
        </label>
        <label className="form-field">
          <span>Stage Name</span>
          <input className={`field-control${errors.stageName ? ' has-error' : ''}`} placeholder="Name shown to the house" readOnly={!canEditDetails} {...register('stageName')} />
          {errors.stageName && <small className="field-error">{errors.stageName.message}</small>}
        </label>
        <label className="form-field">
          <span>Mapped Artist</span>
          <select className="field-control" disabled={!canMapArtist} {...register('artistId')}>
            <option value="">Not mapped</option>
            {artists
              .filter((artist) => !artist.username || artist.id === member?.artistId)
              .map((artist) => (
                <option value={artist.id} key={artist.id}>
                  {artist.stageName}{artist.status === 'inactive' ? ' (inactive)' : ''}
                </option>
              ))}
          </select>
          <small>Map this account to an artist profile used by PJ Management.</small>
        </label>
        <label className="form-field">
          <span>Avatar URL</span>
          <input className={`field-control${errors.avatarUrl ? ' has-error' : ''}`} type="url" placeholder="https://example.com/avatar.jpg" readOnly={!canEditDetails} {...register('avatarUrl')} />
          {errors.avatarUrl && <small className="field-error">{errors.avatarUrl.message}</small>}
          {member?.avatarRef?.startsWith('artists/') && <small>This image is shared with the mapped Artist profile. Leave unchanged to keep it linked.</small>}
        </label>
        <div className="form-grid-two">
          <label className="form-field">
            <span>Role</span>
            {canAssignRole ? (
              <select className="field-control" {...register('role')}>
                {roles.map((role) => <option value={role.id} key={role.id}>{role.name}</option>)}
              </select>
            ) : (
              <input className="field-control" value={member?.roleName ?? 'Member'} readOnly {...register('role')} />
            )}
          </label>
          <label className="form-field">
            <span>Status</span>
            {canChangeStatus ? (
              <select className="field-control" {...register('status')}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            ) : (
              <input className="field-control" value={member?.status ?? 'active'} readOnly {...register('status')} />
            )}
          </label>
        </div>
        <div className="modal-actions">
          <button type="button" className="button button-outline" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Saving…' : 'Save Changes'}</button>
        </div>
      </form>
    </Modal>
  )
}

export default MemberFormModal
