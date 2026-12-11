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
      'Open this site in Safari (other browsers cannot install apps on iOS).',
      'Tap the Share button (square with an up arrow) at the bottom of the screen.',
      'Scroll down and tap “Add to Home Screen”.',
      'Keep the name “HNC” and tap “Add”.',
      'Open HNC from your Home Screen like a normal app.',
    ],
  },
  android: {
    title: 'Android (Chrome)',
    steps: [
      'Open this site in Chrome.',
      'Tap the ⋮ menu at the top right.',
      'Tap “Install app” (or “Add to Home screen”).',
      'Confirm by tapping “Install”.',
      'Open HNC from your Home screen or app drawer.',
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
      title="Install HNC app"
      description={
        installed
          ? 'HNC is already installed on this device.'
          : detected === 'other'
            ? 'Choose your device to see how to install HNC.'
            : `We detected ${detected === 'ios' ? 'iOS' : 'Android'} on your device.`
      }
      onClose={onClose}
    >
      <div className="modal-form">
        <div className="segmented-control" role="tablist" aria-label="Device">
          {(['ios', 'android'] as const).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={`button ${tab === key ? 'button-primary' : 'button-outline'}`}
              onClick={() => setTab(key)}
            >
              {key === 'ios' ? 'iOS' : 'Android'}{detected === key ? ' (your device)' : ''}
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
          <button type="button" className="button button-outline" onClick={onClose}>Close</button>
          {installEvent && !installed && (
            <button type="button" className="button button-primary" onClick={() => void install()}>Install now</button>
          )}
        </div>
      </div>
    </Modal>
  )
}

export default InstallGuideModal
