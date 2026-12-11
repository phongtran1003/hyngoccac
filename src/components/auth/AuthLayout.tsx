import { AudioLines, Music2 } from 'lucide-react'
import type { ReactNode } from 'react'

type AuthLayoutProps = {
  children: ReactNode
}

function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <main className="auth-shell">
      <aside className="auth-art" aria-label="Hy Ngọc Các community">
        <div className="art-topline">
          <div className="brand-mark">
            <img src="/373.jpg" alt="Hy Ngọc Các" />
          </div>
          <span>Hy Ngọc Các</span>
        </div>
        <div className="art-content">
          <div className="art-composition" aria-hidden="true">
            <div className="record record-one" />
            <div className="record record-two" />
            <div className="art-orbit orbit-one" />
            <div className="art-orbit orbit-two" />
            <div className="music-note note-one"><Music2 size={26} /></div>
            <div className="music-note note-two"><Music2 size={18} /></div>
            <div className="music-note note-three"><Music2 size={15} /></div>
            <div className="sound-bars">
              {[18, 30, 48, 36, 58, 42, 66, 50, 36, 56, 32, 46, 22].map((height, index) => (
                <span key={index} style={{ height: `${height}px` }} />
              ))}
            </div>
            <div className="art-caption">
              <span className="caption-dot" />
              <span>In sync, together</span>
            </div>
          </div>
          <p className="art-kicker">MAKE SPACE FOR THE MUSIC</p>
          <h2>Good things happen when we play together.</h2>
          <p className="art-description">
            Your home for the songs, ideas, and people that make your Hy Ngọc Các feel like yours.
          </p>
        </div>
        <div className="art-bottomline">
          <span>Made for your Hy Ngọc Các</span>
          <span className="art-bottom-icon"><AudioLines size={17} /></span>
        </div>
      </aside>
      <section className="auth-panel">
        <div className="mobile-brand">
          <div className="brand-mark"><img src="/373.jpg" alt="Hy Ngọc Các" /></div>
          <span>Hy Ngọc Các</span>
        </div>
        {children}
        <p className="auth-privacy-note">A private space for your music community.</p>
      </section>
    </main>
  )
}

export default AuthLayout
