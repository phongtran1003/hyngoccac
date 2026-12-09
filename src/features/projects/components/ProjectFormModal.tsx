import { zodResolver } from '@hookform/resolvers/zod'
import { format, addDays, parseISO } from 'date-fns'
import { useEffect, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import type { Artist, MusicProject } from '../../../dashboard/types'
import { projectSchema, type ProjectFormValues } from '../schemas/project.schema'
import Modal from '../../../components/shared/Modal'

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

  const submit = handleSubmit(async (values) => {
    await onSave(values)
  })

  return (
    <Modal
      title={project ? 'Edit PJ' : 'Add New PJ'}
      description="Bring the people, deadlines, and progress for a song together."
      onClose={onClose}
      size="lg"
    >
      <form className="modal-form" onSubmit={(event) => void submit(event)}>
        <label className="form-field">
          <span>Song Name</span>
          <input className={`field-control${errors.songName ? ' has-error' : ''}`} placeholder="Enter song name" {...register('songName')} />
          {errors.songName && <small className="field-error">{errors.songName.message}</small>}
        </label>

        <Controller
          name="memberIds"
          control={control}
          render={({ field }) => (
            <div className="form-field">
              <span className="form-label">Participating Members</span>
              <MemberPicker members={members} noun="artist" value={field.value} onChange={field.onChange} error={errors.memberIds?.message} />
            </div>
          )}
        />
        <div className="form-grid-two">
          <label className="form-field">
            <span>PJ Start Date</span>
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
            <span>Completion Progress</span>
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
            aria-label="Completion progress"
          />
          <span className="field-hint">Move the slider to reflect the latest progress.</span>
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
          <span><strong>Mark as completed</strong><small>Completed songs are always shown at 100%.</small></span>
        </label>
        <div className="modal-actions">
          <button type="button" className="button button-outline" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="button button-primary" disabled={busy}>
            {busy ? 'Saving…' : project ? 'Save Changes' : 'Create PJ'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

import MemberPicker from './MemberPicker'

export default ProjectFormModal
