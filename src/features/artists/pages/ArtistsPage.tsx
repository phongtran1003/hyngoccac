import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { format, parseISO } from 'date-fns'
import { Pencil, Plus, Search, Trash2, UserRound, UserRoundX } from 'lucide-react'
import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import { toast } from 'sonner'
import Avatar from '../../../components/shared/Avatar'
import ConfirmDialog from '../../../components/shared/ConfirmDialog'
import Modal from '../../../components/shared/Modal'
import PageHeader from '../../../components/shared/PageHeader'
import { hasPermission } from '../../../dashboard/permissions'
import type { Artist, MemberStatus } from '../../../dashboard/types'
import { useAuth } from '../../../dashboard/useAuth'
import { validateAvatarFile } from '../../../services/avatar-storage.service'
import { createArtist, deleteArtist, listArtists, setArtistStatus, updateArtist, updateArtistAvatar } from '../services/artist.service'

function ArtistsPage() {
  const queryClient = useQueryClient()
  const { user, refreshUser } = useAuth()
  const canEdit = hasPermission(user, 'members', 'edit')
  const canChangeStatus = hasPermission(user, 'members', 'deactivate')
  const { data: artists = [], isLoading, isError, error } = useQuery({ queryKey: ['artists'], queryFn: listArtists })
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | MemberStatus>('all')
  const [editing, setEditing] = useState<Artist | null>(null)
  const [deleting, setDeleting] = useState<Artist | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [stageName, setStageName] = useState('')
  const [status, setStatus] = useState<MemberStatus>('active')
  const [avatarFile, setAvatarFile] = useState<File | null>(null)
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null)
  const [avatarError, setAvatarError] = useState<string | null>(null)
  const [removeAvatar, setRemoveAvatar] = useState(false)

  useEffect(() => {
    if (avatarPreviewUrl) return () => URL.revokeObjectURL(avatarPreviewUrl)
  }, [avatarPreviewUrl])

  const createMutation = useMutation({
    mutationFn: ({ stageName, status }: { stageName: string; status: MemberStatus }) => createArtist(stageName, status),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['artists'] })
      await queryClient.invalidateQueries({ queryKey: ['members'] })
    },
  })
  const avatarMutation = useMutation({
    mutationFn: ({ id, file, previousPath }: { id: string; file: File | null; previousPath: string | null }) =>
      updateArtistAvatar(id, file, previousPath),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['artists'] }),
        queryClient.invalidateQueries({ queryKey: ['members'] }),
      ])
    },
  })
  const updateMutation = useMutation({
    mutationFn: ({ id, name, status }: { id: string; name: string; status: MemberStatus }) => updateArtist(id, name, status),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['artists'] })
      await queryClient.invalidateQueries({ queryKey: ['members'] })
    },
  })
  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'active' | 'inactive' }) => setArtistStatus(id, status),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['artists'] })
      await queryClient.invalidateQueries({ queryKey: ['projects'] })
    },
  })
  const deleteMutation = useMutation({
    mutationFn: ({ id, avatarPath }: { id: string; avatarPath: string | null }) => deleteArtist(id, avatarPath),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['artists'] })
      await queryClient.invalidateQueries({ queryKey: ['members'] })
    },
  })

  const visibleArtists = useMemo(
    () => artists.filter((artist) =>
      `${artist.stageName} ${artist.username ?? ''} ${artist.accountStageName ?? ''}`.toLowerCase().includes(search.toLowerCase())
      && (statusFilter === 'all' || artist.status === statusFilter)),
    [artists, search, statusFilter],
  )

  const openCreate = () => {
    setEditing(null)
    setStageName('')
    setStatus('active')
    setAvatarFile(null)
    setAvatarPreviewUrl(null)
    setAvatarError(null)
    setRemoveAvatar(false)
    setFormOpen(true)
  }

  const openEdit = (artist: Artist) => {
    setEditing(artist)
    setStageName(artist.stageName)
    setStatus(artist.status)
    setAvatarFile(null)
    setAvatarPreviewUrl(null)
    setAvatarError(null)
    setRemoveAvatar(false)
    setFormOpen(true)
  }

  const selectAvatar = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    const validationError = validateAvatarFile(file)
    if (validationError) {
      setAvatarError(validationError)
      setAvatarFile(null)
      setAvatarPreviewUrl(null)
      return
    }
    setAvatarError(null)
    setRemoveAvatar(false)
    setAvatarFile(file)
    setAvatarPreviewUrl(URL.createObjectURL(file))
  }

  const clearAvatarSelection = () => {
    setAvatarFile(null)
    setAvatarPreviewUrl(null)
    setAvatarError(null)
  }

  const closeForm = () => {
    if (createMutation.isPending || updateMutation.isPending || avatarMutation.isPending) return
    clearAvatarSelection()
    setAvatarError(null)
    setRemoveAvatar(false)
    setFormOpen(false)
  }

  const saveArtist = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const normalizedName = stageName.trim().toLowerCase()
    const unchangedName = editing?.stageName.trim().toLowerCase() === normalizedName
    if (!unchangedName && artists.some((artist) => artist.id !== editing?.id && artist.stageName.trim().toLowerCase() === normalizedName)) {
      toast.error('An artist with this stage name already exists.')
      return
    }

    try {
      let targetArtist = editing
      let profileRefreshError: unknown = null
      if (targetArtist) {
        await updateMutation.mutateAsync({ id: targetArtist.id, name: stageName, status })
      } else {
        const id = await createMutation.mutateAsync({ stageName, status })
        targetArtist = {
          id,
          stageName: stageName.trim(),
          status,
          username: null,
          accountId: null,
          accountStageName: null,
          accountAvatarUrl: null,
          accountAvatarRef: null,
          avatarPath: null,
          avatarUrl: null,
          createdAt: new Date().toISOString(),
        }
        setEditing(targetArtist)
      }

      if (avatarFile || removeAvatar) {
        const { cleanupWarning } = await avatarMutation.mutateAsync({
          id: targetArtist.id,
          file: avatarFile,
          previousPath: targetArtist.avatarPath,
        })
        if (cleanupWarning) toast.warning(cleanupWarning)
        if (targetArtist.accountId === user?.id) {
          try {
            await refreshUser()
          } catch (error) {
            profileRefreshError = error
          }
        }
      }
      toast.success(`${stageName.trim()} ${editing ? 'was updated.' : 'was added to the artist directory.'}`)
      if (profileRefreshError) {
        toast.error(`The avatar was saved, but your profile could not be refreshed: ${profileRefreshError instanceof Error ? profileRefreshError.message : 'Please reload the page.'}`)
      }
      setFormOpen(false)
      clearAvatarSelection()
      setRemoveAvatar(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save this artist.')
    }
  }

  const toggleStatus = async (artist: Artist) => {
    const status = artist.status === 'active' ? 'inactive' : 'active'
    try {
      await statusMutation.mutateAsync({ id: artist.id, status })
      toast.success(`${artist.stageName} is now ${status}.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update artist status.')
    }
  }

  const removeArtist = async () => {
    if (!deleting) return
    try {
      const cleanupWarning = await deleteMutation.mutateAsync({ id: deleting.id, avatarPath: deleting.avatarPath })
      if (cleanupWarning) toast.warning(cleanupWarning)
      toast.success(`${deleting.stageName} was deleted.`)
      setDeleting(null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete this artist.')
    }
  }

  return (
    <div className="dashboard-page">
      <PageHeader
        title="Artists"
        subtitle="Create artist profiles before they have an account, then assign them to PJs."
        actions={canEdit && <button className="button button-primary" onClick={openCreate}><Plus size={17} /> Add Artist</button>}
      />
      <div className="prototype-note directory-note">
        <UserRound size={15} /> Artists can be added by stage name now. Map their account later from House Members.
      </div>
      <section className="data-card">
        <div className="table-toolbar">
          <label className="toolbar-search">
            <Search size={17} />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search artist or username" aria-label="Search artists" />
          </label>
          <div className="toolbar-filters">
            <label className="filter-control">
              <select aria-label="Filter by artist status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as 'all' | MemberStatus)}>
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>
          </div>
        </div>
        {isLoading ? (
          <div className="table-state">Loading artists…</div>
        ) : isError ? (
          <div className="table-state is-error">{error instanceof Error ? error.message : 'Could not load artists. Refresh to try again.'}</div>
        ) : (
          <div className="table-scroll">
            <table className="data-table members-table artists-table">
              <thead><tr><th>No.</th><th>Avatar</th><th>Artist</th><th>Account</th><th>Created</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {visibleArtists.map((artist, index) => (
                  <tr key={artist.id}>
                    <td>{index + 1}</td>
                    <td><Avatar name={artist.stageName} src={artist.avatarUrl ?? undefined} /></td>
                    <td><strong>{artist.stageName}</strong></td>
                    <td>
                      {artist.accountId ? (
                        <div className="artist-account-cell">
                          {/* <Avatar name={artist.accountStageName ?? artist.username ?? 'Member'} src={artist.accountAvatarUrl ?? undefined} size="sm" /> */}
                          <span>
                            {/* <strong>{artist.accountStageName ?? (artist.username ? `@${artist.username}` : 'Member')}</strong> */}
                            <small>{artist.avatarPath && artist.avatarPath === artist.accountAvatarRef ? 'Shared artist avatar' : artist.username ? `@${artist.username}` : 'HNC member'}</small>
                          </span>
                        </div>
                      ) : <span className="empty-note">Not linked yet</span>}
                    </td>
                    <td>{format(parseISO(artist.createdAt), 'MMM d, yyyy')}</td>
                    <td><span className={`member-status member-${artist.status}`}><i />{artist.status === 'active' ? 'Active' : 'Inactive'}</span></td>
                    <td>
                      <div className="row-actions">
                        {canEdit && <button className="icon-button" aria-label={`Edit ${artist.stageName}`} onClick={() => openEdit(artist)}><Pencil size={15} /></button>}
                        {canChangeStatus && <button className="icon-button" aria-label={`${artist.status === 'active' ? 'Deactivate' : 'Reactivate'} ${artist.stageName}`} onClick={() => void toggleStatus(artist)} disabled={statusMutation.isPending}>{artist.status === 'active' ? <UserRoundX size={16} /> : <UserRound size={16} />}</button>}
                        {canChangeStatus && <button className="icon-button action-delete" aria-label={`Delete ${artist.stageName}`} onClick={() => setDeleting(artist)}><Trash2 size={15} /></button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!visibleArtists.length && <div className="table-state">{artists.length ? 'No artists match your search.' : 'No artists have been added yet.'}</div>}
          </div>
        )}
        {!isLoading && !isError && <div className="table-footer"><span>{visibleArtists.length} of {artists.length} artists</span></div>}
      </section>
      {formOpen && (
        <Modal title={editing ? 'Edit Artist' : 'Add Artist'} description="An artist can be added to PJs before their account exists." onClose={closeForm}>
          <form className="modal-form" onSubmit={(event) => void saveArtist(event)}>
            <label className="form-field">
              <span>Stage Name</span>
              <input className="field-control" value={stageName} onChange={(event) => setStageName(event.target.value)} autoFocus required maxLength={100} placeholder="Enter stage name" />
            </label>
            <label className="form-field">
              <span>Status</span>
              <select
                className="field-control"
                value={status}
                onChange={(event) => setStatus(event.target.value as MemberStatus)}
                disabled={!canChangeStatus && !canEdit}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
              <small>Inactive artists stay in existing PJs but cannot be added to new ones.</small>
            </label>
            {canEdit && (
              <div className="form-field">
                <span>Artist avatar</span>
                <div className="artist-avatar-editor">
                  <Avatar
                    name={stageName || 'Artist'}
                    src={avatarPreviewUrl ?? (removeAvatar ? undefined : editing?.avatarUrl ?? undefined)}
                    size="lg"
                  />
                  <div className="artist-avatar-controls">
                    <label className="button button-outline artist-avatar-upload">
                      {avatarFile ? 'Choose another image' : editing?.avatarUrl && !removeAvatar ? 'Replace image' : 'Upload image'}
                      <input type="file" accept="image/jpeg,image/png,image/webp" onChange={selectAvatar} />
                    </label>
                    {avatarFile && <button type="button" className="button button-outline" onClick={clearAvatarSelection}>Clear selected file</button>}
                    {!avatarFile && editing?.avatarPath && !removeAvatar && <button type="button" className="button button-outline" onClick={() => setRemoveAvatar(true)}>Remove avatar</button>}
                    {removeAvatar && <button type="button" className="button button-outline" onClick={() => setRemoveAvatar(false)}>Undo remove</button>}
                    <small>JPG, PNG, or WebP. Maximum 5 MB.</small>
                  </div>
                </div>
                {avatarError && <small className="field-error">{avatarError}</small>}
                {avatarMutation.isPending && <small>Uploading and synchronizing the shared account avatar…</small>}
              </div>
            )}
            <div className="modal-actions">
              <button type="button" className="button button-outline" onClick={closeForm} disabled={createMutation.isPending || updateMutation.isPending || avatarMutation.isPending}>Cancel</button>
              <button type="submit" className="button button-primary" disabled={createMutation.isPending || updateMutation.isPending || avatarMutation.isPending || !stageName.trim() || Boolean(avatarError)}>
                {createMutation.isPending || updateMutation.isPending || avatarMutation.isPending ? 'Saving…' : editing ? 'Save Changes' : 'Add Artist'}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {deleting && (
        <ConfirmDialog
          title="Delete this artist?"
          message={`“${deleting.stageName}” can only be deleted if no account or project is linked. Otherwise, deactivate the artist to preserve history.`}
          onCancel={() => setDeleting(null)}
          onConfirm={() => void removeArtist()}
          busy={deleteMutation.isPending}
        />
      )}
    </div>
  )
}

export default ArtistsPage
