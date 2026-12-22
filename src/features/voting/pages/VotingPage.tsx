import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { format, formatDistanceToNow, parseISO } from 'date-fns'
import { vi } from 'date-fns/locale'
import { AlertCircle, CalendarDays, Check, Clock3, History, LockKeyhole, Music2, Share2, Undo2, UsersRound } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import Avatar from '../../../components/shared/Avatar'
import ConfirmDialog from '../../../components/shared/ConfirmDialog'
import Modal from '../../../components/shared/Modal'
import { useAuth } from '../../../dashboard/useAuth'
import {
  hasLinkedArtistForVoting,
  listPublicVoteArtists,
  listMyVoteHistory,
  listPublicVotes,
  submitVote,
  withdrawVote,
  type PublicVoteArtist,
  type PublicVoteMonth,
  type PublicVoteSong,
} from '../services/voting.service'

const monthNames = ['Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4', 'Tháng 5', 'Tháng 6', 'Tháng 7', 'Tháng 8', 'Tháng 9', 'Tháng 10', 'Tháng 11', 'Tháng 12']

function VotingPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const { monthKey, songId } = useParams()
  const [pendingAction, setPendingAction] = useState<{
    song: PublicVoteSong
    type: 'vote' | 'withdraw'
  } | null>(null)
  const [showHistory, setShowHistory] = useState(false)
  const [voterListSong, setVoterListSong] = useState<PublicVoteSong | null>(null)

  const currentUserId = user?.id
  const artistLinkQuery = useQuery({
    queryKey: ['my-voting-artist-link', currentUserId],
    queryFn: () => {
      if (!currentUserId) throw new Error('Authentication is required.')
      return hasLinkedArtistForVoting(currentUserId)
    },
    enabled: Boolean(currentUserId),
  })
  const monthsQuery = useQuery({
    queryKey: ['public-votes', 'all'],
    queryFn: () => listPublicVotes(),
  })
  const voteMutation = useMutation({
    mutationFn: async ({ songId, type }: { songId: string; type: 'vote' | 'withdraw' }) => {
      if (type === 'vote') await submitVote(songId)
      else await withdrawVote(songId)
    },
    onSuccess: async (_, variables) => {
      await queryClient.invalidateQueries({ queryKey: ['public-votes'] })
      await queryClient.invalidateQueries({ queryKey: ['vote-history'] })
      setPendingAction(null)
      toast.success(variables.type === 'vote' ? 'Bình chọn thành công.' : 'Đã rút phiếu. Bạn có thể bình chọn lại.')
    },
    onError: (error) => {
      setPendingAction(null)
      const message = error instanceof Error ? error.message : ''
      toast.error(message.includes('not linked to an artist')
        ? 'Tài khoản của bạn chưa liên kết với nghệ sĩ nên chưa thể bình chọn.'
        : message || 'Không thể gửi bình chọn.')
    },
  })

  const months = monthsQuery.data ?? []
  const selected = useMemo(() => {
    if (monthKey) return months.find((month) => month.monthKey === monthKey) ?? null
    return months[0] ?? null
  }, [months, monthKey])

  const share = async () => {
    if (!selected) return
    const path = `/vote/${selected.monthKey}${songId ? `/${songId}` : ''}`
    const url = new URL(path, window.location.origin).toString()
    try {
      if (navigator.share) await navigator.share({ title: 'Bình chọn Hy Ngọc Các', url })
      else {
        await navigator.clipboard.writeText(url)
        toast.success('Đã sao chép liên kết bình chọn.')
      }
    } catch {
      toast.error('Không thể chia sẻ liên kết.')
    }
  }

  return (
    <main className="voting-page">
      <div className="voting-content">
        <div className="voting-heading">
          <div>
            <span className="voting-eyebrow">HY NGỌC CÁC</span>
            <h1>Bình chọn</h1>
          </div>
          <div className="voting-heading-actions">
            <button
              type="button"
              className={`button button-outline${showHistory ? ' is-active' : ''}`}
              onClick={() => setShowHistory((value) => !value)}
            >
              <History size={16} /> Lịch sử
            </button>
            {selected && (
            <button type="button" className="button button-outline" onClick={() => void share()}>
              <Share2 size={16} /> Chia sẻ
            </button>
            )}
          </div>
        </div>

        {artistLinkQuery.isLoading ? (
          <div className="voting-account-notice" role="status">
            Đang kiểm tra liên kết nghệ sĩ của tài khoản…
          </div>
        ) : artistLinkQuery.isError ? (
          <div className="voting-account-notice is-error" role="alert">
            <AlertCircle size={18} />
            <span>Không thể kiểm tra trạng thái liên kết nghệ sĩ. Hiện chưa thể gửi bình chọn, vui lòng tải lại trang.</span>
          </div>
        ) : artistLinkQuery.data === false ? (
          <div className="voting-account-notice" role="status">
            <AlertCircle size={18} />
            <span>Tài khoản của bạn chưa liên kết với nghệ sĩ nên chưa thể bình chọn. Vui lòng liên hệ Ban Quản lý để được liên kết.</span>
          </div>
        ) : null}

        {monthsQuery.isLoading ? (
          <div className="voting-loading"><span className="spinner" />Đang tải kỳ bình chọn…</div>
        ) : monthsQuery.isError ? (
          <div className="voting-empty voting-error">Không thể tải dữ liệu bình chọn.</div>
        ) : monthKey && !selected ? (
          <div className="voting-empty"><Music2 size={34} /><h2>Không tìm thấy tháng bình chọn</h2><p>Liên kết có thể không còn tồn tại hoặc đã được cập nhật.</p></div>
        ) : (
          <>
            <section className="voting-month-picker" aria-label="Chọn tháng bình chọn">
              <div className="voting-section-heading">
                <div>
                  <span>Kỳ bình chọn</span>
                  <h2>Chọn tháng</h2>
                </div>
                <strong>{months.length} tháng</strong>
              </div>
              <div className="voting-month-grid">
                {months.map((month) => {
                  const selectable = isMonthSelectable(month)
                  const expired = isMonthExpired(month)
                  return (
                    <button
                      type="button"
                      key={month.id}
                      disabled={!selectable}
                      className={[
                        'voting-month-tile',
                        selectable ? 'is-open' : 'is-disabled',
                        selected?.id === month.id ? 'is-selected' : '',
                        expired ? 'is-expired' : '',
                      ].filter(Boolean).join(' ')}
                      onClick={() => navigate(`/vote/${month.monthKey}`)}
                    >
                      <span className="voting-month-year">{month.year}</span>
                      <strong>{String(month.month).padStart(2, '0')}</strong>
                      <span className="voting-month-state">
                        {selectable ? 'ĐANG MỞ' : expired ? 'HẾT HẠN' : month.status === 'closed' ? 'ĐÃ ĐÓNG' : 'CHƯA MỞ'}
                      </span>
                      {!selectable && <LockKeyhole className="voting-month-lock" size={14} />}
                    </button>
                  )
                })}
              </div>
            </section>

            {showHistory ? (
              <VoteHistory />
            ) : selected ? (
              <MonthVoting
                month={selected}
                canSubmitVote={artistLinkQuery.data === true}
                highlightedSongId={songId}
                onVote={(song) => setPendingAction({ song, type: 'vote' })}
                onWithdraw={(song) => setPendingAction({ song, type: 'withdraw' })}
                onShowVoters={setVoterListSong}
              />
            ) : (
              <div className="voting-empty"><CalendarDays size={34} /><h2>Chưa có tháng bình chọn</h2><p>Hãy quay lại sau khi Ban Quản lý mở kỳ bình chọn.</p></div>
            )}
          </>
        )}
      </div>

      {pendingAction && selected && (
        <ConfirmDialog
          title={pendingAction.type === 'vote'
            ? `Bình chọn cho ${pendingAction.song.title}?`
            : `Rút phiếu cho ${pendingAction.song.title}?`}
          message={pendingAction.type === 'vote'
            ? 'Lượt bình chọn sẽ được ghi nhận bằng tài khoản hiện tại. Bạn có thể rút phiếu khi kỳ bình chọn còn mở.'
            : 'Phiếu hiện tại sẽ bị xóa. Bạn có thể bình chọn lại trong thời gian kỳ bình chọn còn mở.'}
          confirmLabel={pendingAction.type === 'vote' ? 'Xác nhận bình chọn' : 'Rút phiếu'}
          busy={voteMutation.isPending}
          onCancel={() => setPendingAction(null)}
          onConfirm={() => voteMutation.mutate({
            songId: pendingAction.song.id,
            type: pendingAction.type,
          })}
        />
      )}
      {voterListSong && (
        <VoteArtistsModal song={voterListSong} onClose={() => setVoterListSong(null)} />
      )}
    </main>
  )
}

