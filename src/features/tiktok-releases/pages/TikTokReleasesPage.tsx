import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { format, parseISO } from 'date-fns'
import { vi } from 'date-fns/locale'
import {
  ArrowDownWideNarrow,
  ArrowUpWideNarrow,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Eye,
  Filter,
  Link,
  Music2,
  Pencil,
  Play,
  Search,
  Trash2,
  Users,
  Video,
  ExternalLink
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import Avatar from '../../../components/shared/Avatar'
import ConfirmDialog from '../../../components/shared/ConfirmDialog'
import PageHeader from '../../../components/shared/PageHeader'
import { hasPermission } from '../../../dashboard/permissions'
import type { Artist, TikTokRelease, TikTokReleaseStatus } from '../../../dashboard/types'
import { useAuth } from '../../../dashboard/useAuth'
import { listArtists } from '../../artists/services/artist.service'
import { listProjects } from '../../projects/services/project.service'
import TikTokReleaseDetailModal from '../components/TikTokReleaseDetailModal'
import TikTokReleaseFormModal from '../components/TikTokReleaseFormModal'
import { deleteTikTokRelease, listTikTokReleases, upsertTikTokRelease } from '../services/tiktok-release.service'

const pageSize = 10
type SortKey = 'songName' | 'completedAt' | 'publishedAt' | 'status' | 'updatedAt'

const STATUS_LABEL: Record<TikTokReleaseStatus, string> = {
  pending: 'Chờ xử lý',
  preparing: 'Đang chuẩn bị video',
  ready: 'Sẵn sàng đăng',
  published: 'Đã đăng TikTok',
  cancelled: 'Không phát hành',
}

const STATUS_COLOR: Record<TikTokReleaseStatus, string> = {
  pending: 'status-pending',
  preparing: 'status-preparing',
  ready: 'status-ready',
  published: 'status-published',
  cancelled: 'status-cancelled',
}

function TikTokReleasesPage() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const canView = hasPermission(user, 'tiktok_releases', 'view')
  const canCreate = hasPermission(user, 'tiktok_releases', 'create')
  const canEdit = hasPermission(user, 'tiktok_releases', 'edit')
  const canDelete = hasPermission(user, 'tiktok_releases', 'delete')

  const { data: fetchedReleases = [], isLoading, isError } = useQuery({
    queryKey: ['tiktok_releases'],
    queryFn: listTikTokReleases,
    enabled: canView,
  })

  // Ban ghi cua PJ da bi bo hoan thanh khong con xuat hien o trang nay
  // (tru ban da dang TikTok) - DB trigger cung xoa, loc them o day de chac chan.
  const releases = useMemo(
    () => fetchedReleases.filter((release) => release.projectCompleted || release.status === 'published'),
    [fetchedReleases],
  )

  // memberIds cua release la artist_id (project_members.artist_id) -> dung danh sach Artist.
  const { data: artists = [], isLoading: membersLoading } = useQuery({
    queryKey: ['artists'],
    queryFn: listArtists,
  })

  const { data: projects = [], isLoading: projectsLoading, isError: projectsError } = useQuery({
    queryKey: ['projects'],
    queryFn: listProjects,
  })

  // Liet ke MOI PJ da hoan thanh ke ca PJ da co ban ghi (trigger/backfill tu tao san):
  // chon PJ da co ban ghi se cap nhat ban ghi do khi luu (RPC upsert theo project_id).
  // PJ chua co ban ghi duoc day len dau danh sach.
  const completedProjects = useMemo(
    () => projects
      .filter((project) => project.completed || project.progress >= 100)
      .map((project) => ({
        ...project,
        hasRelease: releases.some((release) => release.projectId === project.id),
      }))
      .sort((a, b) => Number(a.hasRelease) - Number(b.hasRelease)),
    [projects, releases],
  )

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<TikTokReleaseStatus | 'all'>('all')
  const [memberFilter, setMemberFilter] = useState<string>('all')
  const [completedMonthFilter, setCompletedMonthFilter] = useState('')
  const [publishedMonthFilter, setPublishedMonthFilter] = useState('')
  const [sortKey, setSortKey] = useState<SortKey>('updatedAt')
  const [ascending, setAscending] = useState(false)
  const [page, setPage] = useState(1)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<TikTokRelease | null>(null)
  const [selectedRelease, setSelectedRelease] = useState<TikTokRelease | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)

  const createMutation = useMutation({
    mutationFn: (values: Parameters<typeof upsertTikTokRelease>[0]) =>
      upsertTikTokRelease(values),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tiktok_releases'] })
      toast.success('Đã lưu bản ghi phát hành TikTok.')
    },
  })

  const updateMutation = useMutation({
    mutationFn: (values: Parameters<typeof upsertTikTokRelease>[0]) =>
      upsertTikTokRelease(values),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tiktok_releases'] })
      toast.success('Đã cập nhật phát hành TikTok.')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: deleteTikTokRelease,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tiktok_releases'] })
      toast.success('Đã xóa bản ghi phát hành TikTok.')
      setDeleting(null)
    },
  })
  const filteredReleases = useMemo(() => {
    const filtered = releases.filter((release) => {
      const releaseMemberNames = release.memberIds
        .map((id) => artists.find((m) => m.id === id)?.stageName ?? '')
        .join(' ')
      const matchesSearch = `${release.songName} ${releaseMemberNames}`
        .toLowerCase()
        .includes(search.toLowerCase())
      return (
        matchesSearch &&
        (statusFilter === 'all' || release.status === statusFilter) &&
        (memberFilter === 'all' || release.memberIds.includes(memberFilter)) &&
        (!completedMonthFilter ||
          release.completedAt?.startsWith(completedMonthFilter)) &&
        (!publishedMonthFilter ||
          release.publishedAt?.startsWith(publishedMonthFilter))
      )
    })

    filtered.sort((left, right) => {
      const a = left[sortKey as keyof TikTokRelease]
      const b = right[sortKey as keyof TikTokRelease]
      if (typeof a === 'string' && typeof b === 'string') {
        return ascending ? a.localeCompare(b) : b.localeCompare(a)
      }
      return 0
    })
    return filtered
  }, [releases, artists, search, statusFilter, memberFilter, completedMonthFilter, publishedMonthFilter, sortKey, ascending])

  const totalPages = Math.max(1, Math.ceil(filteredReleases.length / pageSize))
  const currentPage = Math.min(page, totalPages)
  const visibleReleases = filteredReleases.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  )

  const pendingCount = releases.filter((r) => r.status === 'pending').length
  const preparingCount = releases.filter((r) => r.status === 'preparing').length
  const readyCount = releases.filter((r) => r.status === 'ready').length
  const publishedCount = releases.filter((r) => r.status === 'published').length

  const handleSave = async (values: Parameters<typeof upsertTikTokRelease>[0]) => {
    try {
      if (editing) {
        await updateMutation.mutateAsync(values)
      } else {
        await createMutation.mutateAsync(values)
      }
      setFormOpen(false)
      setEditing(null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể lưu bản ghi phát hành.')
    }
  }

  const handleDelete = async () => {
    if (!deleting) return
    try {
      await deleteMutation.mutateAsync(deleting)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể xóa bản ghi này.')
    }
  }

  const openEdit = (release: TikTokRelease) => {
    setSelectedRelease(null)
    setEditing(release)
    setFormOpen(true)
  }

  const openCreate = () => {
    setEditing(null)
    setFormOpen(true)
  }

  const setSort = (key: SortKey) => {
    setPage(1)
    if (sortKey === key) setAscending((value) => !value)
    else {
      setSortKey(key)
      setAscending(true)
    }
  }

  const handleOpenTikTok = (url: string) => {
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  if (!canView) {
    return (
      <div className="dashboard-page">
        <h1>Truy cập bị hạn chế</h1>
        <p>Vai trò của bạn không có quyền xem trang này.</p>
      </div>
    )
  }
  return (
    <div className="dashboard-page">
      <PageHeader
        title="Quản lý phát hành TikTok"
        subtitle="Quản lý quá trình chuẩn bị và đăng tải bài hát lên TikTok sau khi PJ hoàn thành."
        actions={
          <>
            {canCreate && (
              <button className="button button-primary" onClick={openCreate} disabled={isLoading || isError}>
                <Play size={17} /> Tạo phát hành mới
              </button>
            )}
          </>
        }
      />

      <section className="data-card">
        <div className="stat-grid">
          <div className="stat-card">
            <div className="stat-icon stat-violet">
              <Music2 size={20} />
            </div>
            <span className="stat-label">Tổng bài chờ phát hành</span>
            <strong>{pendingCount}</strong>
          </div>
          <div className="stat-card">
            <div className="stat-icon stat-peach">
              <Video size={20} />
            </div>
            <span className="stat-label">Đang chuẩn bị video</span>
            <strong>{preparingCount}</strong>
          </div>
          <div className="stat-card">
            <div className="stat-icon stat-violet">
              <Play size={20} />
            </div>
            <span className="stat-label">Sẵn sàng đăng</span>
            <strong>{readyCount}</strong>
          </div>
          <div className="stat-card">
            <div className="stat-icon stat-green">
              <ExternalLink size={20} />
            </div>
            <span className="stat-label">Đã đăng TikTok</span>
            <strong>{publishedCount}</strong>
          </div>
          <div className="stat-card">
            <div className="stat-icon stat-peach">
              <Users size={20} />
            </div>
            <span className="stat-label">Chưa xử lý</span>
            <strong>{pendingCount + preparingCount}</strong>
          </div>
        </div>

        <div className="table-toolbar">
          <label className="toolbar-search">
            <Search size={17} />
            <input
              value={search}
              onChange={(event) => { setSearch(event.target.value); setPage(1) }}
              placeholder="Tìm tên bài hát hoặc thành viên"
              aria-label="Tìm kiếm phát hành TikTok"
            />
          </label>
          <div className="toolbar-filters">
            <label className="filter-control">
              <Filter size={15} />
              <select
                aria-label="Lọc theo trạng thái phát hành"
                value={statusFilter}
                onChange={(event) => { setStatusFilter(event.target.value as TikTokReleaseStatus | 'all'); setPage(1) }}
              >
                <option value="all">Tất cả trạng thái</option>
                <option value="pending">Chờ xử lý</option>
                <option value="preparing">Đang chuẩn bị video</option>
                <option value="ready">Sẵn sàng đăng</option>
                <option value="published">Đã đăng TikTok</option>
                <option value="cancelled">Không phát hành</option>
              </select>
            </label>
            <label className="filter-control">
              <Users size={15} />
              <select
                aria-label="Lọc theo thành viên"
                value={memberFilter}
                onChange={(event) => { setMemberFilter(event.target.value); setPage(1) }}
              >
                <option value="all">Tất cả thành viên</option>
                {artists.map((member) => (
                  <option value={member.id} key={member.id}>{member.stageName}</option>
                ))}
              </select>
            </label>
            <label className="filter-control filter-date">
              <CalendarDays size={15} />
              <input
                aria-label="Lọc theo tháng hoàn thành PJ"
                type="month"
                value={completedMonthFilter}
                onChange={(event) => { setCompletedMonthFilter(event.target.value); setPage(1) }}
              />
            </label>
            <label className="filter-control filter-date">
              <CalendarDays size={15} />
              <input
                aria-label="Lọc theo tháng đăng TikTok"
                type="month"
                value={publishedMonthFilter}
                onChange={(event) => { setPublishedMonthFilter(event.target.value); setPage(1) }}
              />
            </label>
          </div>
        </div>
        {isLoading || membersLoading ? (
          <div className="table-state">Đang tải danh sách phát hành TikTok…</div>
        ) : isError ? (
          <div className="table-state is-error">Không thể tải danh sách phát hành TikTok. Hãy làm mới trang để thử lại.</div>
        ) : (
          <>
            <div className="table-scroll">
              <table className="data-table tiktok-releases-table">
                <thead>
                  <tr>
                    <th>
                      <button
                        className="sort-button"
                        onClick={() => setSort('songName')}
                      >
                        Tên bài hát {sortKey === 'songName' && (ascending ? <ArrowUpWideNarrow size={13} /> : <ArrowDownWideNarrow size={13} />)}
                      </button>
                    </th>
                    <th>Thành viên tham gia</th>
                    <th>Ngày hoàn thành PJ</th>
                    <th>
                      <button
                        className="sort-button"
                        onClick={() => setSort('status')}
                      >
                        Trạng thái phát hành {sortKey === 'status' && (ascending ? <ArrowUpWideNarrow size={13} /> : <ArrowDownWideNarrow size={13} />)}
                      </button>
                    </th>
                    <th>Người phụ trách</th>
                    <th>
                      <button
                        className="sort-button"
                        onClick={() => setSort('publishedAt')}
                      >
                        Ngày đăng TikTok {sortKey === 'publishedAt' && (ascending ? <ArrowUpWideNarrow size={13} /> : <ArrowDownWideNarrow size={13} />)}
                      </button>
                    </th>
                    <th>Link TikTok</th>
                    <th><span className="sr-only">Thao tác</span></th>
                  </tr>
                </thead>
                <tbody>
                  {visibleReleases.map((release) => (
                    <ReleaseRow
                      key={release.id}
                      release={release}
                      members={artists}
                      onView={() => setSelectedRelease(release)}
                      onEdit={() => openEdit(release)}
                      onDelete={() => setDeleting(release.id)}
                      onOpenTikTok={handleOpenTikTok}
                      canEdit={canEdit}
                      canDelete={canDelete}
                    />
                  ))}
                  {!visibleReleases.length && (
                    <tr>
                      <td colSpan={8} className="table-state">
                        Không có bản ghi phát hành nào khớp với bộ lọc. Hãy thử mở rộng tìm kiếm.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="table-footer">
              <span>
                Hiển thị {filteredReleases.length ? (currentPage - 1) * pageSize + 1 : 0}–{Math.min(currentPage * pageSize, filteredReleases.length)} trên {filteredReleases.length} bản ghi
              </span>
              <div className="pagination">
                <button
                  aria-label="Trang trước"
                  disabled={currentPage <= 1}
                  onClick={() => setPage(currentPage - 1)}
                >
                  <ChevronLeft size={16} />
                </button>
                <span>Trang {currentPage}/{totalPages}</span>
                <button
                  aria-label="Trang sau"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage(currentPage + 1)}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </>
        )}
      </section>

{formOpen && (
  <TikTokReleaseFormModal
    projects={completedProjects}
    projectsLoading={projectsLoading}
    projectsError={projectsError}
    release={editing ? {
      id: editing.id,
      projectId: editing.projectId,
      songName: editing.songName,
      status: editing.status,
      assignedTo: editing.assignedTo,
      notes: editing.notes,
      tiktokUrl: editing.tiktokUrl,
      publishedAt: editing.publishedAt,
    } : null}
    busy={createMutation.isPending || updateMutation.isPending}
    onClose={() => {
      setFormOpen(false)
      setEditing(null)
    }}
    onSave={handleSave}
  />
)}
      {selectedRelease && (
        <TikTokReleaseDetailModal
          release={selectedRelease}
          members={artists}
          canEdit={canEdit}
          onClose={() => setSelectedRelease(null)}
          onEdit={() => openEdit(selectedRelease)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title="Xóa bản ghi phát hành TikTok?"
          message={`“${filteredReleases.find((r) => r.id === deleting)?.songName ?? ''}” sẽ bị xóa vĩnh viễn. Hành động này không thể hoàn tác.`}
          onCancel={() => setDeleting(null)}
          onConfirm={() => void handleDelete()}
          busy={deleteMutation.isPending}
        />
      )}
    </div>
  )
}
interface ReleaseRowProps {
  release: TikTokRelease
  members: Artist[]
  onView: () => void
  onEdit: () => void
  onDelete: () => void
  onOpenTikTok: (url: string) => void
  canEdit: boolean
  canDelete: boolean
}

function ReleaseRow({
  release,
  members,
  onView,
  onEdit,
  onDelete,
  onOpenTikTok,
  canEdit,
  canDelete,
}: ReleaseRowProps) {
  const participants = members.filter((member) => release.memberIds.includes(member.id))
  const shownMembers = participants.slice(0, 2)

  return (
    <tr>
      <td>
        <button className="song-cell" onClick={onView}>
          <span className="song-icon"><Music2 size={16} /></span>
          <span>
            <strong>{release.songName}</strong>
            <small>Cập nhật {format(parseISO(release.updatedAt), 'd MMM', { locale: vi })}</small>
          </span>
        </button>
      </td>
      <td>
        <div className="member-stack">
          <div className="avatar-stack">
            {shownMembers.map((member) => (
              <Avatar key={member.id} name={member.stageName} src={member.avatarUrl ?? member.accountAvatarUrl ?? undefined} size="sm" />
            ))}
            {participants.length > 2 && <span className="avatar-overflow">+{participants.length - 2}</span>}
          </div>
          <span>
            {shownMembers.map((member) => member.stageName).join(', ')}
            {participants.length > 2 ? ` +${participants.length - 2}` : ''}
          </span>
        </div>
      </td>
      <td>
        {release.completedAt ? format(parseISO(release.completedAt), 'd MMM yyyy', { locale: vi }) : '—'}
      </td>
      <td>
        <span className={`status-badge ${STATUS_COLOR[release.status]}`}>
          {STATUS_LABEL[release.status]}
        </span>
      </td>
      <td>
        {release.assignedToName ? (
          <span>{release.assignedToName}</span>
        ) : (
          <span style={{ color: 'var(--muted)' }}>Chưa chỉ định</span>
        )}
      </td>
      <td>
        {release.publishedAt ? format(parseISO(release.publishedAt), 'd MMM yyyy', { locale: vi }) : '—'}
      </td>
      <td>
        {release.tiktokUrl ? (
          <button
            className="icon-button link-button"
            aria-label={`Mở TikTok ${release.songName}`}
            onClick={() => onOpenTikTok(release.tiktokUrl ?? '')}
          >
            <Link size={14} />
          </button>
        ) : (
          <span style={{ color: 'var(--muted)', fontSize: '9px' }}>{'—'}</span>
        )}
      </td>
      <td>
        <div className="row-actions">
          <button className="icon-button" aria-label={`Xem ${release.songName}`} onClick={onView}>
            <Eye size={16} />
          </button>
          {canEdit && (
            <button className="icon-button" aria-label={`Sửa ${release.songName}`} onClick={onEdit}>
              <Pencil size={15} />
            </button>
          )}
          {canDelete && (
            <button className="icon-button action-delete" aria-label={`Xóa ${release.songName}`} onClick={onDelete}>
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </td>
    </tr>
  )
}

export default TikTokReleasesPage