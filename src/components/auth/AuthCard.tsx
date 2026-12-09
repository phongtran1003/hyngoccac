import type { ReactNode } from 'react'

type AuthCardProps = {
  title: string
  subtitle: string
  children: ReactNode
  footer: ReactNode
}

function AuthCard({ title, subtitle, children, footer }: AuthCardProps) {
  return (
    <section className="auth-card" aria-labelledby="auth-title">
      <div className="auth-card-heading">
        <span className="auth-eyebrow">Hy Ngọc Các</span>
        <h1 id="auth-title">{title}</h1>
        <p>{subtitle}</p>
      </div>
      {children}
      <div className="auth-card-footer">{footer}</div>
    </section>
  )
}

export default AuthCard
