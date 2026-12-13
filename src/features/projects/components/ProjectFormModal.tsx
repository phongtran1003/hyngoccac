import { zodResolver } from '@hookform/resolvers/zod'
import { format, addDays, parseISO } from 'date-fns'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import type { Artist, MusicProject } from '../../../dashboard/types'
import { projectSchema, type ProjectFormValues } from '../schemas/project.schema'
import Modal from '../../../components/shared/Modal'
import { listProjects } from '../services/project.service'
import { listVoteStatistics } from '../../vote-statistics/services/vote-statistics.service'

interface ProjectFormModalProps {
  members: Artist[]
  project?: MusicProject | null
  busy?: boolean
  onClose: () => void
  onSave: (values: ProjectFormValues) => Promise<void>
}

function ProjectFormModal({ members, project, busy = false, onClose, onSave }: ProjectFormModalProps) {
  const [today] = useState(() => format(new Date(), 'yyyy-MM-dd'))
  const initialDeadline = format(addDays(parseISO(today), 7), 'yyyy-MM-dd')
  const {
    register,
    handleSubmit,
    control,
    setValue,
    reset,
    formState: { errors },
  } = useForm<ProjectFormValues>({
    resolver: zodResolver(projectSchema),
    defaultValues: {
      songName: '',
      memberIds: [],
      startDate: today,
      deadline: initialDeadline,
      progress: 0,
      completed: false,
    },
  })
  const [source, setSource] = useState<'manual' | 'vote'>('manual')
  const [voteSongId, setVoteSongId] = useState('')
  const { data: voteMonths = [], isLoading: votesLoading } = useQuery({
    queryKey: ['vote-statistics'],
    queryFn: listVoteStatistics,
    enabled: source === 'vote',
  })
  const { data: existingProjects = [] } = useQuery({
    queryKey: ['projects'],
    queryFn: listProjects,
    enabled: source === 'vote',
  })
  const normalizeName = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ')
  // Vote songs that already exist as a PJ (matched by song name) are hidden.
  const availableMonths = useMemo(() => {
    const used = new Set(existingProjects.map((item) => normalizeName(item.songName)))
    return voteMonths
      .map((month) => ({ ...month, songs: month.songs.filter((song) => !used.has(normalizeName(song.title))) }))
      .filter((month) => month.songs.length > 0)
  }, [voteMonths, existingProjects])
  const voteSongs = useMemo(() => availableMonths.flatMap((month) => month.songs), [availableMonths])
  const selectedVoteSong = voteSongs.find((song) => song.id === voteSongId)
  const voters = useMemo(
    () => (selectedVoteSong?.artists ?? []).map((artist) => ({ ...artist, status: 'active' as const })),
    [selectedVoteSong],
  )
  const progress = useWatch({ control, name: 'progress' })
  const completed = useWatch({ control, name: 'completed' })

  useEffect(() => {
    reset(
      project
        ? {
            songName: project.songName,
            memberIds: project.memberIds,
            startDate: project.startDate,
            deadline: project.deadline,
            progress: project.progress,
            completed: project.completed || project.progress >= 100,
          }
        : {
            songName: '',
            memberIds: [],
            startDate: today,
            deadline: initialDeadline,
            progress: 0,
            completed: false,
          },
    )
  }, [project, reset, today, initialDeadline])

  const changeSource = (next: 'manual' | 'vote') => {
    setSource(next)
    setVoteSongId('')
    setValue('songName', '')
    setValue('memberIds', [], { shouldValidate: false })
  }

  const chooseVoteSong = (songId: string) => {
    setVoteSongId(songId)
    const song = voteSongs.find((item) => item.id === songId)
    setValue('songName', song?.title ?? '', { shouldValidate: true })
    setValue('memberIds', song ? song.artists.map((artist) => artist.id) : [], { shouldValidate: true })
  }

  const submit = handleSubmit(async (values) => {
    await onSave(values)
  })

  return (
    <Modal
      title={project ? 'Sửa PJ' : 'Thêm PJ mới'}
      description="Tập hợp thành viên, deadline và tiến độ của một bài hát."
      onClose={onClose}
      size="lg"
    >
      <form className="modal-form" onSubmit={(event) => void submit(event)}>
        {!project && (
          <div className="form-field">
            <span className="form-label">Nguồn bài hát</span>
            <div className="segmented-control" role="radiogroup" aria-label="Nguồn bài hát">
              <button type="button" role="radio" aria-checked={source === 'manual'} className={`button ${source === 'manual' ? 'button-primary' : 'button-outline'}`} onClick={() => changeSource('manual')}>Nhập thủ công</button>
              <button type="button" role="radio" aria-checked={source === 'vote'} className={`button ${source === 'vote' ? 'button-primary' : 'button-outline'}`} onClick={() => changeSource('vote')}>Từ Vote</button>
            </div>
          </div>
        )}

        {source === 'vote' && !project ? (
          <label className="form-field">
            <span>Tên bài hát</span>
            <select
              className={`field-control${errors.songName ? ' has-error' : ''}`}
              value={voteSongId}
              disabled={votesLoading}
              onChange={(event) => chooseVoteSong(event.target.value)}
            >
              <option value="">{votesLoading ? 'Đang tải bài hát Vote…' : 'Chọn bài hát từ Vote'}</option>
              {availableMonths.map((month) => (
                <optgroup key={month.id} label={`${String(month.month).padStart(2, '0')}/${month.year}`}>
                  {month.songs.map((song) => (
                    <option key={song.id} value={song.id}>{song.title} ({song.voteCount} phiếu)</option>
                  ))}
                </optgroup>
              ))}
            </select>
            {errors.songName && <small className="field-error">{errors.songName.message}</small>}
          </label>
        ) : (
          <label className="form-field">
            <span>Tên bài hát</span>
            <input className={`field-control${errors.songName ? ' has-error' : ''}`} placeholder="Nhập tên bài hát" {...register('songName')} />
            {errors.songName && <small className="field-error">{errors.songName.message}</small>}
          </label>
        )}

        <Controller
          name="memberIds"
          control={control}
          render={({ field }) => (
            <div className="form-field">
              <span className="form-label">
                Thành viên tham gia
                {source === 'vote' && !project && selectedVoteSong ? ` (${voters.length} người bình chọn)` : ''}
              </span>
              {source === 'vote' && !project && !selectedVoteSong ? (
                <span className="field-hint">Hãy chọn bài hát Vote trước để tải danh sách người bình chọn.</span>
              ) : (
                <MemberPicker
                  members={source === 'vote' && !project ? voters : members}
                  noun="artist"
                  value={field.value}
                  onChange={field.onChange}
                  error={errors.memberIds?.message}
                />
              )}
            </div>
          )}
        />
        <div className="form-grid-two">
          <label className="form-field">
            <span>Ngày bắt đầu PJ</span>
            <input className={`field-control${errors.startDate ? ' has-error' : ''}`} type="date" {...register('startDate')} />
            {errors.startDate && <small className="field-error">{errors.startDate.message}</small>}
          </label>
          <label className="form-field">
            <span>Deadline</span>
            <input className={`field-control${errors.deadline ? ' has-error' : ''}`} type="date" {...register('deadline')} />
            {errors.deadline && <small className="field-error">{errors.deadline.message}</small>}
          </label>
        </div>
        <div className="form-field">
          <div className="range-label">
            <span>Tiến độ hoàn thành</span>
            <strong>{completed ? 100 : progress}%</strong>
          </div>
          <input
            className="progress-range"
            type="range"
            min="0"
            max="100"
            step="1"
            value={completed ? 100 : progress}
            disabled={completed}
            onChange={(event) => setValue('progress', Number(event.target.value), { shouldValidate: true })}
            aria-label="Tiến độ hoàn thành"
          />
          <span className="field-hint">Kéo thanh trượt để cập nhật tiến độ mới nhất.</span>
        </div>
        <label className="switch-row">
          <input
            type="checkbox"
            checked={completed}
            onChange={(event) => {
              const isCompleted = event.target.checked
              setValue('completed', isCompleted, { shouldValidate: true })
              if (isCompleted) setValue('progress', 100, { shouldValidate: true })
              else if (progress === 100) setValue('progress', 0, { shouldValidate: true })
            }}
          />
          <span className="switch-track" aria-hidden="true" />
          <span><strong>Đánh dấu hoàn thành</strong><small>Bài hát đã hoàn thành luôn hiển thị 100% và được đưa vào Phát hành TikTok.</small></span>
        </label>
        <div className="modal-actions">
          <button type="button" className="button button-outline" onClick={onClose} disabled={busy}>Hủy</button>
          <button type="submit" className="button button-primary" disabled={busy}>
            {busy ? 'Đang lưu…' : project ? 'Lưu thay đổi' : 'Tạo PJ'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

import MemberPicker from './MemberPicker'

export default ProjectFormModal
