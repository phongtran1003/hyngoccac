import { useState } from 'react'
import { format } from 'date-fns'
import type { MusicProject } from '../../../dashboard/types'
import Modal from '../../../components/shared/Modal'

interface ProjectExportModalProps {
  projects: MusicProject[]
  onClose: () => void
  onExport: (month?: string) => void
}

function ProjectExportModal({ projects, onClose, onExport }: ProjectExportModalProps) {
  const [scope, setScope] = useState<'all' | 'month'>('all')
  const [month, setMonth] = useState(() => format(new Date(), 'yyyy-MM'))

  return (
    <Modal title="Xuất danh sách PJ" description="Tải dữ liệu PJ dưới dạng file Excel." onClose={onClose}>
      <div className="modal-form">
        <label className="form-field">
          <span>Phạm vi xuất</span>
          <select className="field-control" value={scope} onChange={(event) => setScope(event.target.value as 'all' | 'month')}>
            <option value="all">Tất cả PJ</option>
            <option value="month">PJ bắt đầu trong một tháng</option>
          </select>
        </label>
        {scope === 'month' && (
          <label className="form-field">
            <span>Tháng bắt đầu</span>
            <input
              className="field-control"
              type="month"
              value={month}
              onChange={(event) => setMonth(event.target.value)}
              aria-label="Chọn tháng bắt đầu của PJ cần xuất"
            />
          </label>
        )}
        <p className="field-hint">
          {scope === 'all'
            ? `Sẽ xuất ${projects.length} PJ.`
            : `${projects.filter((project) => project.startDate.startsWith(month)).length} PJ bắt đầu trong tháng này.`}
          {' '}Tên thành viên được lấy theo hồ sơ hiện tại.
        </p>
        <div className="modal-actions">
          <button type="button" className="button button-outline" onClick={onClose}>Hủy</button>
          <button
            type="button"
            className="button button-primary"
            onClick={() => onExport(scope === 'month' ? month : undefined)}
            disabled={scope === 'month' && !month}
          >
            Tải Excel
          </button>
        </div>
      </div>
    </Modal>
  )
}

export default ProjectExportModal
