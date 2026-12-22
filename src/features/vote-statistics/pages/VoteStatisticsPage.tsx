
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { format, parseISO } from 'date-fns'
import { vi } from 'date-fns/locale'
import { CalendarDays, ChevronDown, ChevronRight, Music2, Pencil, Plus, Search, Share2, Trash2, Users, Vote } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import Avatar from '../../../components/shared/Avatar'
import ConfirmDialog from '../../../components/shared/ConfirmDialog'
import Modal from '../../../components/shared/Modal'
import PageHeader from '../../../components/shared/PageHeader'
import { hasPermission } from '../../../dashboard/permissions'
import type {
  VoteMonth,
  VoteMonthStatus,
  VoteSong,
  VoteSongStatus,
  VoteStatisticsArtist,
} from '../../../dashboard/types'
import { useAuth } from '../../../dashboard/useAuth'
import { publishVoteNotification } from '../../notifications/services/notification.service'
import { listArtists } from '../../artists/services/artist.service'
import {
  addVoteSongArtists,
  createVoteMonth,
  createVoteSong,
  createVoteSongsBatch,
  deleteVoteMonth,
  deleteVoteSong,
  listVoteStatistics,
  removeVoteSongArtist,
  updateVoteMonth,
  updateVoteSong,
  updateVoteSongArtist,
  type VoteSongInput,
} from '../services/vote-statistics.service'

interface MonthCardData {
  id: string
  key: string
  label: string
  month: VoteMonth
  totalVotes: number
  participatingArtists: number
  completedSongs: number
  ongoingSongs: number
}

const monthNames = [
  'Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4',
  'Tháng 5', 'Tháng 6', 'Tháng 7', 'Tháng 8',
  'Tháng 9', 'Tháng 10', 'Tháng 11', 'Tháng 12',
]

