import { format, parseISO } from 'date-fns'
import { vi } from 'date-fns/locale'
import { Users, ExternalLink } from 'lucide-react'
import type { Artist, TikTokRelease } from '../../../dashboard/types'
import Avatar from '../../../components/shared/Avatar'
import Modal from '../../../components/shared/Modal'

interface TikTokReleaseDetailModalProps {
  release: TikTokRelease
  members: Artist[]
  canEdit: boolean
  onClose: () => void
  onEdit: () => void
}

function TikTokReleaseDetailModal({
  release,
  members,
  canEdit,
  onClose,
  onEdit,
}: TikTokReleaseDetailModalProps) {
  const participants = members.filter((member) => release.memberIds.includes(member.id))
  const statusLabel: Record<string, string> = {
    pending: 'Chờ xử lý',
    preparing: 'Đang chuẩn bị video',
    ready: 'Sẵn sàng đăng',
    published: 'Đã đăng TikTok',
    cancelled: 'Không phát hành',
  }

  return (
    <Modal title={release.songName} description="Chi tiết phát hành TikTok" onClose={onClose} size="lg">
      <div className="project-detail-content">
        <div className="detail-status-line">
          <span className={`status-badge status-${release.status}`}>
            {statusLabel[release.status] ?? release.status}
          </span>
          <span className="detail-participants">
            <Users size={15} /> {participants.length} người tham gia
          </span>
        </div>

        <div className="detail-info-grid">
          <div>
            <span className="detail-field-label">Tên bài hát</span>
            <strong>{release.songName}</strong>
          </div>
          <div>
            <span className="detail-field-label">Trạng thái phát hành</span>
            <span className={`status-badge status-${release.status}`}>
              {statusLabel[release.status] ?? release.status}
            </span>
          </div>
          <div>
            <span className="detail-field-label">Người phụ trách</span>
            <strong>{release.assignedToName ?? 'Chưa chỉ định'}</strong>
          </div>
          <div>
            <span className="detail-field-label">Ngày hoàn thành PJ</span>
            <strong>
              {release.completedAt ? format(parseISO(release.completedAt), 'd MMM yyyy', { locale: vi }) : '—'}
            </strong>
          </div>
          <div>
            <span className="detail-field-label">Ngày đăng TikTok</span>
            <strong>
              {release.publishedAt ? format(parseISO(release.publishedAt), 'd MMM yyyy', { locale: vi }) : '—'}
            </strong>
          </div>
          {release.tiktokUrl && (
            <div>
              <span className="detail-field-label">Link TikTok</span>
              <a
                href={release.tiktokUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="detail-tiktok-link"
              >
                <ExternalLink size={14} /> Mở video TikTok
              </a>
            </div>
          )}
          {release.notes && (
            <div>
              <span className="detail-field-label">Ghi chú nội bộ</span>
              <p className="detail-notes">{release.notes}</p>
            </div>
          )}
        </div>

        <div className="detail-members">
          <h3>Thành viên tham gia</h3>
          {participants.map((member) => (
            <div className="detail-member-row" key={member.id}>
              <Avatar name={member.stageName} src={member.avatarUrl ?? member.accountAvatarUrl ?? undefined} />
              <span>
                <strong>{member.stageName}</strong>
                <small>{member.username ? `@${member.username}` : 'Chưa liên kết tài khoản'}</small>
              </span>
            </div>
          ))}
          {!participants.length && <p className="empty-note">Chưa có nghệ sĩ nào tham gia PJ này.</p>}
        </div>

        <div className="detail-project-info">
          <h3>Thông tin dự án gốc</h3>
          <div className="detail-member-row">
            <span><strong>Mã PJ:</strong></span>
            <span>{release.projectId}</span>
          </div>
          <div className="detail-member-row">
            <span><strong>Ngày bắt đầu:</strong></span>
            <span>{format(parseISO(release.startDate), 'd MMM yyyy', { locale: vi })}</span>
          </div>
          <div className="detail-member-row">
            <span><strong>Deadline:</strong></span>
            <span>{format(parseISO(release.deadline), 'd MMM yyyy', { locale: vi })}</span>
          </div>
          <div className="detail-member-row">
            <span><strong>Trạng thái PJ:</strong></span>
            <span>{release.projectCompleted ? 'Hoàn thành' : 'Chưa hoàn thành'}</span>
          </div>
        </div>
      </div>
      <div className="modal-actions">
        <button type="button" className="button button-outline" onClick={onClose}>
          Đóng
        </button>
        {canEdit && <button type="button" className="button button-primary" onClick={onEdit}>Chỉnh sửa phát hành</button>}
      </div>
    </Modal>
  )
}

export default TikTokReleaseDetailModal