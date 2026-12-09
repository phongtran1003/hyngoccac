import type { ReactNode } from 'react'

interface PageHeaderProps {
  title: string
  subtitle: string
  actions?: ReactNode
}

function PageHeader({ title, subtitle, actions }: PageHeaderProps) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {actions && <div className="page-heading-actions">{actions}</div>}
    </div>
  )
}

export default PageHeader