function formatDateTimeLocal(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (number: number) => String(number).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export type VoteMonthDisplayState = 'planning' | 'open' | 'expired' | 'closed'

export function getVoteMonthDisplayState(month: VoteMonth, now = new Date()): VoteMonthDisplayState {
  if (month.status === 'closed') return 'closed'
  if (month.status === 'open' && month.endAt) {
    const endTime = new Date(month.endAt).getTime()
    if (Number.isFinite(endTime) && endTime <= now.getTime()) return 'expired'
  }
  return month.status
}

function monthDisplayLabel(month: VoteMonth) {
  const state = getVoteMonthDisplayState(month)
  const labels: Record<VoteMonthDisplayState, string> = {
    planning: 'Đang lên kế hoạch',
    open: 'Đang mở',
    expired: 'Đã hết hạn',
    closed: 'Đã đóng',
  }
  return labels[state]
}

function formatVotePeriod(month: VoteMonth) {
  if (!month.startAt && !month.endAt) return 'Chưa đặt thời gian bình chọn'
  const formatTime = (value: string) => format(parseISO(value), 'dd/MM/yyyy HH:mm', { locale: vi })
  if (month.startAt && month.endAt) return `${formatTime(month.startAt)} – ${formatTime(month.endAt)}`
  if (month.startAt) return `Bắt đầu: ${formatTime(month.startAt)}`
  return `Kết thúc: ${formatTime(month.endAt as string)}`
}

async function shareVoteLink(monthKey: string, songId?: string) {
  const path = `/vote/${monthKey}${songId ? `/${songId}` : ''}`
  const url = new URL(path, window.location.origin).toString()
  if (navigator.share) {
    await navigator.share({ title: 'Bình chọn Hy Ngọc Các', url })
    return
  }
  await navigator.clipboard.writeText(url)
  toast.success('Đã sao chép liên kết bình chọn.')
}

function songStatusLabel(status: VoteSongStatus) {
  const labels: Record<VoteSongStatus, string> = {
    planning: 'Đang lên kế hoạch',
    voting: 'Đang bình chọn',
    completed: 'Đã hoàn thành',
    cancelled: 'Đã hủy',
  }
  return labels[status] ?? status
}

function VoteStatisticsPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const { monthKey, songId } = useParams()
  const canCreate = hasPermission(user, 'vote_statistics', 'create')
  const canEdit = hasPermission(user, 'vote_statistics', 'edit')
  const canDelete = hasPermission(user, 'vote_statistics', 'delete')

  const { data: voteMonths = [], isLoading, isError, error } = useQuery({
    queryKey: ['vote-statistics'],
    queryFn: listVoteStatistics,
  })

  const [search, setSearch] = useState('')
  const [yearFilter, setYearFilter] = useState('all')
  const [monthForm, setMonthForm] = useState<VoteMonth | 'new' | null>(null)
  const [deletingMonth, setDeletingMonth] = useState<VoteMonth | null>(null)
  const [songForm, setSongForm] = useState<{ month: VoteMonth; song?: VoteSong } | null>(null)
  const [deletingSong, setDeletingSong] = useState<VoteSong | null>(null)
  const [addingArtists, setAddingArtists] = useState<VoteSong | null>(null)
  const [editingParticipation, setEditingParticipation] = useState<VoteStatisticsArtist | null>(null)
  const [removingParticipation, setRemovingParticipation] = useState<VoteStatisticsArtist | null>(null)

  const cards = useMemo(() => buildMonthCards(voteMonths), [voteMonths])
  const years = useMemo(
    () => [...new Set(cards.map((card) => String(card.month.year)))].sort().reverse(),
    [cards],
  )

  const visibleCards = useMemo(() => {
    const query = search.trim().toLowerCase()
    return cards.filter((card) =>
      (yearFilter === 'all' || String(card.month.year) === yearFilter)
      && (!query || card.label.toLowerCase().includes(query) || card.key.includes(query)),
    )
  }, [cards, search, yearFilter])

  const selectedCard = monthKey ? cards.find((card) => card.key === monthKey) : null
  const selectedSong = selectedCard?.month.songs.find((song) => song.id === songId) ?? null

  const totalSongs = voteMonths.reduce((sum, month) => sum + month.songs.length, 0)
  const totalVotes = voteMonths.reduce((sum, month) =>
    sum + month.songs.reduce((monthSum, song) => monthSum + song.voteCount, 0), 0)
  const totalArtists = new Set(voteMonths.flatMap((month) =>
    month.songs.flatMap((song) => song.artists.map((artist) => artist.id)))).size

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ['vote-statistics'] })
  }

  const monthMutation = useMutation({
    mutationFn: async (input: {
      id?: string
      month: number
      year: number
      description: string
      status: VoteMonthStatus
      startAt: string | null
      endAt: string | null
      showPublicResults: boolean
    }) => input.id
      ? updateVoteMonth(input.id, input)
      : createVoteMonth(input),
    onSuccess: async () => {
      await invalidate()
      setMonthForm(null)
      toast.success('Đã lưu tháng bình chọn thành công.')
    },
    onError: (mutationError) => toast.error(
      mutationError instanceof Error ? mutationError.message : 'Không thể lưu tháng bình chọn.',
    ),
  })

  const deleteMonthMutation = useMutation({
    mutationFn: ({ id, confirm }: { id: string; confirm: boolean }) => deleteVoteMonth(id, confirm),
    onSuccess: async () => {
      await invalidate()
      setDeletingMonth(null)
      navigate('/dashboard/vote-statistics', { replace: true })
      toast.success('Đã xóa tháng bình chọn.')
    },
    onError: (mutationError) => toast.error(
      mutationError instanceof Error ? mutationError.message : 'Không thể xóa tháng bình chọn.',
    ),
  })

  const songMutation = useMutation({
    mutationFn: async (input: {
      id?: string
      monthId: string
      title: string
      originalTitle: string
      coverUrl: string
      songUrl: string
      originalArtist: string
      voteDate: string
      status: VoteSongStatus
      notes: string
      artistIds: string[]
    }) => {
      const songId = input.id
        ? await updateVoteSong(input.id, input)
        : await createVoteSong(input)
      if (input.status !== 'voting') return { publication: null, notificationError: null }

      try {
        return { publication: await publishVoteNotification(songId), notificationError: null }
      } catch (error) {
        return {
          publication: null,
          notificationError: error instanceof Error ? error.message : 'Không thể gửi thông báo.',
        }
      }
    },
    onSuccess: async (result) => {
      await invalidate()
      setSongForm(null)
      toast.success('Đã lưu bài hát thành công.')
      if (result.notificationError) {
        toast.error(`Bài đã được lưu nhưng chưa gửi được thông báo: ${result.notificationError}`)
      } else if (result.publication?.skipped) {
        toast.error('Bài đã được lưu nhưng kỳ bình chọn chưa mở nên chưa gửi thông báo.')
      } else if (result.publication?.pushError) {
        toast.error(`Đã lưu thông báo trong ứng dụng nhưng không gửi được push: ${result.publication.pushError}`)
      } else if (result.publication?.pushFailed) {
        toast.error(
          `Đã lưu thông báo trong ứng dụng nhưng ${result.publication.pushFailed} thiết bị không nhận được push.`,
        )
      }
    },
    onError: (mutationError) => toast.error(
      mutationError instanceof Error ? mutationError.message : 'Không thể lưu bài hát.',
    ),
  })

  const batchSongMutation = useMutation({
    mutationFn: async (input: {
      monthId: string
      songs: Omit<VoteSongInput, 'monthId'>[]
    }) => {
      const songs = await createVoteSongsBatch(input)
      const publishedSongs = songs.filter((song) => song.status === 'voting')
      const notificationResults: PromiseSettledResult<Awaited<ReturnType<typeof publishVoteNotification>>>[] = []
      for (let index = 0; index < publishedSongs.length; index += 5) {
        notificationResults.push(...await Promise.allSettled(
          publishedSongs.slice(index, index + 5).map((song) => publishVoteNotification(song.id)),
        ))
      }
      const fulfilledResults = notificationResults.flatMap((result) =>
        result.status === 'fulfilled' ? [result.value] : [])
      return {
        createdCount: songs.length,
        notificationFailures: notificationResults.filter((result) => result.status === 'rejected').length,
        skippedNotifications: fulfilledResults.filter((result) => result.skipped).length,
        pushFailures: fulfilledResults.reduce((total, result) => total + result.pushFailed, 0),
        pushError: fulfilledResults.find((result) => result.pushError)?.pushError,
      }
    },
    onSuccess: async (result) => {
      await invalidate()
      setSongForm(null)
      toast.success(`Đã thêm ${result.createdCount} bài hát.`)
      if (result.notificationFailures) {
        toast.error(`Đã thêm bài hát nhưng chưa gửi được thông báo cho ${result.notificationFailures} bài.`)
      } else if (result.skippedNotifications) {
        toast.error(`${result.skippedNotifications} bài chưa gửi thông báo vì kỳ bình chọn chưa mở.`)
      } else if (result.pushError) {
        toast.error(`Đã lưu thông báo trong ứng dụng nhưng không gửi được push: ${result.pushError}`)
      } else if (result.pushFailures) {
        toast.error(`Đã lưu thông báo trong ứng dụng nhưng ${result.pushFailures} thiết bị không nhận được push.`)
      }
    },
    onError: (mutationError) => toast.error(
      mutationError instanceof Error ? mutationError.message : 'Không thể thêm các bài hát.',
    ),
  })

  const deleteSongMutation = useMutation({
    mutationFn: (id: string) => deleteVoteSong(id),
    onSuccess: async () => {
      await invalidate()
      setDeletingSong(null)
      if (selectedCard) navigate(`/dashboard/vote-statistics/${selectedCard.key}`)
      toast.success('Đã xóa bài hát.')
    },
    onError: (mutationError) => toast.error(
      mutationError instanceof Error ? mutationError.message : 'Không thể xóa bài hát.',
    ),
  })

  const participationMutation = useMutation({
    mutationFn: async (input:
      | { type: 'add'; songId: string; artistIds: string[]; role: string; status: string }
      | { type: 'edit'; id: string; role: string; status: string }
      | { type: 'remove'; id: string }
    ) => {
      if (input.type === 'add') {
        return addVoteSongArtists(input.songId, input.artistIds, input.role, input.status)
      }
      if (input.type === 'edit') {
        return updateVoteSongArtist(input.id, input.role, input.status)
      }
      return removeVoteSongArtist(input.id)
    },
    onSuccess: async () => {
      await invalidate()
      setAddingArtists(null)
      setEditingParticipation(null)
      setRemovingParticipation(null)
      toast.success('Đã cập nhật danh sách nghệ sĩ tham gia.')
    },
    onError: (mutationError) => toast.error(
      mutationError instanceof Error ? mutationError.message : 'Không thể cập nhật nghệ sĩ tham gia.',
    ),
  })

  return (
    <div className="dashboard-page">
      <PageHeader
        title="Thống kê bình chọn"
        subtitle="Theo dõi lượt bình chọn, bài hát và nghệ sĩ tham gia hằng tháng tại Hy Ngọc Các."
        actions={canCreate ? (
          <button type="button" className="button button-primary" onClick={() => setMonthForm('new')}>
            <Plus size={17} /> Thêm tháng
          </button>
        ) : undefined}
      />

      <div className="vote-summary-grid">
        <SummaryCard icon={<Music2 size={18} />} label="Tổng số bài hát" value={totalSongs} />
        <SummaryCard icon={<Vote size={18} />} label="Tổng lượt bình chọn" value={totalVotes} />
        <SummaryCard icon={<Users size={18} />} label="Nghệ sĩ tham gia" value={totalArtists} />
        <SummaryCard icon={<CalendarDays size={18} />} label="Số tháng" value={voteMonths.length} />
      </div>

      {isLoading ? (
        <div className="data-card vote-state">Đang tải dữ liệu bình chọn…</div>
      ) : isError ? (
        <div className="data-card vote-state is-error">
          {error instanceof Error ? error.message : 'Không thể tải dữ liệu bình chọn. Vui lòng tải lại trang.'}
        </div>
      ) : (
        <>
          {selectedCard ? (
            selectedSong ? (
              <SongDetail
                month={selectedCard}
                song={selectedSong}
                canCreate={canCreate}
                canEdit={canEdit}
                canDelete={canDelete}
                onBack={() => navigate(`/dashboard/vote-statistics/${selectedCard.key}`)}
                onOverview={() => navigate('/dashboard/vote-statistics')}
                onEditSong={() => setSongForm({ month: selectedCard.month, song: selectedSong })}
                onDeleteSong={() => setDeletingSong(selectedSong)}
                onAddArtist={() => setAddingArtists(selectedSong)}
                onEditArtist={(artist) => setEditingParticipation(artist)}
                onRemoveArtist={(artist) => setRemovingParticipation(artist)}
              />
            ) : (
              <MonthDetail
                month={selectedCard}
                canCreate={canCreate}
                canEdit={canEdit}
                canDelete={canDelete}
                onBack={() => navigate('/dashboard/vote-statistics')}
                onEditMonth={() => setMonthForm(selectedCard.month)}
                onDeleteMonth={() => setDeletingMonth(selectedCard.month)}
                onAddSong={() => setSongForm({ month: selectedCard.month })}
                onSongClick={(song) => navigate(`/dashboard/vote-statistics/${selectedCard.key}/${song.id}`)}
                onEditSong={(song) => setSongForm({ month: selectedCard.month, song })}
                onDeleteSong={(song) => setDeletingSong(song)}
              />
            )
          ) : (
            <section className="data-card vote-overview">
              <div className="table-toolbar">
                <label className="toolbar-search">
                  <Search size={17} />
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Tìm kiếm tháng hoặc năm"
                    aria-label="Tìm kiếm tháng bình chọn"
                  />
                </label>
                <div className="toolbar-filters">
                  <label className="filter-control">
                    <CalendarDays size={15} />
                    <select
                      aria-label="Lọc theo năm"
                      value={yearFilter}
                      onChange={(event) => setYearFilter(event.target.value)}
                    >
                      <option value="all">Tất cả các năm</option>
                      {years.map((year) => <option value={year} key={year}>{year}</option>)}
                    </select>
                  </label>
                </div>
              </div>

              {visibleCards.length === 0 ? (
                <div className="vote-state">Không tìm thấy dữ liệu bình chọn theo tháng.</div>
              ) : (
                <div className="vote-month-grid">
                  {visibleCards.map((card) => (
                    <article
                      className={`vote-month-card vote-month-${getVoteMonthDisplayState(card.month)}`}
                      key={card.id}
                    >
                      <button
                        type="button"
                        className="vote-month-open"
                        onClick={() => navigate(`/dashboard/vote-statistics/${card.key}`)}
                      >
                        <div className="vote-month-heading">
                          <div>
                            <span className={`vote-month-state state-${getVoteMonthDisplayState(card.month)}`}>
                              {monthDisplayLabel(card.month)}
                            </span>
                            <strong>{card.label}</strong>
                          </div>
                          <ChevronRight size={18} />
                        </div>
                        <div className="vote-month-period">
                          <CalendarDays size={14} />
                          <span>{formatVotePeriod(card.month)}</span>
                        </div>
                        <div className="vote-month-stats">
                          <Stat label="Bài hát" value={card.month.songs.length} />
                          <Stat label="Lượt bình chọn" value={card.totalVotes} />
                          <Stat label="Nghệ sĩ" value={card.participatingArtists} />
                          <Stat label="Đã hoàn thành" value={card.completedSongs} />
                          <Stat label="Đang thực hiện" value={card.ongoingSongs} />
                        </div>
                      </button>

                      {(canEdit || canDelete) && (
                        <div className="row-actions vote-card-actions">
                          {canEdit && (
                            <button
                              type="button"
                              className="icon-button"
                              aria-label={`Chỉnh sửa ${card.label}`}
                              onClick={() => setMonthForm(card.month)}
                            >
                              <Pencil size={15} />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              className="icon-button action-delete"
                              aria-label={`Xóa ${card.label}`}
                              onClick={() => setDeletingMonth(card.month)}
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}

      {monthForm && (
        <MonthFormModal
          month={monthForm === 'new' ? null : monthForm}
          busy={monthMutation.isPending}
          onClose={() => setMonthForm(null)}
          onSave={(input) => monthMutation.mutate({
            ...input,
            id: monthForm === 'new' ? undefined : monthForm.id,
          })}
        />
      )}

      {deletingMonth && (
        <ConfirmDialog
          title={`Xóa ${formatMonth(deletingMonth.month, deletingMonth.year)}?`}
          message={deletingMonth.songs.length
            ? `Tháng này hiện có ${deletingMonth.songs.length} bài hát. Khi xóa, toàn bộ bài hát, thông tin nghệ sĩ tham gia và dữ liệu bình chọn liên quan cũng sẽ bị xóa vĩnh viễn.`
            : 'Tháng bình chọn này sẽ bị xóa vĩnh viễn.'}
          confirmLabel="Xóa tháng"
          busy={deleteMonthMutation.isPending}
          onCancel={() => setDeletingMonth(null)}
          onConfirm={() => deleteMonthMutation.mutate({
            id: deletingMonth.id,
            confirm: deletingMonth.songs.length > 0,
          })}
        />
      )}

      {songForm && (songForm.song ? (
        <SongFormModal
          month={songForm.month}
          song={songForm.song}
          busy={songMutation.isPending}
          onClose={() => setSongForm(null)}
          onSave={(input) => songMutation.mutate({ ...input, id: songForm.song?.id })}
        />
      ) : (
        <BulkSongFormModal
          month={songForm.month}
          busy={batchSongMutation.isPending}
          onClose={() => setSongForm(null)}
          onSave={(songs) => batchSongMutation.mutate({ monthId: songForm.month.id, songs })}
        />
      ))}

      {deletingSong && (
        <ConfirmDialog
          title={`Xóa bài hát ${deletingSong.title}?`}
          message="Bài hát, danh sách nghệ sĩ tham gia và toàn bộ dữ liệu bình chọn liên quan sẽ bị xóa vĩnh viễn."
          confirmLabel="Xóa bài hát"
          busy={deleteSongMutation.isPending}
          onCancel={() => setDeletingSong(null)}
          onConfirm={() => deleteSongMutation.mutate(deletingSong.id)}
        />
      )}

      {addingArtists && (
        <AddArtistsModal
          song={addingArtists}
          busy={participationMutation.isPending}
          onClose={() => setAddingArtists(null)}
          onSave={(artistIds) =>
            participationMutation.mutate({
              type: 'add',
              songId: addingArtists.id,
              artistIds,
              role: '',
              status: '',
            })}
        />
      )}

      {editingParticipation && (
        <ParticipationFormModal
          artist={editingParticipation}
          busy={participationMutation.isPending}
          onClose={() => setEditingParticipation(null)}
          onSave={(role, status) => editingParticipation.participationId &&
            participationMutation.mutate({
              type: 'edit',
              id: editingParticipation.participationId,
              role,
              status,
            })}
        />
      )}

      {removingParticipation && (
        <ConfirmDialog
          title={`Xóa ${removingParticipation.stageName} khỏi bài hát?`}
          message="Nghệ sĩ chỉ bị xóa khỏi danh sách tham gia bài hát này. Hồ sơ nghệ sĩ hiện có sẽ không bị xóa."
          confirmLabel="Xóa nghệ sĩ"
          busy={participationMutation.isPending}
          onCancel={() => setRemovingParticipation(null)}
          onConfirm={() => removingParticipation.participationId &&
            participationMutation.mutate({
              type: 'remove',
              id: removingParticipation.participationId,
            })}
        />
      )}
    </div>
  )
}

function SummaryCard({ icon, label, value }: { icon: ReactNode; label: string; value: number }) {
  return (
    <div className="vote-summary-card">
      <span className="vote-summary-icon">{icon}</span>
      <div><strong>{value}</strong><span>{label}</span></div>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="vote-stat">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  )
}

function MonthDetail({
  month,
  canCreate,
  canEdit,
  canDelete,
  onBack,
  onEditMonth,
  onDeleteMonth,
  onAddSong,
  onSongClick,
  onEditSong,
  onDeleteSong,
}: {
  month: MonthCardData
  canCreate: boolean
  canEdit: boolean
  canDelete: boolean
  onBack: () => void
  onEditMonth: () => void
  onDeleteMonth: () => void
  onAddSong: () => void
  onSongClick: (song: VoteSong) => void
  onEditSong: (song: VoteSong) => void
  onDeleteSong: (song: VoteSong) => void
}) {
  const [songSearch, setSongSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | VoteSongStatus>('all')

  const visibleSongs = month.month.songs
    .filter((song) => statusFilter === 'all' || song.status === statusFilter)
    .filter((song) => song.title.toLowerCase().includes(songSearch.trim().toLowerCase()))
    .sort((a, b) => a.title.localeCompare(b.title))

  return (
    <section className="data-card vote-detail-card">
      <div className="vote-breadcrumb">
        <button type="button" onClick={onBack}>Thống kê bình chọn</button>
        <span>/</span><strong>{month.label}</strong>
      </div>

      <div className="vote-detail-heading">
        <div>
          <span className={`vote-month-state state-${getVoteMonthDisplayState(month.month)}`}>
            {monthDisplayLabel(month.month)}
          </span>
          <h2>{month.label}</h2>
          <div className="vote-detail-period">
            <CalendarDays size={14} />
            <span>{formatVotePeriod(month.month)}</span>
          </div>
        </div>
        <div className="vote-detail-actions">
          <button
            type="button"
            className="button button-outline"
            onClick={() => void shareVoteLink(month.key).catch(() => toast.error('Không thể chia sẻ liên kết bình chọn.'))}
          >
            <Share2 size={15} /> Chia sẻ liên kết
          </button>
          {canEdit && (
            <button type="button" className="button button-outline" onClick={onEditMonth}>
              <Pencil size={15} /> Chỉnh sửa tháng
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              className="icon-button action-delete"
              aria-label="Xóa tháng"
              onClick={onDeleteMonth}
            >
              <Trash2 size={15} />
            </button>
          )}
          {canCreate && (
            <button type="button" className="button button-primary" onClick={onAddSong}>
              <Plus size={15} /> Thêm bài hát
            </button>
          )}
        </div>
      </div>

      <div className="vote-detail-stats">
        <Stat label="Bài hát" value={month.month.songs.length} />
        <Stat label="Lượt bình chọn" value={month.totalVotes} />
        <Stat label="Nghệ sĩ" value={month.participatingArtists} />
        <Stat label="Đã hoàn thành" value={month.completedSongs} />
      </div>

      <div className="table-toolbar vote-song-toolbar">
        <label className="toolbar-search">
          <Search size={17} />
          <input
            value={songSearch}
            onChange={(event) => setSongSearch(event.target.value)}
            placeholder="Tìm kiếm bài hát"
          />
        </label>
        <label className="filter-control">
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as 'all' | VoteSongStatus)}
          >
            <option value="all">Tất cả trạng thái</option>
            <option value="planning">Đang lên kế hoạch</option>
            <option value="voting">Đang bình chọn</option>
            <option value="completed">Đã hoàn thành</option>
            <option value="cancelled">Đã hủy</option>
          </select>
        </label>
      </div>

      <div className="table-scroll">
        <table className="data-table vote-table">
          <thead>
            <tr>
              <th>Bài hát</th>
              <th>Lượt bình chọn</th>
              <th>Nghệ sĩ</th>
              <th>Trạng thái</th>
              <th><span className="sr-only">Thao tác</span></th>
            </tr>
          </thead>
          <tbody>
            {visibleSongs.map((song) => (
              <tr key={song.id}>
                <td onClick={() => onSongClick(song)}>
                  <strong>{song.title}</strong>
                  <span className="vote-cell-date">
                    {song.voteDate
                      ? format(parseISO(song.voteDate), 'dd/MM/yyyy', { locale: vi })
                      : 'Chưa có ngày bình chọn'}
                  </span>
                </td>
                <td>{song.voteCount}</td>
                <td>
                  <VotedArtistPreview song={song} />
                </td>
                <td>
                  <span className={`status-badge status-${song.status}`}>
                    {songStatusLabel(song.status)}
                  </span>
                </td>
                <td>
                  <div className="row-actions">
                    {canEdit && (
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Chỉnh sửa ${song.title}`}
                        onClick={() => onEditSong(song)}
                      >
                        <Pencil size={15} />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        className="icon-button action-delete"
                        aria-label={`Xóa ${song.title}`}
                        onClick={() => onDeleteSong(song)}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Xem ${song.title}`}
                      onClick={() => onSongClick(song)}
                    >
                      <ChevronRight size={15} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!visibleSongs.length && (
        <div className="vote-state">Không có bài hát nào phù hợp với bộ lọc hiện tại.</div>
      )}
    </section>
  )
}

function SongDetail({
  month,
  song,
  canCreate,
  canEdit,
  canDelete,
  onBack,
  onOverview,
  onEditSong,
  onDeleteSong,
  onAddArtist,
  onEditArtist,
  onRemoveArtist,
}: {
  month: MonthCardData
  song: VoteSong
  canCreate: boolean
  canEdit: boolean
  canDelete: boolean
  onBack: () => void
  onOverview: () => void
  onEditSong: () => void
  onDeleteSong: () => void
  onAddArtist: () => void
  onEditArtist: (artist: VoteStatisticsArtist) => void
  onRemoveArtist: (artist: VoteStatisticsArtist) => void
}) {
  const mappedVoters = song.voters.filter((voter) => voter.artistStageName)
  return (
    <section className="data-card vote-detail-card">
      <div className="vote-breadcrumb">
        <button type="button" onClick={onOverview}>Thống kê bình chọn</button>
        <span>/</span>
        <button type="button" onClick={onBack}>{month.label}</button>
        <span>/</span>
        <strong>{song.title}</strong>
      </div>

      <div className="vote-song-header">
        {song.coverUrl
          ? <img className="vote-song-cover-image" src={song.coverUrl} alt="" />
          : <div className="vote-song-cover"><Music2 size={30} /></div>}

        <div>
          <span>Chi tiết bài hát</span>
          <h2>{song.title}</h2>
          <div className="vote-song-meta">
            <span>{month.label}</span>
            <span>{song.voteCount} lượt bình chọn</span>
            <span>{song.artists.length} nghệ sĩ</span>
            <span className={`status-badge status-${song.status}`}>
              {songStatusLabel(song.status)}
            </span>
          </div>
          {song.originalArtist && <p>Nghệ sĩ gốc: {song.originalArtist}</p>}
          {song.voteDate && (
            <p>Ngày bình chọn: {format(parseISO(song.voteDate), 'dd/MM/yyyy', { locale: vi })}</p>
          )}
          {song.songUrl && (
            <a href={song.songUrl} target="_blank" rel="noreferrer">Mở bài hát</a>
          )}
        </div>

        <div className="vote-song-actions">
          {canEdit && (
            <button type="button" className="button button-outline" onClick={onEditSong}>
              <Pencil size={15} /> Chỉnh sửa
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              className="icon-button action-delete"
              aria-label="Xóa bài hát"
              onClick={onDeleteSong}
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </div>

      <div className="vote-artist-section">
        <div className="vote-section-heading">
          <h3>Nghệ sĩ tham gia</h3>
          <span>{song.artists.length}</span>
          {canCreate && (
            <button
              type="button"
              className="button button-primary vote-add-artist"
              onClick={onAddArtist}
            >
              <Plus size={15} /> Thêm nghệ sĩ
            </button>
          )}
        </div>

        {song.artists.length === 0 ? (
          <div className="vote-state">Chưa có nghệ sĩ nào tham gia bài hát này.</div>
        ) : (
          <div className="vote-artist-grid">
            {song.artists.map((artist) => (
              <div className="vote-artist-card" key={artist.id}>
                <Avatar
                  name={artist.stageName}
                  src={artist.avatarUrl ?? undefined}
                  size="md"
                />
                <div className="vote-artist-copy">
                  <strong>{artist.stageName}</strong>
                  {artist.accountStageName && <span>Tài khoản: {artist.accountStageName}</span>}
                  {artist.participationRole && <span>Vai trò: {artist.participationRole}</span>}
                  {artist.participationStatus && <span>Trạng thái: {artist.participationStatus}</span>}
                  {!artist.participationRole && !artist.participationStatus && (
                    <span>{artist.status === 'active' ? 'Nghệ sĩ đang hoạt động' : 'Nghệ sĩ không hoạt động'}</span>
                  )}
                </div>

                {(canEdit || canDelete) && (
                  <div className="row-actions">
                    {canEdit && (
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Chỉnh sửa thông tin tham gia của ${artist.stageName}`}
                        onClick={() => onEditArtist(artist)}
                      >
                        <Pencil size={14} />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        className="icon-button action-delete"
                        aria-label={`Xóa ${artist.stageName} khỏi bài hát`}
                        onClick={() => onRemoveArtist(artist)}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="vote-artist-section">
        <div className="vote-section-heading">
          <h3>Nghệ sĩ đã bình chọn</h3>
          <span>{mappedVoters.length}</span>
        </div>

        {mappedVoters.length === 0 ? (
          <div className="vote-state">Chưa có nghệ sĩ được liên kết nào bình chọn bài hát này.</div>
        ) : (
          <div className="vote-voted-artists-list">
            {mappedVoters.map((voter) => (
              <div className="vote-voted-artist-row" key={voter.id}>
                <Avatar
                  name={voter.artistStageName ?? ''}
                  src={voter.avatarUrl ?? undefined}
                  size="sm"
                />
                <div className="vote-voted-artist-copy">
                  <strong>{voter.artistStageName}</strong>
                  <small>{voter.voteSource === 'manager' ? 'Quản lý ghi nhận thay' : 'Tự bình chọn'}</small>
                </div>
                <time dateTime={voter.votedAt}>
                  {format(parseISO(voter.votedAt), 'dd/MM/yyyy HH:mm', { locale: vi })}
                </time>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

function VotedArtistPreview({ song }: { song: VoteSong }) {
  const mappedVoters = song.voters.filter((voter) => voter.artistStageName)
  const unlinkedCount = song.voters.length - mappedVoters.length

  if (mappedVoters.length === 0) {
    return <span className="vote-voters-empty">{song.voters.length ? 'Chưa gán nghệ sĩ' : 'Chưa có'}</span>
  }

  const shownVoters = mappedVoters.slice(0, 2)

  return (
    <div className="member-stack">
      <div className="avatar-stack">
        {shownVoters.map((voter) => (
          <Avatar
            key={voter.id}
            name={voter.artistStageName ?? ''}
            src={voter.avatarUrl ?? undefined}
            size="sm"
            title={voter.artistStageName ?? ''}
          />
        ))}
        {mappedVoters.length > 2 && <span className="avatar-overflow">+{mappedVoters.length - 2}</span>}
      </div>
      <span>
        {shownVoters.map((voter) => voter.artistStageName).join(', ')}
        {mappedVoters.length > 2 ? ` +${mappedVoters.length - 2}` : ''}
      </span>
      {unlinkedCount > 0 && (
        <span className="vote-voters-empty" title="Phiếu từ tài khoản chưa gán nghệ sĩ">
          +{unlinkedCount} chưa gán
        </span>
      )}
    </div>
  )
}

function MonthFormModal({
  month,
  busy,
  onClose,
  onSave,
}: {
  month: VoteMonth | null
  busy: boolean
  onClose: () => void
  onSave: (input: {
    month: number
    year: number
    description: string
    status: VoteMonthStatus
    startAt: string | null
    endAt: string | null
    showPublicResults: boolean
  }) => void
}) {
  const [monthNumber, setMonthNumber] = useState(month?.month ?? new Date().getMonth() + 1)
  const [year, setYear] = useState(month?.year ?? new Date().getFullYear())
  const [description, setDescription] = useState(month?.description ?? '')
  const [status, setStatus] = useState<VoteMonthStatus>(month?.status ?? 'open')
  const [startAt, setStartAt] = useState(month?.startAt ? formatDateTimeLocal(month.startAt) : '')
  const [endAt, setEndAt] = useState(month?.endAt ? formatDateTimeLocal(month.endAt) : '')
  const [showPublicResults, setShowPublicResults] = useState(month?.showPublicResults ?? true)

  return (
    <Modal
      title={month ? 'Chỉnh sửa tháng' : 'Thêm tháng mới'}
      description="Tạo kỳ bình chọn cho một tháng."
      onClose={onClose}
    >
      <form
        className="modal-form"
        onSubmit={(event) => {
          event.preventDefault()
          if (startAt && endAt && new Date(endAt).getTime() < new Date(startAt).getTime()) {
            toast.error('Thời gian kết thúc phải sau thời gian bắt đầu.')
            return
          }
          onSave({
            month: monthNumber,
            year,
            description,
            status,
            startAt: startAt ? new Date(startAt).toISOString() : null,
            endAt: endAt ? new Date(endAt).toISOString() : null,
            showPublicResults,
          })
        }}
      >
        <div className="form-grid-two">
          <label className="form-field">
            <span>Tháng</span>
            <select
              className="field-control"
              value={monthNumber}
              onChange={(event) => setMonthNumber(Number(event.target.value))}
            >
              {monthNames.map((name, index) => (
                <option value={index + 1} key={name}>{name}</option>
              ))}
            </select>
          </label>

          <label className="form-field">
            <span>Năm</span>
            <input
              className="field-control"
              type="number"
              min="2000"
              max="2100"
              value={year}
              onChange={(event) => setYear(Number(event.target.value))}
              required
            />
          </label>
        </div>

        <label className="form-field">
          <span>Mô tả (không bắt buộc)</span>
          <textarea
            className="field-control"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={500}
          />
        </label>

        <label className="form-field">
          <span>Trạng thái</span>
          <select
            className="field-control"
            value={status}
            onChange={(event) => setStatus(event.target.value as VoteMonthStatus)}
          >
            <option value="planning">Đang lên kế hoạch</option>
            <option value="open">Đang mở</option>
            <option value="closed">Đã đóng</option>
          </select>
        </label>

        <div className="form-grid-two">
          <label className="form-field">
            <span>Bắt đầu bình chọn</span>
            <input
              className="field-control"
              type="datetime-local"
              value={startAt}
              onChange={(event) => setStartAt(event.target.value)}
            />
          </label>
          <label className="form-field">
            <span>Kết thúc bình chọn</span>
            <input
              className="field-control"
              type="datetime-local"
              value={endAt}
              onChange={(event) => setEndAt(event.target.value)}
            />
          </label>
        </div>

        <label className="remember-option">
          <input
            type="checkbox"
            checked={showPublicResults}
            onChange={(event) => setShowPublicResults(event.target.checked)}
          />
          <span className="custom-checkbox" aria-hidden="true" />
          <span>Hiển thị tổng lượt bình chọn công khai</span>
        </label>

        <div className="modal-actions">
          <button type="button" className="button button-outline" onClick={onClose} disabled={busy}>
            Hủy
          </button>
          <button type="submit" className="button button-primary" disabled={busy}>
            {busy ? 'Đang lưu…' : month ? 'Lưu thay đổi' : 'Tạo tháng'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

interface SongDraft extends Omit<VoteSongInput, 'monthId'> {
  draftId: string
  artistSearch: string
}

function createEmptySongDraft(): SongDraft {
  return {
    draftId: crypto.randomUUID(),
    title: '',
    originalTitle: '',
    coverUrl: '',
    songUrl: '',
    originalArtist: '',
    voteDate: format(new Date(), 'yyyy-MM-dd'),
    status: 'voting',
    notes: '',
    artistIds: [],
    artistSearch: '',
  }
}

function BulkSongFormModal({
  month,
  busy,
  onClose,
  onSave,
}: {
  month: VoteMonth
  busy: boolean
  onClose: () => void
  onSave: (songs: Omit<VoteSongInput, 'monthId'>[]) => void
}) {
  const [initialDraft] = useState<SongDraft>(createEmptySongDraft)
  const [drafts, setDrafts] = useState<SongDraft[]>(() => [initialDraft])
  const [expandedDraftIds, setExpandedDraftIds] = useState<string[]>([initialDraft.draftId])
  const { data: artists = [], isLoading: artistsLoading, isError: artistsError } = useQuery({
    queryKey: ['artists'],
    queryFn: listArtists,
  })

  const updateDraft = (draftId: string, changes: Partial<SongDraft>) => {
    setDrafts((current) => current.map((draft) =>
      draft.draftId === draftId ? { ...draft, ...changes } : draft))
  }

  const addDraft = () => {
    if (drafts.length >= 50) return
    const newDraft = createEmptySongDraft()
    setDrafts((current) => [...current, newDraft])
    setExpandedDraftIds([newDraft.draftId])
  }

  const removeDraft = (draftId: string) => {
    if (drafts.length <= 1) return
    const remaining = drafts.filter((draft) => draft.draftId !== draftId)
    setDrafts(remaining)
    setExpandedDraftIds((current) => {
      const stillExpanded = current.filter((id) => id !== draftId)
      return stillExpanded.length ? stillExpanded : [remaining[0].draftId]
    })
  }

  const toggleDraft = (draftId: string) => {
    setExpandedDraftIds((current) => current.includes(draftId)
      ? current.filter((id) => id !== draftId)
      : [...current, draftId])
  }

  return (
    <Modal
      title="Thêm nhiều bài hát"
      description={`Thêm bài hát vào ${formatMonth(month.month, month.year)}.`}
      onClose={onClose}
      size="lg"
      className="vote-song-modal"
    >
      <form
        className="modal-form"
        onSubmit={(event) => {
          event.preventDefault()
          const songs = drafts.map((draft) => ({
            title: draft.title,
            originalTitle: draft.originalTitle,
            coverUrl: draft.coverUrl,
            songUrl: draft.songUrl,
            originalArtist: draft.originalArtist,
            voteDate: draft.voteDate,
            status: draft.status,
            notes: draft.notes,
            artistIds: draft.artistIds,
          }))
          if (songs.some((draft) => !draft.title.trim())) {
            toast.error('Vui lòng nhập tên cho tất cả bài hát.')
            return
          }
          onSave(songs.map((draft) => ({ ...draft, title: draft.title.trim() })))
        }}
      >
        <p className="field-hint">
          Điền thông tin riêng cho từng bài. Có thể thêm tối đa 50 bài trong một lần lưu.
        </p>
        <div className="vote-song-batch-list">
          {drafts.map((draft, index) => {
            const searchTerm = draft.artistSearch.trim().toLowerCase()
            const visibleArtists = artists.filter((artist) =>
              `${artist.stageName} ${artist.facebookName ?? ''}`.toLowerCase().includes(searchTerm),
            )
            const expanded = expandedDraftIds.includes(draft.draftId)
            const fieldsId = `vote-song-fields-${draft.draftId}`
            return (
              <section className="vote-song-batch-card" key={draft.draftId}>
                <div className="vote-song-batch-heading">
                  <button
                    type="button"
                    className={`vote-song-batch-toggle${expanded ? ' is-expanded' : ''}`}
                    aria-expanded={expanded}
                    aria-controls={fieldsId}
                    onClick={() => toggleDraft(draft.draftId)}
                  >
                    <ChevronDown size={17} />
                    <span>
                      <strong>Bài {index + 1}</strong>
                      <small>{draft.title.trim() || 'Chưa nhập tên bài hát'}</small>
                    </span>
                  </button>
                  {drafts.length > 1 && (
                    <button
                      type="button"
                      className="button button-outline"
                      aria-label={`Xóa bài ${index + 1} khỏi danh sách`}
                      onClick={() => removeDraft(draft.draftId)}
                      disabled={busy}
                    >
                      <Trash2 size={15} /> Xóa bài
                    </button>
                  )}
                </div>

                <div className="vote-song-batch-fields" id={fieldsId} hidden={!expanded}>
                <div className="form-grid-two">
                  <label className="form-field">
                    <span>Tên bài hát</span>
                    <input
                      className="field-control"
                      value={draft.title}
                      onChange={(event) => updateDraft(draft.draftId, { title: event.target.value })}
                      required
                      maxLength={200}
                    />
                  </label>
                  <label className="form-field">
                    <span>Tên gốc (không bắt buộc)</span>
                    <input
                      className="field-control"
                      value={draft.originalTitle}
                      onChange={(event) => updateDraft(draft.draftId, { originalTitle: event.target.value })}
                      maxLength={200}
                    />
                  </label>
                </div>

                <div className="form-grid-two">
                  <label className="form-field">
                    <span>Nghệ sĩ gốc (không bắt buộc)</span>
                    <input
                      className="field-control"
                      value={draft.originalArtist}
                      onChange={(event) => updateDraft(draft.draftId, { originalArtist: event.target.value })}
                      maxLength={200}
                    />
                  </label>
                  <label className="form-field">
                    <span>Ngày bình chọn</span>
                    <input
                      className="field-control"
                      type="date"
                      value={draft.voteDate}
                      onChange={(event) => updateDraft(draft.draftId, { voteDate: event.target.value })}
                    />
                  </label>
                </div>

                <div className="form-grid-two">
                  <label className="form-field">
                    <span>Đường dẫn ảnh bìa (không bắt buộc)</span>
                    <input
                      className="field-control"
                      type="url"
                      value={draft.coverUrl}
                      onChange={(event) => updateDraft(draft.draftId, { coverUrl: event.target.value })}
                    />
                  </label>
                  <label className="form-field">
                    <span>Đường dẫn bài hát (không bắt buộc)</span>
                    <input
                      className="field-control"
                      type="url"
                      value={draft.songUrl}
                      onChange={(event) => updateDraft(draft.draftId, { songUrl: event.target.value })}
                    />
                  </label>
                </div>

                <label className="form-field">
                  <span>Trạng thái</span>
                  <select
                    className="field-control"
                    value={draft.status}
                    onChange={(event) => updateDraft(draft.draftId, { status: event.target.value as VoteSongStatus })}
                  >
                    <option value="planning">Đang lên kế hoạch</option>
                    <option value="voting">Đang bình chọn</option>
                    <option value="completed">Đã hoàn thành</option>
                    <option value="cancelled">Đã hủy</option>
                  </select>
                </label>

                <div className="form-field">
                  <span className="form-label">Nghệ sĩ tham gia</span>
                  <label className="toolbar-search vote-artist-picker-search">
                    <Search size={17} />
                    <input
                      value={draft.artistSearch}
                      onChange={(event) => updateDraft(draft.draftId, { artistSearch: event.target.value })}
                      placeholder="Tìm nghệ sĩ theo nghệ danh hoặc tên Facebook"
                    />
                  </label>
                  {artistsLoading ? (
                    <div className="vote-state">Đang tải danh sách nghệ sĩ…</div>
                  ) : artistsError ? (
                    <div className="vote-state is-error">Không thể tải danh sách nghệ sĩ.</div>
                  ) : (
                    <div className="vote-artist-picker">
                      {visibleArtists.map((artist) => (
                        <label className="vote-artist-picker-row" key={artist.id}>
                          <input
                            type="checkbox"
                            checked={draft.artistIds.includes(artist.id)}
                            onChange={(event) => updateDraft(draft.draftId, {
                              artistIds: event.target.checked
                                ? [...draft.artistIds, artist.id]
                                : draft.artistIds.filter((id) => id !== artist.id),
                            })}
                          />
                          <Avatar name={artist.stageName} src={artist.avatarUrl ?? undefined} size="sm" />
                          <span>
                            <strong>{artist.stageName}</strong>
                            <small>{artist.status === 'active' ? 'Đang hoạt động' : 'Không hoạt động'}</small>
                          </span>
                          <p>{artist.facebookName || 'Chưa cập nhật tên Facebook'}</p>
                        </label>
                      ))}
                      {!visibleArtists.length && (
                        <div className="vote-state">
                          {artists.length ? 'Không tìm thấy nghệ sĩ phù hợp.' : 'Chưa có nghệ sĩ nào.'}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <label className="form-field">
                  <span>Ghi chú (không bắt buộc)</span>
                  <textarea
                    className="field-control"
                    value={draft.notes}
                    onChange={(event) => updateDraft(draft.draftId, { notes: event.target.value })}
                    maxLength={1000}
                  />
                </label>
                </div>
              </section>
            )
          })}
        </div>

        <div className="vote-song-batch-actions">
          <button
            type="button"
            className="button button-outline"
            onClick={addDraft}
            disabled={busy || drafts.length >= 50}
          >
            <Plus size={16} /> Thêm bài nữa
          </button>
        </div>

        <div className="modal-actions">
          <button type="button" className="button button-outline" onClick={onClose} disabled={busy}>
            Hủy
          </button>
          <button type="submit" className="button button-primary" disabled={busy}>
            {busy ? 'Đang lưu…' : `Tạo ${drafts.length} bài hát`}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function SongFormModal({
  month,
  song,
  busy,
  onClose,
  onSave,
}: {
  month: VoteMonth
  song?: VoteSong
  busy: boolean
  onClose: () => void
  onSave: (input: {
    monthId: string
    title: string
    originalTitle: string
    coverUrl: string
    songUrl: string
    originalArtist: string
    voteDate: string
    status: VoteSongStatus
    notes: string
    artistIds: string[]
  }) => void
}) {
  const [title, setTitle] = useState(song?.title ?? '')
  const [originalTitle, setOriginalTitle] = useState(song?.originalTitle ?? '')
  const [coverUrl, setCoverUrl] = useState(song?.coverUrl ?? '')
  const [songUrl, setSongUrl] = useState(song?.songUrl ?? '')
  const [originalArtist, setOriginalArtist] = useState(song?.originalArtist ?? '')
  const [voteDate, setVoteDate] = useState(
    song?.voteDate
      ? format(parseISO(song.voteDate), 'yyyy-MM-dd')
      : format(new Date(), 'yyyy-MM-dd'),
  )
  const [status, setStatus] = useState<VoteSongStatus>(song?.status ?? 'voting')
  const [notes, setNotes] = useState(song?.notes ?? '')
  const [artistSearch, setArtistSearch] = useState('')
  const [artistIds, setArtistIds] = useState<string[]>([])

  const { data: artists = [], isLoading: artistsLoading, isError: artistsError } = useQuery({
    queryKey: ['artists'],
    queryFn: listArtists,
  })

  const existingArtistIds = new Set(song?.artists.map((artist) => artist.id) ?? [])
  const artistSearchTerm = artistSearch.trim().toLowerCase()
  const visibleArtists = artists.filter((artist) =>
    `${artist.stageName} ${artist.facebookName ?? ''}`.toLowerCase().includes(artistSearchTerm),
  )

  return (
    <Modal
      title={song ? 'Chỉnh sửa bài hát' : 'Thêm bài hát'}
      description={`Thêm bài hát vào ${formatMonth(month.month, month.year)}.`}
      onClose={onClose}
      size="lg"
      className="vote-song-modal"
    >
      <form
        className="modal-form"
        onSubmit={(event) => {
          event.preventDefault()
          onSave({
            monthId: month.id,
            title,
            originalTitle,
            coverUrl,
            songUrl,
            originalArtist,
            voteDate,
            status,
            notes,
            artistIds,
          })
        }}
      >
        <div className="form-grid-two">
          <label className="form-field">
            <span>Tên bài hát</span>
            <input
              className="field-control"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              required
              maxLength={200}
            />
          </label>

          <label className="form-field">
            <span>Tên gốc (không bắt buộc)</span>
            <input
              className="field-control"
              value={originalTitle}
              onChange={(event) => setOriginalTitle(event.target.value)}
              maxLength={200}
            />
          </label>
        </div>

        <div className="form-field">
          <span className="form-label">Nghệ sĩ tham gia</span>
          <label className="toolbar-search vote-artist-picker-search">
            <Search size={17} />
            <input
              value={artistSearch}
              onChange={(event) => setArtistSearch(event.target.value)}
              placeholder="Tìm nghệ sĩ theo nghệ danh hoặc tên Facebook"
            />
          </label>

          {artistsLoading ? (
            <div className="vote-state">Đang tải danh sách nghệ sĩ…</div>
          ) : artistsError ? (
            <div className="vote-state is-error">
              Không thể tải danh sách nghệ sĩ. Vui lòng kiểm tra quyền truy cập hoặc thử lại.
            </div>
          ) : (
            <div className="vote-artist-picker">
              {visibleArtists.map((artist) => {
                const alreadyParticipating = existingArtistIds.has(artist.id)
                return (
                  <label className="vote-artist-picker-row" key={artist.id}>
                    <input
                      type="checkbox"
                      checked={alreadyParticipating || artistIds.includes(artist.id)}
                      disabled={alreadyParticipating}
                      onChange={(event) => setArtistIds((current) =>
                        event.target.checked
                          ? [...current, artist.id]
                          : current.filter((id) => id !== artist.id))}
                    />
                    <Avatar
                      name={artist.stageName}
                      src={artist.avatarUrl ?? undefined}
                      size="sm"
                    />
                    <span>
                      <strong>{artist.stageName}</strong>
                      <small>
                        {alreadyParticipating
                          ? 'Đã tham gia'
                          : artist.status === 'active' ? 'Đang hoạt động' : 'Không hoạt động'}
                      </small>
                    </span>
                     <p>{artist.facebookName || 'Chưa cập nhật tên Facebook'}</p>
                  </label>
                )
              })}

              {!visibleArtists.length && (
                <div className="vote-state">
                  {artists.length
                    ? 'Không tìm thấy nghệ sĩ phù hợp.'
                    : 'Chưa có nghệ sĩ nào trong danh sách quản lý nghệ sĩ.'}
                </div>
              )}
            </div>
          )}
          <small className="field-hint">
            Nghệ sĩ được chọn sẽ hiển thị trên trang bình chọn và được quản lý ghi nhận một phiếu khi lưu bài.
          </small>
        </div>

        <div className="form-grid-two">
          <label className="form-field">
            <span>Đường dẫn ảnh bìa (không bắt buộc)</span>
            <input
              className="field-control"
              type="url"
              value={coverUrl}
              onChange={(event) => setCoverUrl(event.target.value)}
            />
          </label>

          <label className="form-field">
            <span>Đường dẫn bài hát (không bắt buộc)</span>
            <input
              className="field-control"
              type="url"
              value={songUrl}
              onChange={(event) => setSongUrl(event.target.value)}
            />
          </label>
        </div>

        <div className="form-grid-two">
          <label className="form-field">
            <span>Nghệ sĩ gốc (không bắt buộc)</span>
            <input
              className="field-control"
              value={originalArtist}
              onChange={(event) => setOriginalArtist(event.target.value)}
              maxLength={200}
            />
          </label>

          <label className="form-field">
            <span>Ngày bình chọn</span>
            <input
              className="field-control"
              type="date"
              value={voteDate}
              onChange={(event) => setVoteDate(event.target.value)}
            />
          </label>
        </div>

        <label className="form-field">
          <span>Trạng thái</span>
          <select
            className="field-control"
            value={status}
            onChange={(event) => setStatus(event.target.value as VoteSongStatus)}
          >
            <option value="planning">Đang lên kế hoạch</option>
            <option value="voting">Đang bình chọn</option>
            <option value="completed">Đã hoàn thành</option>
            <option value="cancelled">Đã hủy</option>
          </select>
        </label>

        <label className="form-field">
          <span>Ghi chú (không bắt buộc)</span>
          <textarea
            className="field-control"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={1000}
          />
        </label>

        <div className="modal-actions">
          <button type="button" className="button button-outline" onClick={onClose} disabled={busy}>
            Hủy
          </button>
          <button type="submit" className="button button-primary" disabled={busy}>
            {busy ? 'Đang lưu…' : song ? 'Lưu thay đổi' : 'Tạo bài hát'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function AddArtistsModal({
  song,
  busy,
  onClose,
  onSave,
}: {
  song: VoteSong
  busy: boolean
  onClose: () => void
  onSave: (artistIds: string[], role: string, status: string) => void
}) {
  const { data: artists = [], isLoading, isError } = useQuery({
    queryKey: ['artists'],
    queryFn: listArtists,
  })

  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const existingIds = new Set(song.artists.map((artist) => artist.id))

  const searchTerm = search.trim().toLowerCase()
  const visibleArtists = artists.filter((artist) =>
    `${artist.stageName} ${artist.facebookName ?? ''}`.toLowerCase().includes(searchTerm),
  )

  return (
    <Modal
      title="Thêm nghệ sĩ"
      description={`Chọn nghệ sĩ có sẵn để tham gia bài hát ${song.title}.`}
      onClose={onClose}
      size="lg"
    >
      <div className="modal-form">
        <label className="toolbar-search vote-artist-picker-search">
          <Search size={17} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Tìm nghệ sĩ theo nghệ danh hoặc tên Facebook"
          />
        </label>

        {isLoading ? (
          <div className="vote-state">Đang tải danh sách nghệ sĩ…</div>
        ) : isError ? (
          <div className="vote-state is-error">
            Không thể tải danh sách nghệ sĩ. Vui lòng kiểm tra quyền truy cập hoặc thử lại.
          </div>
        ) : (
          <div className="vote-artist-picker">
            {visibleArtists.map((artist) => {
              const alreadyAdded = existingIds.has(artist.id)
              return (
                <label className="vote-artist-picker-row" key={artist.id}>
                  <input
                    type="checkbox"
                    checked={alreadyAdded || selected.includes(artist.id)}
                    disabled={alreadyAdded}
                    onChange={(event) => setSelected((current) =>
                      event.target.checked
                        ? [...current, artist.id]
                        : current.filter((id) => id !== artist.id))}
                  />
                  <Avatar
                    name={artist.stageName}
                    src={artist.avatarUrl ?? undefined}
                    size="sm"
                  />
                  <span>
                    <strong>{artist.stageName}</strong>
                    <small>
                      {alreadyAdded
                        ? 'Đã được thêm'
                        : artist.status === 'active' ? 'Đang hoạt động' : 'Không hoạt động'}
                    </small>
                  </span>
                </label>
              )
            })}

            {!visibleArtists.length && (
              <div className="vote-state">
                {artists.length
                  ? 'Không tìm thấy nghệ sĩ phù hợp.'
                  : 'Chưa có nghệ sĩ nào trong danh sách quản lý nghệ sĩ.'}
              </div>
            )}
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="button button-outline" onClick={onClose} disabled={busy}>
            Hủy
          </button>
          <button
            type="button"
            className="button button-primary"
            disabled={busy || !selected.length}
            onClick={() => onSave(selected, '', '')}
          >
            {busy ? 'Đang thêm…' : `Thêm ${selected.length || ''} nghệ sĩ`}
          </button>
        </div>
      </div>
    </Modal>
  )
}

function ParticipationFormModal({
  artist,
  busy,
  onClose,
  onSave,
}: {
  artist: VoteStatisticsArtist
  busy: boolean
  onClose: () => void
  onSave: (role: string, status: string) => void
}) {
  const [role, setRole] = useState(artist.participationRole ?? '')
  const [status, setStatus] = useState(artist.participationStatus ?? '')

  return (
    <Modal
      title={`Chỉnh sửa ${artist.stageName}`}
      description="Cập nhật thông tin tham gia của nghệ sĩ trong bài hát này."
      onClose={onClose}
    >
      <form
        className="modal-form"
        onSubmit={(event) => {
          event.preventDefault()
          onSave(role, status)
        }}
      >
        <label className="form-field">
          <span>Vai trò tham gia (không bắt buộc)</span>
          <input
            className="field-control"
            value={role}
            onChange={(event) => setRole(event.target.value)}
          />
        </label>

        <label className="form-field">
          <span>Trạng thái tham gia (không bắt buộc)</span>
          <input
            className="field-control"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          />
        </label>

        <div className="modal-actions">
          <button type="button" className="button button-outline" onClick={onClose} disabled={busy}>
            Hủy
          </button>
          <button type="submit" className="button button-primary" disabled={busy}>
            {busy ? 'Đang lưu…' : 'Lưu thay đổi'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function buildMonthCards(voteMonths: VoteMonth[]): MonthCardData[] {
  return voteMonths
    .map((month) => {
      const artistIds = new Set(
        month.songs.flatMap((song) => song.artists.map((artist) => artist.id)),
      )

      return {
        id: month.id,
        key: `${month.year}-${String(month.month).padStart(2, '0')}`,
        label: formatMonth(month.month, month.year),
        month,
        totalVotes: month.songs.reduce((sum, song) => sum + song.voteCount, 0),
        participatingArtists: artistIds.size,
        completedSongs: month.songs.filter((song) => song.status === 'completed').length,
        ongoingSongs: month.songs.filter(
          (song) => song.status !== 'completed' && song.status !== 'cancelled',
        ).length,
      }
    })
    .sort((a, b) => b.key.localeCompare(a.key))
}

export function formatMonth(month: number, year: number): string {
  return `${monthNames[month - 1]} năm ${year}`
}

export default VoteStatisticsPage
