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
    <Modal title="Export PJ projects" description="Download project data as an Excel workbook." onClose={onClose}>
      <div className="modal-form">
        <label className="form-field">
          <span>Export range</span>
          <select className="field-control" value={scope} onChange={(event) => setScope(event.target.value as 'all' | 'month')}>
            <option value="all">All projects</option>
            <option value="month">Projects starting in a month</option>
          </select>
        </label>
        {scope === 'month' && (
          <label className="form-field">
            <span>Start month</span>
            <input
              className="field-control"
              type="month"
              value={month}
              onChange={(event) => setMonth(event.target.value)}
              aria-label="Choose project start month to export"
            />
          </label>
        )}
        <p className="field-hint">
          {scope === 'all'
            ? `${projects.length} project${projects.length === 1 ? '' : 's'} will be included.`
            : `${projects.filter((project) => project.startDate.startsWith(month)).length} project(s) start in this month.`}
          {' '}Member names are included using their current profiles.
        </p>
        <div className="modal-actions">
          <button type="button" className="button button-outline" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="button button-primary"
            onClick={() => onExport(scope === 'month' ? month : undefined)}
            disabled={scope === 'month' && !month}
          >
            Download Excel
          </button>
        </div>
      </div>
    </Modal>
  )
}

export default ProjectExportModal
