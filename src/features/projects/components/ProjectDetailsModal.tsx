import { format, parseISO } from 'date-fns'
import { CalendarDays, Users } from 'lucide-react'
import type { Artist, MusicProject } from '../../../dashboard/types'
import { getProjectStatus } from '../services/project.service'
import Avatar from '../../../components/shared/Avatar'
import Modal from '../../../components/shared/Modal'

interface ProjectDetailsModalProps {
  project: MusicProject
  members: Artist[]
  canEdit: boolean
  onClose: () => void
  onEdit: () => void
}

function ProjectDetailsModal({ project, members, canEdit, onClose, onEdit }: ProjectDetailsModalProps) {
  const status = getProjectStatus(project)
  const participants = members.filter((member) => project.memberIds.includes(member.id))

  return (
    <Modal title={project.songName} description="Project overview" onClose={onClose}>
      <div className="project-detail-content">
        <div className="detail-status-line">
          <span className={`status-badge status-${status}`}>{status === 'in-progress' ? 'In Progress' : status === 'overdue' ? 'Overdue' : 'Completed'}</span>
          <span className="detail-participants"><Users size={15} /> {participants.length} participants</span>
        </div>
        <div className="detail-progress">
          <div><strong>Completion progress</strong><span>{project.completed || project.progress >= 100 ? 100 : project.progress}%</span></div>
          <div className="progress-track"><span style={{ width: `${project.completed ? 100 : project.progress}%` }} /></div>
        </div>
        <div className="detail-date-grid">
          <div><CalendarDays size={16} /><span>Started</span><strong>{format(parseISO(project.startDate), 'MMM d, yyyy')}</strong></div>
          <div><CalendarDays size={16} /><span>Deadline</span><strong>{format(parseISO(project.deadline), 'MMM d, yyyy')}</strong></div>
        </div>
        <div className="detail-members">
          <h3>Participating members</h3>
          {participants.map((member) => (
            <div className="detail-member-row" key={member.id}>
              <Avatar name={member.stageName} src={member.avatarUrl ?? undefined} />
              <span><strong>{member.stageName}</strong><small>{member.username ? `@${member.username}` : 'Account not linked'}</small></span>
            </div>
          ))}
          {!participants.length && <p className="empty-note">No artists are attached to this PJ.</p>}
        </div>
      </div>
      <div className="modal-actions">
        <button type="button" className="button button-outline" onClick={onClose}>Close</button>
        {canEdit && <button type="button" className="button button-primary" onClick={onEdit}>Edit PJ</button>}
      </div>
    </Modal>
  )
}

export default ProjectDetailsModal
