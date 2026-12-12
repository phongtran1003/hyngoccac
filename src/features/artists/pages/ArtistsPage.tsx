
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
  const [facebookName, setFacebookName] = useState('')
  const [facebookUrl, setFacebookUrl] = useState('')
  const [status, setStatus] = useState<MemberStatus>('active')
  const [avatarFile, setAvatarFile] = useState<File | null>(null)
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null)
  const [avatarError, setAvatarError] = useState<string | null>(null)
  const [removeAvatar, setRemoveAvatar] = useState(false)

  useEffect(() => {
    if (avatarPreviewUrl) return () => URL.revokeObjectURL(avatarPreviewUrl)
  }, [avatarPreviewUrl])

  const createMutation = useMutation({
    mutationFn: ({ stageName, status, facebookName, facebookUrl }: {
      stageName: string
      status: MemberStatus
      facebookName: string | null
      facebookUrl: string | null
    }) => createArtist(stageName, status, facebookName, facebookUrl),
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
    mutationFn: ({ id, name, status, facebookName, facebookUrl }: {
      id: string
      name: string
      status: MemberStatus
      facebookName: string | null
      facebookUrl: string | null
    }) => updateArtist(id, name, status, facebookName, facebookUrl),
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
      `${artist.stageName} ${artist.username ?? ''} ${artist.accountStageName ?? ''} ${artist.facebookName ?? ''}`.toLowerCase().includes(search.toLowerCase())
      && (statusFilter === 'all' || artist.status === statusFilter)),
    [artists, search, statusFilter],
  )

  const openCreate = () => {
    setEditing(null)
    setStageName('')
    setFacebookName('')
    setFacebookUrl('')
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
    setFacebookName(artist.facebookName ?? '')
    setFacebookUrl(artist.facebookUrl ?? '')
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
      toast.error('Nghệ sĩ với nghệ danh này đã tồn tại.')
      return
    }

    try {
      let targetArtist = editing
      let profileRefreshError: unknown = null
      if (targetArtist) {
        await updateMutation.mutateAsync({
          id: targetArtist.id,
          name: stageName,
          status,
          facebookName: facebookName.trim() || null,
          facebookUrl: facebookUrl.trim() || null,
        })
      } else {
        const id = await createMutation.mutateAsync({
          stageName,
          status,
          facebookName: facebookName.trim() || null,
          facebookUrl: facebookUrl.trim() || null,
        })
        targetArtist = {
          id,
          stageName: stageName.trim(),
          facebookName: facebookName.trim() || null,
          facebookUrl: facebookUrl.trim() || null,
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
      toast.success(`${stageName.trim()} ${editing ? 'đã được cập nhật.' : 'đã được thêm vào danh sách nghệ sĩ.'}`)
      if (profileRefreshError) {
        toast.error(`Ảnh đại diện đã được lưu, nhưng không thể làm mới hồ sơ của bạn: ${profileRefreshError instanceof Error ? profileRefreshError.message : 'Vui lòng tải lại trang.'}`)
      }
      setFormOpen(false)
      clearAvatarSelection()
      setRemoveAvatar(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể lưu thông tin nghệ sĩ này.')
    }
  }

  const toggleStatus = async (artist: Artist) => {
    const status = artist.status === 'active' ? 'inactive' : 'active'
    try {
      await statusMutation.mutateAsync({ id: artist.id, status })
      toast.success(`${artist.stageName} hiện đang ở trạng thái ${status === 'active' ? 'hoạt động' : 'không hoạt động'}.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể cập nhật trạng thái nghệ sĩ.')
    }
  }

  const removeArtist = async () => {
    if (!deleting) return
    try {
      const cleanupWarning = await deleteMutation.mutateAsync({ id: deleting.id, avatarPath: deleting.avatarPath })
      if (cleanupWarning) toast.warning(cleanupWarning)
      toast.success(`${deleting.stageName} đã được xóa.`)
      setDeleting(null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể xóa nghệ sĩ này.')
    }
  }

  return (
    <div className="dashboard-page">
      <PageHeader
        title="Quản lý nghệ sĩ"
        subtitle="Tạo hồ sơ nghệ sĩ trước khi họ có tài khoản, sau đó phân công vào các PJ."
        actions={canEdit && <button className="button button-primary" onClick={openCreate}><Plus size={17} /> Thêm nghệ sĩ</button>}
      />
      <div className="prototype-note directory-note">
        <UserRound size={15} /> Bạn có thể thêm nghệ sĩ bằng nghệ danh trước. Sau đó liên kết tài khoản của họ tại mục Thành viên trong nhà.
      </div>
      <section className="data-card">
        <div className="table-toolbar">
          <label className="toolbar-search">
            <Search size={17} />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm nghệ sĩ, tên đăng nhập hoặc Facebook" aria-label="Tìm kiếm nghệ sĩ" />
          </label>
          <div className="toolbar-filters">
            <label className="filter-control">
              <select aria-label="Lọc theo trạng thái nghệ sĩ" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as 'all' | MemberStatus)}>
                <option value="all">Tất cả trạng thái</option>
                <option value="active">Đang hoạt động</option>
                <option value="inactive">Không hoạt động</option>
              </select>
            </label>
          </div>
        </div>
        {isLoading ? (
          <div className="table-state">Đang tải danh sách nghệ sĩ…</div>
        ) : isError ? (
          <div className="table-state is-error">{error instanceof Error ? error.message : 'Không thể tải danh sách nghệ sĩ. Vui lòng tải lại trang để thử lại.'}</div>
        ) : (
          <div className="table-scroll">
            <table className="data-table members-table artists-table">
              <thead><tr><th>STT</th><th>Ảnh đại diện</th><th>Nghệ sĩ</th><th>Tên Facebook</th><th>Link Facebook</th><th>Tài khoản</th><th>Ngày tạo</th><th>Trạng thái</th><th><span className="sr-only">Thao tác</span></th></tr></thead>
              <tbody>
                {visibleArtists.map((artist, index) => (
                  <tr key={artist.id}>
                    <td>{index + 1}</td>
                    <td><Avatar name={artist.stageName} src={artist.avatarUrl ?? undefined} /></td>
                    <td><strong>{artist.stageName}</strong></td>
                    <td>{artist.facebookName || <span className="empty-note">Chưa có</span>}</td>
                    <td>
                      {artist.facebookUrl
                        ? <a href={artist.facebookUrl} target="_blank" rel="noreferrer">Mở Facebook</a>
                        : <span className="empty-note">Chưa có</span>}
                    </td>
                    <td>
                      {artist.accountId ? (
                        <div className="artist-account-cell">
                          {/* <Avatar name={artist.accountStageName ?? artist.username ?? 'Member'} src={artist.accountAvatarUrl ?? undefined} size="sm" /> */}
                          <span>
                            {/* <strong>{artist.accountStageName ?? (artist.username ? `@${artist.username}` : 'Member')}</strong> */}
                            <small>{artist.avatarPath && artist.avatarPath === artist.accountAvatarRef ? 'Dùng chung ảnh đại diện nghệ sĩ' : artist.username ? `@${artist.username}` : 'Thành viên HNC'}</small>
                          </span>
                        </div>
                      ) : <span className="empty-note">Chưa liên kết</span>}
                    </td>
                    <td>{format(parseISO(artist.createdAt), 'dd/MM/yyyy')}</td>
                    <td><span className={`member-status member-${artist.status}`}><i />{artist.status === 'active' ? 'Đang hoạt động' : 'Không hoạt động'}</span></td>
                    <td>
                      <div className="row-actions">
                        {canEdit && <button className="icon-button" aria-label={`Chỉnh sửa ${artist.stageName}`} onClick={() => openEdit(artist)}><Pencil size={15} /></button>}
                        {canChangeStatus && <button className="icon-button" aria-label={`${artist.status === 'active' ? 'Vô hiệu hóa' : 'Kích hoạt lại'} ${artist.stageName}`} onClick={() => void toggleStatus(artist)} disabled={statusMutation.isPending}>{artist.status === 'active' ? <UserRoundX size={16} /> : <UserRound size={16} />}</button>}
                        {canChangeStatus && <button className="icon-button action-delete" aria-label={`Xóa ${artist.stageName}`} onClick={() => setDeleting(artist)}><Trash2 size={15} /></button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!visibleArtists.length && <div className="table-state">{artists.length ? 'Không tìm thấy nghệ sĩ phù hợp với nội dung tìm kiếm.' : 'Chưa có nghệ sĩ nào được thêm.'}</div>}
          </div>
        )}
        {!isLoading && !isError && <div className="table-footer"><span>{visibleArtists.length} / {artists.length} nghệ sĩ</span></div>}
      </section>
      {formOpen && (
        <Modal title={editing ? 'Chỉnh sửa nghệ sĩ' : 'Thêm nghệ sĩ'} description="Bạn có thể thêm nghệ sĩ vào các PJ ngay cả khi họ chưa có tài khoản." onClose={closeForm}>
          <form className="modal-form" onSubmit={(event) => void saveArtist(event)}>
            <label className="form-field">
              <span>Nghệ danh</span>
              <input className="field-control" value={stageName} onChange={(event) => setStageName(event.target.value)} autoFocus required maxLength={100} placeholder="Nhập nghệ danh" />
            </label>
            <label className="form-field">
              <span>Tên Facebook</span>
              <input className="field-control" value={facebookName} onChange={(event) => setFacebookName(event.target.value)} maxLength={100} placeholder="Nhập tên Facebook" />
            </label>
            <label className="form-field">
              <span>Link Facebook</span>
              <input className="field-control" type="url" value={facebookUrl} onChange={(event) => setFacebookUrl(event.target.value)} maxLength={500} placeholder="https://facebook.com/..." />
            </label>
            <label className="form-field">
              <span>Trạng thái</span>
              <select
                className="field-control"
                value={status}
                onChange={(event) => setStatus(event.target.value as MemberStatus)}
                disabled={!canChangeStatus && !canEdit}
              >
                <option value="active">Đang hoạt động</option>
                <option value="inactive">Không hoạt động</option>
              </select>
              <small>Nghệ sĩ không hoạt động vẫn được giữ trong các PJ hiện tại nhưng không thể được thêm vào PJ mới.</small>
            </label>
            {canEdit && (
              <div className="form-field">
                <span>Ảnh đại diện nghệ sĩ</span>
                <div className="artist-avatar-editor">
                  <Avatar
                    name={stageName || 'Nghệ sĩ'}
                    src={avatarPreviewUrl ?? (removeAvatar ? undefined : editing?.avatarUrl ?? undefined)}
                    size="lg"
                  />
                  <div className="artist-avatar-controls">
                    <label className="button button-outline artist-avatar-upload">
                      {avatarFile ? 'Chọn ảnh khác' : editing?.avatarUrl && !removeAvatar ? 'Thay ảnh đại diện' : 'Tải ảnh lên'}
                      <input type="file" accept="image/jpeg,image/png,image/webp" onChange={selectAvatar} />
                    </label>
                    {avatarFile && <button type="button" className="button button-outline" onClick={clearAvatarSelection}>Bỏ chọn ảnh</button>}
                    {!avatarFile && editing?.avatarPath && !removeAvatar && <button type="button" className="button button-outline" onClick={() => setRemoveAvatar(true)}>Xóa ảnh đại diện</button>}
                    {removeAvatar && <button type="button" className="button button-outline" onClick={() => setRemoveAvatar(false)}>Hoàn tác xóa ảnh</button>}
                    <small>Định dạng JPG, PNG hoặc WebP. Dung lượng tối đa 5 MB.</small>
                  </div>
                </div>
                {avatarError && <small className="field-error">{avatarError}</small>}
                {avatarMutation.isPending && <small>Đang tải ảnh lên và đồng bộ ảnh đại diện với tài khoản…</small>}
              </div>
            )}
            <div className="modal-actions">
              <button type="button" className="button button-outline" onClick={closeForm} disabled={createMutation.isPending || updateMutation.isPending || avatarMutation.isPending}>Hủy</button>
              <button type="submit" className="button button-primary" disabled={createMutation.isPending || updateMutation.isPending || avatarMutation.isPending || !stageName.trim() || Boolean(avatarError)}>
                {createMutation.isPending || updateMutation.isPending || avatarMutation.isPending ? 'Đang lưu…' : editing ? 'Lưu thay đổi' : 'Thêm nghệ sĩ'}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {deleting && (
        <ConfirmDialog
          title="Xóa nghệ sĩ này?"
          message={`Chỉ có thể xóa “${deleting.stageName}” khi không có tài khoản hoặc PJ nào liên kết với nghệ sĩ này. Nếu đang có liên kết, hãy chuyển nghệ sĩ sang trạng thái không hoạt động để bảo toàn dữ liệu lịch sử.`}
          onCancel={() => setDeleting(null)}
          onConfirm={() => void removeArtist()}
          busy={deleteMutation.isPending}
        />
      )}
    </div>
  )
}

export default ArtistsPage
