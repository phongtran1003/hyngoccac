import { useEffect, useState } from 'react'
import Modal from './Modal'

type Platform = 'ios' | 'android' | 'other'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function detectPlatform(): Platform {
  const ua = navigator.userAgent
  // iPadOS 13+ reports itself as a Mac with touch support.
  const iPadOS = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1
  if (/iPhone|iPad|iPod/i.test(ua) || iPadOS) return 'ios'
  if (/Android/i.test(ua)) return 'android'
  return 'other'
}

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

const guides: Record<'ios' | 'android', { title: string; steps: string[] }> = {
  ios: {
    title: 'iPhone / iPad (Safari)',
    steps: [
      'Mở trang web này bằng Safari (các trình duyệt khác không thể cài ứng dụng trên iOS).',
      'Nhấn nút Chia sẻ (hình vuông có mũi tên hướng lên) ở cuối màn hình.',
      'Cuộn xuống và nhấn “Thêm vào Màn hình chính”.',
      'Giữ nguyên tên “HNC” và nhấn “Thêm”.',
      'Mở HNC từ Màn hình chính như một ứng dụng bình thường.',
    ],
  },
  android: {
    title: 'Android (Chrome)',
    steps: [
      'Mở trang web này bằng Chrome.',
      'Nhấn menu ⋮ ở góc trên bên phải.',
      'Nhấn “Cài đặt ứng dụng” (hoặc “Thêm vào Màn hình chính”).',
      'Xác nhận bằng cách nhấn “Cài đặt”.',
      'Mở HNC từ Màn hình chính hoặc ngăn ứng dụng.',
    ],
  },
}

function InstallGuideModal({ onClose }: { onClose: () => void }) {
  const detected = detectPlatform()
  const [tab, setTab] = useState<'ios' | 'android'>(detected === 'other' ? 'android' : detected)
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null)
  const installed = isStandalone()
  const guide = guides[tab]

  useEffect(() => {
    const handler = (event: Event) => {
      event.preventDefault()
      setInstallEvent(event as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  const install = async () => {
    if (!installEvent) return
    await installEvent.prompt()
    await installEvent.userChoice
    setInstallEvent(null)
  }

  return (
    <Modal
      title="Cài đặt ứng dụng HNC"
      description={
        installed
          ? 'HNC đã được cài đặt trên thiết bị này.'
          : detected === 'other'
            ? 'Chọn thiết bị của bạn để xem cách cài đặt HNC.'
            : `Chúng tôi phát hiện thiết bị của bạn dùng ${detected === 'ios' ? 'iOS' : 'Android'}.`
      }
      onClose={onClose}
    >
      <div className="modal-form">
        <div className="segmented-control" role="tablist" aria-label="Thiết bị">
          {(['ios', 'android'] as const).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={`button ${tab === key ? 'button-primary' : 'button-outline'}`}
              onClick={() => setTab(key)}
            >
              {key === 'ios' ? 'iOS' : 'Android'}{detected === key ? ' (thiết bị của bạn)' : ''}
            </button>
          ))}
        </div>

        <div className="install-guide">
          <strong>{guide.title}</strong>
          <ol>
            {guide.steps.map((step) => <li key={step}>{step}</li>)}
          </ol>
        </div>

        <div className="modal-actions">
          <button type="button" className="button button-outline" onClick={onClose}>Đóng</button>
          {installEvent && !installed && (
            <button type="button" className="button button-primary" onClick={() => void install()}>Cài đặt ngay</button>
          )}
        </div>
      </div>
    </Modal>
  )
}

export default InstallGuideModal
