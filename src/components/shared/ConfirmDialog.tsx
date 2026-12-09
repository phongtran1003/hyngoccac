import { AlertTriangle } from 'lucide-react'
import Modal from './Modal'

interface ConfirmDialogProps {
  title: string
  message: string
  confirmLabel?: string
  onCancel: () => void
  onConfirm: () => void
  busy?: boolean
}

function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Delete',
  onCancel,
  onConfirm,
  busy = false,
}: ConfirmDialogProps) {
  return (
    <Modal title={title} onClose={onCancel}>
      <div className="confirm-content">
        <span className="confirm-icon"><AlertTriangle size={20} /></span>
        <p>{message}</p>
      </div>
      <div className="modal-actions">
        <button type="button" className="button button-outline" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="button button-danger" onClick={onConfirm} disabled={busy}>
          {busy ? 'Deleting…' : confirmLabel}
        </button>
      </div>
    </Modal>
  )
}

export default ConfirmDialog
