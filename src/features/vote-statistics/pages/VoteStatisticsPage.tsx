import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { format, parseISO } from 'date-fns'
import { CalendarDays, ChevronRight, Music2, Pencil, Plus, Search, Trash2, Users, Vote } from 'lucide-react'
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
import { listArtists } from '../../artists/services/artist.service'
import {
  addVoteSongArtists,
  createVoteMonth,
  createVoteSong,
  deleteVoteMonth,
  deleteVoteSong,
  listVoteStatistics,
  removeVoteSongArtist,
  updateVoteMonth,
  updateVoteSong,
  updateVoteSongArtist,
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
  const years = useMemo(() => [...new Set(cards.map((card) => String(card.month.year)))].sort().reverse(), [cards])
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
    mutationFn: async (input: { id?: string; month: number; year: number; description: string; status: VoteMonthStatus }) =>
      input.id
        ? updateVoteMonth(input.id, input)
        : createVoteMonth(input),
    onSuccess: async () => {
      await invalidate()
      setMonthForm(null)
      toast.success('Vote month saved.')
    },
    onError: (mutationError) => toast.error(mutationError instanceof Error ? mutationError.message : 'Could not save the vote month.'),
  })

  const deleteMonthMutation = useMutation({
    mutationFn: ({ id, confirm }: { id: string; confirm: boolean }) => deleteVoteMonth(id, confirm),
    onSuccess: async () => {
      await invalidate()
      setDeletingMonth(null)
      navigate('/dashboard/vote-statistics', { replace: true })
      toast.success('Vote month deleted.')
    },
    onError: (mutationError) => toast.error(mutationError instanceof Error ? mutationError.message : 'Could not delete the vote month.'),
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
    }) => input.id ? updateVoteSong(input.id, input) : createVoteSong(input),
    onSuccess: async () => {
      await invalidate()
      setSongForm(null)
      toast.success('Vote song saved.')
    },
    onError: (mutationError) => toast.error(mutationError instanceof Error ? mutationError.message : 'Could not save the vote song.'),
  })

  const deleteSongMutation = useMutation({
    mutationFn: (id: string) => deleteVoteSong(id),
    onSuccess: async () => {
      await invalidate()
      setDeletingSong(null)
      if (selectedCard) navigate(`/dashboard/vote-statistics/${selectedCard.key}`)
      toast.success('Vote song deleted.')
    },
    onError: (mutationError) => toast.error(mutationError instanceof Error ? mutationError.message : 'Could not delete the vote song.'),
  })

  const participationMutation = useMutation({
    mutationFn: async (input: { type: 'add'; songId: string; artistIds: string[]; role: string; status: string }
      | { type: 'edit'; id: string; role: string; status: string }
      | { type: 'remove'; id: string }) => {
      if (input.type === 'add') return addVoteSongArtists(input.songId, input.artistIds, input.role, input.status)
      if (input.type === 'edit') return updateVoteSongArtist(input.id, input.role, input.status)
      return removeVoteSongArtist(input.id)
    },
    onSuccess: async () => {
      await invalidate()
      setAddingArtists(null)
      setEditingParticipation(null)
      setRemovingParticipation(null)
      toast.success('Artist participation updated.')
    },
    onError: (mutationError) => toast.error(mutationError instanceof Error ? mutationError.message : 'Could not update artist participation.'),
  })

  return (
    <div className="dashboard-page">
      <PageHeader
        title="Vote Statistics"
        subtitle="Track monthly votes, songs, and participating artists across Hy Ngọc Các."
        actions={canCreate ? (
          <button type="button" className="button button-primary" onClick={() => setMonthForm('new')}>
            <Plus size={17} /> Add Month
          </button>
        ) : undefined}
      />

      <div className="vote-summary-grid">
        <SummaryCard icon={<Music2 size={18} />} label="Total songs" value={totalSongs} />
        <SummaryCard icon={<Vote size={18} />} label="Total votes" value={totalVotes} />
        <SummaryCard icon={<Users size={18} />} label="Participating artists" value={totalArtists} />
        <SummaryCard icon={<CalendarDays size={18} />} label="Months" value={voteMonths.length} />
      </div>

      {isLoading ? (
        <div className="data-card vote-state">Loading vote statistics…</div>
      ) : isError ? (
        <div className="data-card vote-state is-error">
          {error instanceof Error ? error.message : 'Could not load vote statistics. Refresh to try again.'}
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
                  <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search month or year" aria-label="Search vote months" />
                </label>
                <div className="toolbar-filters">
                  <label className="filter-control">
                    <CalendarDays size={15} />
                    <select aria-label="Filter by year" value={yearFilter} onChange={(event) => setYearFilter(event.target.value)}>
                      <option value="all">All years</option>
                      {years.map((year) => <option value={year} key={year}>{year}</option>)}
                    </select>
                  </label>
                </div>
              </div>
              {visibleCards.length === 0 ? (
                <div className="vote-state">No monthly vote data found.</div>
              ) : (
                <div className="vote-month-grid">
                  {visibleCards.map((card) => (
                    <article className="vote-month-card" key={card.id}>
                      <button type="button" className="vote-month-open" onClick={() => navigate(`/dashboard/vote-statistics/${card.key}`)}>
                        <div className="vote-month-heading">
                          <div><span>{card.month.status}</span><strong>{card.label}</strong></div>
                          <ChevronRight size={18} />
                        </div>
                        <div className="vote-month-stats">
                          <Stat label="Songs" value={card.month.songs.length} />
                          <Stat label="Votes" value={card.totalVotes} />
                          <Stat label="Artists" value={card.participatingArtists} />
                          <Stat label="Completed" value={card.completedSongs} />
                          <Stat label="Ongoing" value={card.ongoingSongs} />
                        </div>
                      </button>
                      {(canEdit || canDelete) && (
                        <div className="row-actions vote-card-actions">
                          {canEdit && <button type="button" className="icon-button" aria-label={`Edit ${card.label}`} onClick={() => setMonthForm(card.month)}><Pencil size={15} /></button>}
                          {canDelete && <button type="button" className="icon-button action-delete" aria-label={`Delete ${card.label}`} onClick={() => setDeletingMonth(card.month)}><Trash2 size={15} /></button>}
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
          onSave={(input) => monthMutation.mutate({ ...input, id: monthForm === 'new' ? undefined : monthForm.id })}
        />
      )}
      {deletingMonth && (
        <ConfirmDialog
          title={`Delete ${formatMonth(deletingMonth.month, deletingMonth.year)}?`}
          message={deletingMonth.songs.length
            ? `This month contains ${deletingMonth.songs.length} song(s). Deleting it will permanently delete those songs and their artist participation and vote records.`
            : 'This vote month will be permanently deleted.'}
          confirmLabel="Delete Month"
          busy={deleteMonthMutation.isPending}
          onCancel={() => setDeletingMonth(null)}
          onConfirm={() => deleteMonthMutation.mutate({ id: deletingMonth.id, confirm: deletingMonth.songs.length > 0 })}
        />
      )}
      {songForm && (
        <SongFormModal
          month={songForm.month}
          song={songForm.song}
          busy={songMutation.isPending}
          onClose={() => setSongForm(null)}
          onSave={(input) => songMutation.mutate({ ...input, id: songForm.song?.id })}
        />
      )}
      {deletingSong && (
        <ConfirmDialog
          title={`Delete ${deletingSong.title}?`}
          message="This will permanently delete the song, its participating Artist relationships, and any vote records."
          confirmLabel="Delete Song"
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
            participationMutation.mutate({ type: 'add', songId: addingArtists.id, artistIds, role: '', status: '' })}
        />
      )}
      {editingParticipation && (
        <ParticipationFormModal
          artist={editingParticipation}
          busy={participationMutation.isPending}
          onClose={() => setEditingParticipation(null)}
          onSave={(role, status) => editingParticipation.participationId &&
            participationMutation.mutate({ type: 'edit', id: editingParticipation.participationId, role, status })}
        />
      )}
      {removingParticipation && (
        <ConfirmDialog
          title={`Remove ${removingParticipation.stageName}?`}
          message="The Artist will be removed from this song only. Their existing Artist record will not be deleted."
          confirmLabel="Remove Artist"
          busy={participationMutation.isPending}
          onCancel={() => setRemovingParticipation(null)}
          onConfirm={() => removingParticipation.participationId &&
            participationMutation.mutate({ type: 'remove', id: removingParticipation.participationId })}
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
  return <div className="vote-stat"><strong>{value}</strong><span>{label}</span></div>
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
        <button type="button" onClick={onBack}>Vote Statistics</button>
        <span>/</span><strong>{month.label}</strong>
      </div>
      <div className="vote-detail-heading">
        <div>
          <span>{month.month.status}</span>
          <h2>{month.label}</h2>
        </div>
        <div className="vote-detail-actions">
          {canEdit && <button type="button" className="button button-outline" onClick={onEditMonth}><Pencil size={15} /> Edit Month</button>}
          {canDelete && <button type="button" className="icon-button action-delete" aria-label="Delete month" onClick={onDeleteMonth}><Trash2 size={15} /></button>}
          {canCreate && <button type="button" className="button button-primary" onClick={onAddSong}><Plus size={15} /> Add Song</button>}
        </div>
      </div>
      <div className="vote-detail-stats">
        <Stat label="Songs" value={month.month.songs.length} />
        <Stat label="Votes" value={month.totalVotes} />
        <Stat label="Artists" value={month.participatingArtists} />
        <Stat label="Completed" value={month.completedSongs} />
      </div>
      <div className="table-toolbar vote-song-toolbar">
        <label className="toolbar-search">
          <Search size={17} />
          <input value={songSearch} onChange={(event) => setSongSearch(event.target.value)} placeholder="Search songs" />
        </label>
        <label className="filter-control">
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as 'all' | VoteSongStatus)}>
            <option value="all">All statuses</option>
            <option value="planning">Planning</option>
            <option value="voting">Voting</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </label>
      </div>
      <div className="table-scroll">
        <table className="data-table vote-table">
          <thead><tr><th>Song</th><th>Votes</th><th>Artists</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {visibleSongs.map((song) => (
              <tr key={song.id}>
                <td onClick={() => onSongClick(song)}><strong>{song.title}</strong><span className="vote-cell-date">{song.voteDate ? format(parseISO(song.voteDate), 'dd MMM yyyy') : 'Vote date not set'}</span></td>
                <td>{song.voteCount}</td>
                <td>
                  <div className="artist-preview">
                    {song.artists.slice(0, 4).map((artist) => <Avatar key={artist.id} name={artist.stageName} src={artist.avatarUrl ?? undefined} size="sm" />)}
                    {song.artists.length > 4 && <span className="artist-preview-count">+{song.artists.length - 4}</span>}
                  </div>
                </td>
                <td><span className={`status-badge status-${song.status}`}>{song.status}</span></td>
                <td>
                  <div className="row-actions">
                    {canEdit && <button type="button" className="icon-button" aria-label={`Edit ${song.title}`} onClick={() => onEditSong(song)}><Pencil size={15} /></button>}
                    {canDelete && <button type="button" className="icon-button action-delete" aria-label={`Delete ${song.title}`} onClick={() => onDeleteSong(song)}><Trash2 size={15} /></button>}
                    <button type="button" className="icon-button" aria-label={`Open ${song.title}`} onClick={() => onSongClick(song)}><ChevronRight size={15} /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!visibleSongs.length && <div className="vote-state">No songs match this view.</div>}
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
  return (
    <section className="data-card vote-detail-card">
      <div className="vote-breadcrumb">
        <button type="button" onClick={onOverview}>Vote Statistics</button><span>/</span>
        <button type="button" onClick={onBack}>{month.label}</button><span>/</span><strong>{song.title}</strong>
      </div>
      <div className="vote-song-header">
        {song.coverUrl
          ? <img className="vote-song-cover-image" src={song.coverUrl} alt="" />
          : <div className="vote-song-cover"><Music2 size={30} /></div>}
        <div>
          <span>Song detail</span>
          <h2>{song.title}</h2>
          <div className="vote-song-meta">
            <span>{month.label}</span><span>{song.voteCount} votes</span><span>{song.artists.length} artists</span>
            <span className={`status-badge status-${song.status}`}>{song.status}</span>
          </div>
          {song.originalArtist && <p>Original artist: {song.originalArtist}</p>}
          {song.voteDate && <p>Vote date: {format(parseISO(song.voteDate), 'dd MMMM yyyy')}</p>}
          {song.songUrl && <a href={song.songUrl} target="_blank" rel="noreferrer">Open song</a>}
        </div>
        <div className="vote-song-actions">
          {canEdit && <button type="button" className="button button-outline" onClick={onEditSong}><Pencil size={15} /> Edit Song</button>}
          {canDelete && <button type="button" className="icon-button action-delete" aria-label="Delete song" onClick={onDeleteSong}><Trash2 size={15} /></button>}
        </div>
      </div>
      <div className="vote-artist-section">
        <div className="vote-section-heading">
          <h3>Participating artists</h3><span>{song.artists.length}</span>
          {canCreate && <button type="button" className="button button-primary vote-add-artist" onClick={onAddArtist}><Plus size={15} /> Add Artist</button>}
        </div>
        {song.artists.length === 0
          ? <div className="vote-state">No artists are assigned to this song.</div>
          : (
            <div className="vote-artist-grid">
              {song.artists.map((artist) => (
                <div className="vote-artist-card" key={artist.id}>
                  <Avatar name={artist.stageName} src={artist.avatarUrl ?? undefined} size="md" />
                  <div className="vote-artist-copy">
                    <strong>{artist.stageName}</strong>
                    {artist.accountStageName && <span>Account: {artist.accountStageName}</span>}
                    {artist.participationRole && <span>Role: {artist.participationRole}</span>}
                    {artist.participationStatus && <span>Status: {artist.participationStatus}</span>}
                    {!artist.participationRole && !artist.participationStatus && <span>{artist.status === 'active' ? 'Active artist' : 'Inactive artist'}</span>}
                  </div>
                  {(canEdit || canDelete) && (
                    <div className="row-actions">
                      {canEdit && <button type="button" className="icon-button" aria-label={`Edit ${artist.stageName} participation`} onClick={() => onEditArtist(artist)}><Pencil size={14} /></button>}
                      {canDelete && <button type="button" className="icon-button action-delete" aria-label={`Remove ${artist.stageName}`} onClick={() => onRemoveArtist(artist)}><Trash2 size={14} /></button>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
      </div>
    </section>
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
  onSave: (input: { month: number; year: number; description: string; status: VoteMonthStatus }) => void
}) {
  const [monthNumber, setMonthNumber] = useState(month?.month ?? new Date().getMonth() + 1)
  const [year, setYear] = useState(month?.year ?? new Date().getFullYear())
  const [description, setDescription] = useState(month?.description ?? '')
  const [status, setStatus] = useState<VoteMonthStatus>(month?.status ?? 'planning')
  const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December']

  return (
    <Modal title={month ? 'Edit Month' : 'Add Month'} description="Create a monthly voting period." onClose={onClose}>
      <form className="modal-form" onSubmit={(event) => {
        event.preventDefault()
        onSave({ month: monthNumber, year, description, status })
      }}>
        <div className="form-grid-two">
          <label className="form-field"><span>Month</span>
            <select className="field-control" value={monthNumber} onChange={(event) => setMonthNumber(Number(event.target.value))}>
              {monthNames.map((name, index) => <option value={index + 1} key={name}>{name}</option>)}
            </select>
          </label>
          <label className="form-field"><span>Year</span>
            <input className="field-control" type="number" min="2000" max="2100" value={year} onChange={(event) => setYear(Number(event.target.value))} required />
          </label>
        </div>
        <label className="form-field"><span>Description (optional)</span>
          <textarea className="field-control" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={500} />
        </label>
        <label className="form-field"><span>Status</span>
          <select className="field-control" value={status} onChange={(event) => setStatus(event.target.value as VoteMonthStatus)}>
            <option value="planning">Planning</option><option value="open">Open</option><option value="closed">Closed</option>
          </select>
        </label>
        <div className="modal-actions">
          <button type="button" className="button button-outline" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Saving…' : month ? 'Save Changes' : 'Create Month'}</button>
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
  const [voteDate, setVoteDate] = useState(song?.voteDate ? format(parseISO(song.voteDate), 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd'))
  const [status, setStatus] = useState<VoteSongStatus>(song?.status ?? 'planning')
  const [notes, setNotes] = useState(song?.notes ?? '')
  const [artistSearch, setArtistSearch] = useState('')
  const [artistIds, setArtistIds] = useState<string[]>([])
  const { data: artists = [], isLoading: artistsLoading, isError: artistsError } = useQuery({
    queryKey: ['artists'],
    queryFn: listArtists,
  })
  const existingArtistIds = new Set(song?.artists.map((artist) => artist.id) ?? [])
  const visibleArtists = artists.filter((artist) =>
    artist.stageName.toLowerCase().includes(artistSearch.trim().toLowerCase()),
  )

  return (
    <Modal
      title={song ? 'Edit Song' : 'Add Song'}
      description={`Add a song to ${formatMonth(month.month, month.year)}.`}
      onClose={onClose}
      size="lg"
      className="vote-song-modal"
    >
      <form className="modal-form" onSubmit={(event) => {
        event.preventDefault()
        onSave({ monthId: month.id, title, originalTitle, coverUrl, songUrl, originalArtist, voteDate, status, notes, artistIds })
      }}>
        <div className="form-grid-two">
          <label className="form-field"><span>Song title</span><input className="field-control" value={title} onChange={(event) => setTitle(event.target.value)} required maxLength={200} /></label>
          <label className="form-field"><span>Original title (optional)</span><input className="field-control" value={originalTitle} onChange={(event) => setOriginalTitle(event.target.value)} maxLength={200} /></label>
        </div>
        <div className="form-field">
          <span className="form-label">Participating Artists</span>
          <label className="toolbar-search vote-artist-picker-search">
            <Search size={17} />
            <input value={artistSearch} onChange={(event) => setArtistSearch(event.target.value)} placeholder="Search Artists by stage name" />
          </label>
          {artistsLoading ? (
            <div className="vote-state">Loading Artists…</div>
          ) : artistsError ? (
            <div className="vote-state is-error">Could not load Artists. Check your permissions or try again.</div>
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
                    <Avatar name={artist.stageName} src={artist.avatarUrl ?? undefined} size="sm" />
                    <span>
                      <strong>{artist.stageName}</strong>
                      <small>{alreadyParticipating ? 'Already participating' : artist.status === 'active' ? 'Active' : 'Inactive'}</small>
                    </span>
                  </label>
                )
              })}
              {!visibleArtists.length && (
                <div className="vote-state">
                  {artists.length ? 'No Artists match your search.' : 'No Artists have been added to the Artist directory yet.'}
                </div>
              )}
            </div>
          )}
        </div>
        <div className="form-grid-two">
          <label className="form-field"><span>Cover image URL (optional)</span><input className="field-control" type="url" value={coverUrl} onChange={(event) => setCoverUrl(event.target.value)} /></label>
          <label className="form-field"><span>Song link (optional)</span><input className="field-control" type="url" value={songUrl} onChange={(event) => setSongUrl(event.target.value)} /></label>
        </div>
        <div className="form-grid-two">
          <label className="form-field"><span>Original artist (optional)</span><input className="field-control" value={originalArtist} onChange={(event) => setOriginalArtist(event.target.value)} maxLength={200} /></label>
          <label className="form-field"><span>Date of vote</span><input className="field-control" type="date" value={voteDate} onChange={(event) => setVoteDate(event.target.value)} /></label>
        </div>
        <label className="form-field"><span>Status</span>
          <select className="field-control" value={status} onChange={(event) => setStatus(event.target.value as VoteSongStatus)}>
            <option value="planning">Planning</option><option value="voting">Voting</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option>
          </select>
        </label>
        <label className="form-field"><span>Notes (optional)</span><textarea className="field-control" value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={1000} /></label>
        <div className="modal-actions">
          <button type="button" className="button button-outline" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Saving…' : song ? 'Save Changes' : 'Create Song'}</button>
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
  const { data: artists = [], isLoading, isError } = useQuery({ queryKey: ['artists'], queryFn: listArtists })
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const existingIds = new Set(song.artists.map((artist) => artist.id))
  const visibleArtists = artists.filter((artist) =>
    artist.stageName.toLowerCase().includes(search.trim().toLowerCase()),
  )

  return (
    <Modal title="Add Artists" description={`Select existing Artists for ${song.title}.`} onClose={onClose} size="lg">
      <div className="modal-form">
        <label className="toolbar-search vote-artist-picker-search">
          <Search size={17} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search artists" />
        </label>
        {isLoading ? (
          <div className="vote-state">Loading artists…</div>
        ) : isError ? (
          <div className="vote-state is-error">Could not load Artists. Check your permissions or try again.</div>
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
                    event.target.checked ? [...current, artist.id] : current.filter((id) => id !== artist.id))}
                />
                <Avatar name={artist.stageName} src={artist.avatarUrl ?? undefined} size="sm" />
                <span><strong>{artist.stageName}</strong><small>{alreadyAdded ? 'Already added' : artist.status === 'active' ? 'Active' : 'Inactive'}</small></span>
              </label>
              )
            })}
            {!visibleArtists.length && <div className="vote-state">{artists.length ? 'No Artists match your search.' : 'No Artists have been added to the Artist directory yet.'}</div>}
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="button button-outline" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="button button-primary" disabled={busy || !selected.length} onClick={() => onSave(selected, '', '')}>
            {busy ? 'Adding…' : `Add ${selected.length || ''} Artist${selected.length === 1 ? '' : 's'}`}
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
    <Modal title={`Edit ${artist.stageName}`} description="Update this Artist's participation for the song." onClose={onClose}>
      <form className="modal-form" onSubmit={(event) => { event.preventDefault(); onSave(role, status) }}>
        <label className="form-field"><span>Participation role (optional)</span><input className="field-control" value={role} onChange={(event) => setRole(event.target.value)} /></label>
        <label className="form-field"><span>Participation status (optional)</span><input className="field-control" value={status} onChange={(event) => setStatus(event.target.value)} /></label>
        <div className="modal-actions">
          <button type="button" className="button button-outline" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Saving…' : 'Save Changes'}</button>
        </div>
      </form>
    </Modal>
  )
}

export function buildMonthCards(voteMonths: VoteMonth[]): MonthCardData[] {
  return voteMonths
    .map((month) => {
      const artistIds = new Set(month.songs.flatMap((song) => song.artists.map((artist) => artist.id)))
      return {
        id: month.id,
        key: `${month.year}-${String(month.month).padStart(2, '0')}`,
        label: formatMonth(month.month, month.year),
        month,
        totalVotes: month.songs.reduce((sum, song) => sum + song.voteCount, 0),
        participatingArtists: artistIds.size,
        completedSongs: month.songs.filter((song) => song.status === 'completed').length,
        ongoingSongs: month.songs.filter((song) => song.status !== 'completed' && song.status !== 'cancelled').length,
      }
    })
    .sort((a, b) => b.key.localeCompare(a.key))
}

export function formatMonth(month: number, year: number): string {
  const names = ['January','February','March','April','May','June','July','August','September','October','November','December']
  return `${names[month - 1]} ${year}`
}

export default VoteStatisticsPage
