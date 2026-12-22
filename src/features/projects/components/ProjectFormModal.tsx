import { zodResolver } from '@hookform/resolvers/zod'
import { format, addDays, parseISO } from 'date-fns'
import { RotateCcw } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import Avatar from '../../../components/shared/Avatar'
import type { Artist, MusicProject } from '../../../dashboard/types'
import { projectSchema, type ProjectFormValues } from '../schemas/project.schema'
import Modal from '../../../components/shared/Modal'
import { listProjects } from '../services/project.service'
import { listVoteStatistics } from '../../vote-statistics/services/vote-statistics.service'

interface ProjectFormModalProps {
  members: Artist[]
  project?: MusicProject | null
  busy?: boolean
  canRevokeVoiceApproval: boolean
  onClose: () => void
  onSave: (values: ProjectFormValues) => Promise<void>
  onRevokeVoiceApproval: (projectId: string, artistId: string) => Promise<boolean>
}

function ProjectFormModal({
  members,
  project,
  busy = false,
  canRevokeVoiceApproval,
  onClose,
  onSave,
  onRevokeVoiceApproval,
}: ProjectFormModalProps) {
  const [today] = useState(() => format(new Date(), 'yyyy-MM-dd'))
  const [revokingArtistId, setRevokingArtistId] = useState<string | null>(null)
  const [locallyRevokedArtistIds, setLocallyRevokedArtistIds] = useState<Set<string>>(() => new Set())
  const [revokeTarget, setRevokeTarget] = useState<Artist | null>(null)
  const initialDeadline = format(addDays(parseISO(today), 7), 'yyyy-MM-dd')
  const {
    register,
    handleSubmit,
    control,
    getValues,
    setValue,
    reset,
    formState: { errors },
  } = useForm<ProjectFormValues>({
    resolver: zodResolver(projectSchema),
    defaultValues: {
      songName: '',
      memberIds: [],
      manualVoiceApprovedMemberIds: [],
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
  const votedArtistIds = useMemo(
    () => new Set((selectedVoteSong?.voters ?? []).flatMap((voter) => voter.artistId ? [voter.artistId] : [])),
    [selectedVoteSong],
  )
  const voters = useMemo(
    () => members.filter((member) => member.status === 'active' && votedArtistIds.has(member.id)),
    [members, votedArtistIds],
  )
  const selectedMemberIds = useWatch({ control, name: 'memberIds' }) ?? []

  useEffect(() => {
    reset(
      project
        ? {
            songName: project.songName,
            memberIds: project.memberIds,
            manualVoiceApprovedMemberIds: project.manualVoiceApprovedMemberIds,
            startDate: project.startDate,
            deadline: project.deadline,
            progress: project.progress,
            completed: project.completed || project.progress >= 100,
          }
        : {
            songName: '',
            memberIds: [],
            manualVoiceApprovedMemberIds: [],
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
    const artistIds = new Set((song?.voters ?? []).flatMap((voter) => voter.artistId ? [voter.artistId] : []))
    setValue(
      'memberIds',
      members.filter((member) => member.status === 'active' && artistIds.has(member.id)).map((member) => member.id),
      { shouldValidate: true },
    )
  }

  const submit = handleSubmit(async (values) => {
    await onSave({
      ...values,
      manualVoiceApprovedMemberIds: project
        ? values.manualVoiceApprovedMemberIds.filter((id) => values.memberIds.includes(id))
        : [],
    })
  })

  const confirmVoiceRevocation = async () => {
    if (!project || !revokeTarget) return
    const artistId = revokeTarget.id
    setRevokingArtistId(artistId)
    try {
      if (await onRevokeVoiceApproval(project.id, artistId)) {
        setValue(
          'manualVoiceApprovedMemberIds',
          getValues('manualVoiceApprovedMemberIds').filter((id) => id !== artistId),
        )
        setLocallyRevokedArtistIds((current) => new Set(current).add(artistId))
        setRevokeTarget(null)
      }
    } finally {
      setRevokingArtistId(null)
    }
  }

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
                {source === 'vote' && !project && selectedVoteSong ? ` (${voters.length} nghệ sĩ đã vote)` : ''}
              </span>
              {source === 'vote' && !project && !selectedVoteSong ? (
                <span className="field-hint">Hãy chọn bài hát Vote trước để tải danh sách người bình chọn.</span>
              ) : (
                <MemberPicker
                  members={members}
                  noun="artist"
                  value={field.value}
                  onChange={field.onChange}
                  error={errors.memberIds?.message}
                />
              )}
              {source === 'vote' && !project && selectedVoteSong && (
                <span className="field-hint">
                  Đã tự chọn {voters.length} nghệ sĩ từ lượt vote. Bạn có thể thêm hoặc bỏ chọn nghệ sĩ khác.
                </span>
              )}
            </div>
          )}
        />
        {project && (
          <Controller
            name="manualVoiceApprovedMemberIds"
            control={control}
            render={({ field }) => {
              const selectedMembers = members.filter((member) => selectedMemberIds.includes(member.id))
              const recordingApprovedIds = new Set(project.recordingApprovedMemberIds)
              const approvedCount = selectedMembers.filter((member) =>
                !locallyRevokedArtistIds.has(member.id)
                && (field.value.includes(member.id) || recordingApprovedIds.has(member.id)),
              ).length

              return (
                <section className="project-voice-approval" aria-label="Duyệt voice cho thành viên PJ">
                  <div className="project-voice-approval-heading">
                    <strong>Duyệt voice thủ công</strong>
                    <span>{approvedCount}/{selectedMembers.length} đã duyệt</span>
                  </div>
                  <p className="field-hint">
                    Có thể đánh dấu nghệ sĩ chưa có tài khoản; khi họ liên kết nghệ sĩ sau này, trạng thái duyệt sẽ được đồng bộ.
                  </p>
                  {selectedMembers.length ? (
                    <div className="project-voice-approval-list">
                      {selectedMembers.map((member) => {
                        const locallyRevoked = locallyRevokedArtistIds.has(member.id)
                        const manuallyApproved = field.value.includes(member.id) && !locallyRevoked
                        const recordingApproved = recordingApprovedIds.has(member.id) && !locallyRevoked
                        const approvalExists = manuallyApproved || recordingApproved
                        return (
                          <div className="project-voice-approval-row" key={member.id}>
                            <label className="project-voice-approval-toggle">
                              <input
                                type="checkbox"
                                checked={approvalExists}
                                disabled={busy || recordingApproved}
                                onChange={(event) => {
                                  const next = new Set(field.value)
                                  if (event.target.checked) next.add(member.id)
                                  else next.delete(member.id)
                                  field.onChange([...next])
                                }}
                              />
                              <Avatar name={member.stageName} src={member.avatarUrl ?? undefined} size="sm" />
                              <span className="project-voice-approval-name">{member.stageName}</span>
                              <span className="project-voice-approval-account">
                                {member.username ? `@${member.username}` : 'Chưa liên kết tài khoản'}
                              </span>
                              <small>
                                {recordingApproved
                                  ? 'Đã duyệt bản ghi voice'
                                  : manuallyApproved
                                    ? 'Admin đã duyệt'
                                    : 'Chưa duyệt'}
                              </small>
                            </label>
                            {canRevokeVoiceApproval && approvalExists && (
                              <button
                                type="button"
                                className="project-voice-revoke-button"
                                disabled={busy || revokingArtistId === member.id}
                                onClick={() => setRevokeTarget(member)}
                              >
                                <RotateCcw size={13} />
                                Gỡ duyệt
                              </button>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  ) : (
                    <span className="field-hint">Chọn thành viên tham gia PJ để đánh dấu duyệt.</span>
                  )}
                  {revokeTarget && (
                    <div className="project-voice-revoke-confirm" role="group" aria-label="Xác nhận gỡ duyệt voice">
                      <p>
                        Gỡ duyệt voice của <strong>{revokeTarget.stageName}</strong> và cho phép thu, gửi lại?
                        Lịch sử bản ghi cũ vẫn được giữ.
                      </p>
                      <div>
                        <button
                          type="button"
                          className="button button-outline"
                          disabled={revokingArtistId !== null}
                          onClick={() => setRevokeTarget(null)}
                        >
                          Hủy
                        </button>
                        <button
                          type="button"
                          className="button button-danger"
                          disabled={revokingArtistId !== null}
                          onClick={() => void confirmVoiceRevocation()}
                        >
                          {revokingArtistId === revokeTarget.id ? 'Đang gỡ…' : 'Gỡ duyệt & yêu cầu thu lại'}
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              )
            }}
          />
        )}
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
        <div className="prototype-note">
          Tiến độ PJ tự động tính theo số thành viên đã được duyệt ghi âm.
          {project ? ` Hiện tại: ${project.progress}%.` : ' PJ mới bắt đầu ở 0%.'}
        </div>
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