function MonthVoting({ month, canSubmitVote, highlightedSongId, onVote, onWithdraw, onShowVoters }: {
  month: PublicVoteMonth
  canSubmitVote: boolean
  highlightedSongId?: string
  onVote: (song: PublicVoteSong) => void
  onWithdraw: (song: PublicVoteSong) => void
  onShowVoters: (song: PublicVoteSong) => void
}) {
  const canVote = isMonthSelectable(month)
  const totalVotes = month.songs.reduce((sum, song) => sum + song.voteCount, 0)
  const votingSongs = month.songs.filter((song) => song.status === 'voting')
  return (
    <>
      <section className="voting-poll" aria-label={`Bình chọn ${monthNames[month.month - 1]} ${month.year}`}>
        <header className="voting-poll-header">
          <div>
            <span className="voting-poll-status"><span />Đang mở</span>
            <h2>Bình chọn {monthNames[month.month - 1]} {month.year}</h2>
            {month.description && <p>{month.description}</p>}
          </div>
          {month.endAt && (
            <div className="voting-poll-deadline">
              <Clock3 size={15} />
              <span>Kết thúc {formatDistanceToNow(parseISO(month.endAt), { locale: vi, addSuffix: true })}</span>
            </div>
          )}
        </header>

        {votingSongs.length === 0 ? (
          <div className="voting-poll-empty"><Music2 size={28} /><p>Chưa có bài nào đang mở bình chọn.</p></div>
        ) : (
          <>
            <div className="voting-poll-options">
              {votingSongs.map((song) => {
                const percentage = totalVotes > 0 ? Math.round((song.voteCount / totalVotes) * 100) : 0
                return (
                  <article
                    key={song.id}
                    className={[
                      'voting-poll-option',
                      highlightedSongId === song.id ? 'is-highlighted' : '',
                      song.currentUserVoted ? 'is-selected' : '',
                    ].filter(Boolean).join(' ')}
                  >
                    <button
                      type="button"
                      className="voting-poll-option-details"
                      aria-label={`Xem nghệ sĩ đã vote cho ${song.title}`}
                      onClick={() => onShowVoters(song)}
                    >
                      <span className="voting-poll-cover">
                        {song.coverUrl
                          ? <img src={song.coverUrl} alt="" />
                          : <Music2 size={18} />}
                      </span>
                      <span className="voting-poll-option-copy">
                        <strong>{song.title}</strong>
                        <small>{song.originalArtist ?? (song.currentUserVoted ? 'Bạn đã bình chọn' : 'Chọn nút bên phải để bình chọn')}</small>
                        {song.participatingArtists.length > 0 && (
                          <small className="voting-poll-artists">
                            Nghệ sĩ: {song.participatingArtists.map((artist) => artist.stageName).join(', ')}
                          </small>
                        )}
                        <small className="voting-poll-voters-hint">
                          <UsersRound size={12} /> Nhấn để xem ai đã vote
                        </small>
                      </span>
                      {month.showPublicResults && (
                        <span className="voting-poll-result">
                          <strong>{percentage}%</strong>
                          <small>{song.voteCount} lượt</small>
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      className="voting-poll-vote-action"
                      aria-label={song.currentUserVoted
                        ? `Rút phiếu cho ${song.title}`
                        : `Bình chọn cho ${song.title}`}
                      title={song.currentUserVoted ? 'Rút phiếu' : 'Bình chọn'}
                      disabled={!canVote || (!song.currentUserVoted && !canSubmitVote)}
                      onClick={() => song.currentUserVoted ? onWithdraw(song) : onVote(song)}
                    >
                      {song.currentUserVoted
                        ? <Undo2 className="voting-poll-check" size={18} />
                        : <span className="voting-poll-radio" />}
                    </button>
                    {month.showPublicResults && (
                      <span className="voting-poll-progress" aria-hidden="true">
                        <span style={{ width: `${percentage}%` }} />
                      </span>
                    )}
                  </article>
                )
              })}
            </div>
            <footer className="voting-poll-footer">
              <span>{month.showPublicResults ? `${totalVotes} lượt bình chọn` : 'Bình chọn ẩn kết quả'}</span>
              {month.songs.some((song) => song.currentUserVoted)
                ? (
                  <strong>
                    <Check size={14} />
                    {month.songs.find((song) => song.currentUserVoted)?.currentUserVoteSource === 'manager'
                      ? 'Phiếu đã được quản lý ghi nhận'
                      : 'Bạn đã bình chọn'}
                  </strong>
                )
                : <span>Chọn một bài để bình chọn</span>}
            </footer>
          </>
        )}
      </section>
    </>
  )
}

function VoteArtistsModal({ song, onClose }: { song: PublicVoteSong; onClose: () => void }) {
  const artistsQuery = useQuery({
    queryKey: ['public-vote-artists', song.id],
    queryFn: () => listPublicVoteArtists(song.id),
  })

  return (
    <Modal
      title="Nghệ sĩ đã vote"
      description={song.title}
      onClose={onClose}
      className="voting-voters-modal"
    >
      {artistsQuery.isLoading ? (
        <div className="voting-loading"><span className="spinner" />Đang tải danh sách nghệ sĩ…</div>
      ) : artistsQuery.isError ? (
        <div className="voting-empty voting-error" role="alert">Không thể tải danh sách nghệ sĩ đã vote.</div>
      ) : artistsQuery.data?.length ? (
        <div className="voting-voters-list">
          <p>{artistsQuery.data.length} nghệ sĩ đã vote cho bài này</p>
          {artistsQuery.data.map((artist) => <VoteArtistRow key={artist.id} artist={artist} />)}
        </div>
      ) : (
        <div className="voting-empty"><UsersRound size={32} /><p>Chưa có nghệ sĩ nào vote cho bài này.</p></div>
      )}
    </Modal>
  )
}

function VoteArtistRow({ artist }: { artist: PublicVoteArtist }) {
  return (
    <div className="voting-voter-row">
      <Avatar
        name={artist.stageName}
        src={artist.avatarUrl ?? undefined}
        size="sm"
        className="voting-voter-avatar"
      />
      <strong>{artist.stageName}</strong>
    </div>
  )
}

function VoteHistory() {
  const historyQuery = useQuery({
    queryKey: ['vote-history'],
    queryFn: listMyVoteHistory,
  })
  return (
    <section className="voting-history-card">
      <h2>Lịch sử bình chọn</h2>
      {historyQuery.isLoading ? (
        <div className="voting-loading"><span className="spinner" />Đang tải lịch sử…</div>
      ) : historyQuery.data?.length ? (
        <div className="voting-history-list">
          {historyQuery.data.map((item) => (
            <article key={item.recordId}>
              <div><strong>{item.songTitle}</strong><span>{monthNames[item.month - 1]} {item.year}</span></div>
              <div>
                <span>{format(parseISO(item.votedAt), 'dd/MM/yyyy HH:mm', { locale: vi })}</span>
                <small>{item.voteSource === 'manager' ? 'Được quản lý ghi nhận' : 'Tự bình chọn'}</small>
                <small>{monthStatus(item.monthStatus)}</small>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="voting-empty"><History size={32} /><p>Bạn chưa có lượt bình chọn nào.</p></div>
      )}
    </section>
  )
}

function monthStatus(status: PublicVoteMonth['status']) {
  return status === 'open' ? 'Đang mở' : status === 'closed' ? 'Đã đóng' : 'Sắp diễn ra'
}

function isMonthExpired(month: PublicVoteMonth) {
  if (month.status === 'closed') return true
  if (!month.endAt) return false
  const endTime = new Date(month.endAt).getTime()
  return Number.isFinite(endTime) && endTime <= Date.now()
}

function isMonthSelectable(month: PublicVoteMonth) {
  if (month.status !== 'open' || isMonthExpired(month)) return false
  if (!month.startAt) return true
  const startTime = new Date(month.startAt).getTime()
  return !Number.isFinite(startTime) || startTime <= Date.now()
}

export default VotingPage
