import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { format, parseISO } from 'date-fns'
import { useEffect, useMemo, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import type { MusicProject } from '../../../dashboard/types'
import { listMembers } from '../../members/services/member.service'
import { tiktokReleaseSchema, type TikTokReleaseFormValues } from '../schemas/tiktok-release.schema'
import Modal from '../../../components/shared/Modal'
import MemberPicker from '../../projects/components/MemberPicker'

interface TikTokReleaseFormModalProps {
  release?: { id: string; projectId: string; songName: string; status: string; assignedTo: string | null; notes: string | null; tiktokUrl: string | null; publishedAt: string | null } | null
  // Moi PJ da hoan thanh (ke ca PJ da co ban ghi phat hanh do trigger tu tao).
  projects?: (Pick<MusicProject, 'id' | 'songName'> & { hasRelease?: boolean })[]
  projectsLoading?: boolean
  projectsError?: boolean
  busy?: boolean
  onClose: () => void
  onSave: (values: TikTokReleaseFormValues & { projectId: string; releaseId: string | null }) => Promise<void>
}

// DB tra timestamptz dang ISO (co timezone), input datetime-local can dang gio dia phuong.
function toDateTimeLocalValue(iso: string | null): string | null {
  if (!iso) return null
  const date = parseISO(iso)
  return Number.isNaN(date.getTime()) ? null : format(date, "yyyy-MM-dd'T'HH:mm")
}

function TikTokReleaseFormModal({
  release,
  projects = [],
  projectsLoading = false,
  projectsError = false,
  busy = false,
  onClose,
  onSave,
}: TikTokReleaseFormModalProps) {
  const { data: allMembers = [], isLoading: membersLoading } = useQuery({
    queryKey: ['members'],
    queryFn: listMembers,
  })
  const [selectedProjectId, setSelectedProjectId] = useState(release?.projectId ?? '')
  const [projectError, setProjectError] = useState('')
  // Chua chon tay thi mac dinh lay PJ dau tien trong danh sach.
  const createProjectId = selectedProjectId || projects[0]?.id || ''
  const selectedProject = projects.find((project) => project.id === createProjectId)

  const availableMembers = useMemo(
    () => allMembers.filter((m) => m.status === 'active'),
    [allMembers]
  )

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<TikTokReleaseFormValues>({
    resolver: zodResolver(tiktokReleaseSchema),
    defaultValues: {
      status: 'pending',
      assignedTo: null,
      notes: null,
      tiktokUrl: null,
      publishedAt: null,
    },
  })

  const status = useWatch({ control, name: 'status' })

  useEffect(() => {
    reset(
      release
        ? {
            status: release.status as TikTokReleaseFormValues['status'],
            assignedTo: release.assignedTo,
            notes: release.notes ?? null,
            tiktokUrl: release.tiktokUrl ?? null,
            publishedAt: toDateTimeLocalValue(release.publishedAt),
          }
        : {
            status: 'pending',
            assignedTo: null,
            notes: null,
            tiktokUrl: null,
            publishedAt: null,
          }
    )
  }, [release, reset])

  const submit = handleSubmit(async (values) => {
    const projectId = release?.projectId ?? createProjectId
    if (!projectId) {
      setProjectError('Chưa có PJ đã hoàn thành nào đang chờ phát hành. Hãy hoàn thành một PJ ở trang Quản lý PJ trước.')
      return
    }
    await onSave({
      ...values,
      projectId,
      releaseId: release?.id ?? null,
    })
  })

  return (
    <Modal
      title={release ? 'Chỉnh sửa phát hành TikTok' : 'Tạo bản ghi phát hành'}
      description="Cập nhật trạng thái, người phụ trách, ghi chú và link video TikTok."
      onClose={onClose}
      size="lg"
    >
      <form className="modal-form" onSubmit={(event) => void submit(event)}>
        {release ? (
          <div className="form-field">
            <span className="form-label">Tên bài hát</span>
            <input
              className="field-control"
              value={release.songName}
              readOnly
              aria-label="Tên bài hát"
            />
            <p className="field-hint">Dự án gốc: {release.songName}</p>
          </div>
        ) : (
          <label className="form-field">
            <span className="form-label">PJ đã hoàn thành</span>
            <select
              className={`field-control${projectError ? ' has-error' : ''}`}
              value={createProjectId}
              onChange={(event) => {
                setSelectedProjectId(event.target.value)
                setProjectError('')
              }}
              aria-label="Chọn PJ đã hoàn thành"
            >
              <option value="">
                {projectsLoading
                  ? 'Đang tải PJ đã hoàn thành…'
                  : projectsError
                    ? 'Không tải được danh sách PJ'
                    : projects.length
                      ? 'Chọn bài hát đã hoàn thành PJ…'
                      : 'Chưa có PJ hoàn thành nào'}
              </option>
              {projects.map((project) => (
                <option value={project.id} key={project.id}>
                  {project.songName}{project.hasRelease ? ' — đã có bản ghi phát hành' : ''}
                </option>
              ))}
            </select>
            {projectError && <small className="field-error">{projectError}</small>}
            {projectsLoading ? (
              <p className="field-hint">Đang tải danh sách PJ đã hoàn thành…</p>
            ) : projectsError ? (
              <p className="field-hint">Chưa tải được danh sách PJ. Hãy đóng form này và tải lại trang rồi thử lại.</p>
            ) : !projects.length ? (
              <p className="field-hint">Chưa có PJ nào được đánh dấu hoàn thành. Hãy vào Quản lý PJ, bật "Đánh dấu hoàn thành" (tiến độ 100%) cho một bài hát trước.</p>
            ) : selectedProject?.hasRelease ? (
              <p className="field-hint">PJ này đã có bản ghi phát hành (được tạo tự động khi hoàn thành) — lưu sẽ cập nhật bản ghi đó.</p>
            ) : (
              <p className="field-hint">Danh sách gồm mọi PJ đã hoàn thành; PJ đã có bản ghi sẽ được cập nhật khi lưu.</p>
            )}
          </label>
        )}

        <label className="form-field">
          <span>Trạng thái phát hành</span>
          <select
            className={`field-control${errors.status ? ' has-error' : ''}`}
            {...register('status')}
          >
            <option value="pending">Chờ xử lý</option>
            <option value="preparing">Đang chuẩn bị video</option>
            <option value="ready">Sẵn sàng đăng</option>
            <option value="published">Đã đăng TikTok</option>
            <option value="cancelled">Không phát hành</option>
          </select>
          {errors.status && <small className="field-error">{errors.status.message}</small>}
        </label>

        <label className="form-field">
          <span className="form-label">Người phụ trách chuẩn bị video</span>
          <Controller
            name="assignedTo"
            control={control}
            render={({ field }) => (
              <MemberPicker
                members={availableMembers}
                noun="member"
                value={field.value ? [field.value] : []}
                onChange={(ids) => field.onChange(ids[0] ?? null)}
                error={errors.assignedTo?.message}
              />
            )}
          />
          {membersLoading && <span className="field-hint">Đang tải danh sách thành viên…</span>}
        </label>

        <label className="form-field">
          <span>Ghi chú nội bộ</span>
          <textarea
            className={`field-control field-textarea${errors.notes ? ' has-error' : ''}`}
            placeholder="Nhập ghi chú nội bộ về quá trình chuẩn bị…"
            {...register('notes')}
          />
          {errors.notes && <small className="field-error">{errors.notes.message}</small>}
        </label>

        <label className="form-field">
          <span>Link TikTok</span>
          <input
            className={`field-control${errors.tiktokUrl ? ' has-error' : ''}`}
            type="url"
            placeholder="https://www.tiktok.com/@user/video/..."
            {...register('tiktokUrl')}
          />
          {errors.tiktokUrl && <small className="field-error">{errors.tiktokUrl.message}</small>}
          <p className="field-hint">Bắt buộc khi trạng thái là "Đã đăng TikTok".</p>
        </label>

        <label className="form-field">
          <span>Ngày đăng TikTok</span>
          <input
            className={`field-control${errors.publishedAt ? ' has-error' : ''}`}
            type="datetime-local"
            {...register('publishedAt')}
          />
          {errors.publishedAt && <small className="field-error">{errors.publishedAt.message}</small>}
          <p className="field-hint">Bắt buộc khi trạng thái là "Đã đăng TikTok".</p>
        </label>

        <div className="modal-actions">
          <button type="button" className="button button-outline" onClick={onClose} disabled={busy}>
            Hủy
          </button>
          <button type="submit" className="button button-primary" disabled={busy || (!release && !projects.length)}>
            {busy ? 'Đang lưu…' : release ? 'Cập nhật' : 'Tạo bản ghi'}
          </button>
        </div>
        {status === 'published' && (
          <p className="field-hint">Trạng thái "Đã đăng TikTok" cần cả link video và ngày đăng.</p>
        )}
      </form>
    </Modal>
  )
}

export default TikTokReleaseFormModal
