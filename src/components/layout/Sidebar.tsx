import {
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  LogOut,
  Music2,
  Settings,
  ShieldCheck,
  Users,
  Mic2,
  X,
  BarChart3,
  Database,
  Download,
} from 'lucide-react'
import { useState } from 'react'
import { NavLink } from 'react-router-dom'
import { hasPermission } from '../../dashboard/permissions'
import type { PermissionPage } from '../../dashboard/types'
import type { AppUser } from '../../dashboard/types'
import { isSupabaseConfigured } from '../../lib/supabase/client'
import Avatar from '../shared/Avatar'
import InstallGuideModal from '../shared/InstallGuideModal'

const navigation: {
  label: string
  to: string
  Icon: typeof LayoutDashboard
  end: boolean
  page?: PermissionPage
  adminOnly?: boolean
  approvalManagerOnly?: boolean
}[] = [
  { label: 'Dashboard', to: '/dashboard', Icon: LayoutDashboard, end: true, page: 'dashboard' },
  { label: 'PJ Management', to: '/dashboard/projects', Icon: Music2, end: false, page: 'projects' },
  { label: 'Vote Statistics', to: '/dashboard/vote-statistics', Icon: BarChart3, end: false, page: 'vote_statistics' },
  { label: 'House Members', to: '/dashboard/members', Icon: Users, end: false, page: 'members' },
  { label: 'Account Approvals', to: '/dashboard/approvals', Icon: ShieldCheck, end: false, approvalManagerOnly: true },
  { label: 'Artists', to: '/dashboard/artists', Icon: Mic2, end: false, page: 'members' },
  { label: 'Settings', to: '/dashboard/settings', Icon: Settings, end: false, page: 'settings' },
  { label: 'Storage', to: '/dashboard/storage', Icon: Database, end: false, adminOnly: true },
  { label: 'Roles & Permissions', to: '/dashboard/roles', Icon: ShieldCheck, end: false, adminOnly: true },
]

interface SidebarProps {
  user: AppUser
  collapsed: boolean
  mobileOpen: boolean
  onToggleCollapsed: () => void
  onCloseMobile: () => void
  onSignOut: () => void
}

function Sidebar({
  user,
  collapsed,
  mobileOpen,
  onToggleCollapsed,
  onCloseMobile,
  onSignOut,
}: SidebarProps) {
  const [installOpen, setInstallOpen] = useState(false)
  const visibleNavigation = navigation.filter(({ page, adminOnly, approvalManagerOnly }) => {
    if (adminOnly) return user.isAdmin && isSupabaseConfigured()
    if (approvalManagerOnly) {
      return (user.role === 'admin' || user.role === 'qtv') && isSupabaseConfigured()
    }
    return page ? hasPermission(user, page, 'view') : false
  })

  return (
    <>
      {mobileOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={onCloseMobile} />}
      <aside className={`app-sidebar${collapsed ? ' is-collapsed' : ''}${mobileOpen ? ' is-open' : ''}`}>
        <div className="sidebar-brand">
          <div className="sidebar-brand-mark"><img src="/373.jpg" alt="Hy Ngọc Các" /></div>
          {!collapsed && <span>Hy Ngọc Các <strong>Manager</strong></span>}
          <button className="mobile-close icon-button" aria-label="Close navigation" onClick={onCloseMobile}>
            <X size={18} />
          </button>
        </div>
        <p className="sidebar-caption">{!collapsed && 'WORKSPACE'}</p>
        <nav className="sidebar-nav" aria-label="Dashboard navigation">
          {visibleNavigation.map(({ label, to, Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              title={collapsed ? label : undefined}
              className={({ isActive }) => `sidebar-link${isActive ? ' is-active' : ''}`}
              onClick={onCloseMobile}
            >
              <Icon size={19} strokeWidth={1.8} />
              {!collapsed && <span>{label}</span>}
            </NavLink>
          ))}
          <button
            type="button"
            className="sidebar-link"
            title={collapsed ? 'Install app' : undefined}
            onClick={() => { setInstallOpen(true); onCloseMobile() }}
          >
            <Download size={19} strokeWidth={1.8} />
            {!collapsed && <span>Install App</span>}
          </button>
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-profile">
            <Avatar name={user.stageName} src={user.avatarUrl ?? undefined} size="sm" />
            {!collapsed && (
              <div className="sidebar-profile-copy">
                <strong>{user.stageName}</strong>
                <span>{user.roleName}</span>
              </div>
            )}
          </div>
          <button className="sidebar-link sidebar-logout" onClick={onSignOut} title={collapsed ? 'Sign out' : undefined}>
            <LogOut size={18} />
            {!collapsed && <span>Sign out</span>}
          </button>
          <button
            type="button"
            className="sidebar-collapse"
            onClick={onToggleCollapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
            {!collapsed && <span>Collapse menu</span>}
          </button>
        </div>
      </aside>
      {installOpen && <InstallGuideModal onClose={() => setInstallOpen(false)} />}
    </>
  )
}

export default Sidebar
