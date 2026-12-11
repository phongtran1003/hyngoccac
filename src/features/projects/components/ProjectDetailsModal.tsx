import { format, parseISO } from 'date-fns'
import { vi } from 'date-fns/locale'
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
    <Modal title={project.songName} description="Tổng quan PJ" onClose={onClose}>
      <div className="project-detail-content">
        <div className="detail-status-line">
          <span className={`status-badge status-${status}`}>{status === 'in-progress' ? 'Đang thực hiện' : status === 'overdue' ? 'Quá hạn' : 'Hoàn thành'}</span>
          <span className="detail-participants"><Users size={15} /> {participants.length} người tham gia</span>
        </div>
        <div className="detail-progress">
          <div><strong>Tiến độ hoàn thành</strong><span>{project.completed || project.progress >= 100 ? 100 : project.progress}%</span></div>
          <div className="progress-track"><span style={{ width: `${project.completed ? 100 : project.progress}%` }} /></div>
        </div>
        <div className="detail-date-grid">
          <div><CalendarDays size={16} /><span>Bắt đầu</span><strong>{format(parseISO(project.startDate), 'd MMM yyyy', { locale: vi })}</strong></div>
          <div><CalendarDays size={16} /><span>Deadline</span><strong>{format(parseISO(project.deadline), 'd MMM yyyy', { locale: vi })}</strong></div>
        </div>
        <div className="detail-members">
          <h3>Thành viên tham gia</h3>
          {participants.map((member) => (
            <div className="detail-member-row" key={member.id}>
              <Avatar name={member.stageName} src={member.avatarUrl ?? undefined} />
              <span><strong>{member.stageName}</strong><small>{member.username ? `@${member.username}` : 'Chưa liên kết tài khoản'}</small></span>
            </div>
          ))}
          {!participants.length && <p className="empty-note">Chưa có nghệ sĩ nào tham gia PJ này.</p>}
        </div>
      </div>
      <div className="modal-actions">
        <button type="button" className="button button-outline" onClick={onClose}>Đóng</button>
        {canEdit && <button type="button" className="button button-primary" onClick={onEdit}>Sửa PJ</button>}
      </div>
    </Modal>
  )
}

export default ProjectDetailsModal
