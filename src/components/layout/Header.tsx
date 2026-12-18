import { Bell, ChevronDown, Menu, Search, Settings, UserRound } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import type { AppUser } from '../../dashboard/types'
import Avatar from '../shared/Avatar'

const pageTitles: Record<string, string> = {
  '/dashboard': 'Tổng quan',
  '/dashboard/projects': 'Quản lý PJ',
  '/dashboard/members': 'Thành viên',
  '/dashboard/artists': 'Nghệ sĩ',
  '/dashboard/settings': 'Cài đặt',
  '/dashboard/vote-statistics': 'Thống kê Vote',
}

interface HeaderProps {
  user: AppUser
  onOpenMenu: () => void
  onSignOut: () => void
}

function Header({ user, onOpenMenu, onSignOut }: HeaderProps) {
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const { pathname } = useLocation()
  const title = pageTitles[pathname]
    ?? (pathname.startsWith('/dashboard/vote-statistics') ? 'Thống kê Vote' : 'Tổng quan')

  return (
    <header className="app-header">
      <div className="header-title-group">
        <button className="mobile-menu-button icon-button" aria-label="Mở menu điều hướng" onClick={onOpenMenu}>
          <Menu size={20} />
        </button>
        <div className="header-breadcrumb">
          <span>Hy Ngọc Các</span>
          <span className="breadcrumb-divider">/</span>
          <strong>{title}</strong>
        </div>
      </div>
      <div className="header-tools">
        <label className="header-search">
          <Search size={17} />
          <input type="search" placeholder="Tìm kiếm trong không gian làm việc" aria-label="Tìm kiếm trong không gian làm việc" />
          <kbd>⌘ K</kbd>
        </label>
        <div className="header-popover-wrap">
          <button
            className="icon-button notification-button"
            aria-label="Thông báo"
            aria-expanded={notificationsOpen}
            onClick={() => {
              setNotificationsOpen((open) => !open)
              setUserMenuOpen(false)
            }}
          >
            <Bell size={19} />
            <span className="notification-dot" />
          </button>
          {notificationsOpen && (
            <div className="header-popover notification-popover">
              <strong>Bạn đã xem hết thông báo</strong>
              <p>Hoạt động mới về dự án và thành viên sẽ hiển thị tại đây.</p>
            </div>
          )}
        </div>
        <div className="header-popover-wrap">
          <button
            className="header-user-button"
            aria-expanded={userMenuOpen}
            onClick={() => {
              setUserMenuOpen((open) => !open)
              setNotificationsOpen(false)
            }}
          >
            <Avatar name={user.stageName} src={user.avatarUrl ?? undefined} size="sm" />
            <span className="header-user-name">{user.stageName}</span>
            <ChevronDown size={15} />
          </button>
          {userMenuOpen && (
            <div className="header-popover user-popover">
              <div className="popover-user">
                <div className="popover-user-identity">
                  <Avatar name={user.stageName} src={user.avatarUrl ?? undefined} size="sm" />
                  <div>
                    <strong>{user.stageName}</strong>
                    <span>{user.roleName}</span>
                  </div>
                </div>
                <span>{user.email}</span>
              </div>
              <Link to="/dashboard/settings" onClick={() => setUserMenuOpen(false)}>
                <UserRound size={16} /> Hồ sơ của tôi
              </Link>
              <Link to="/dashboard/settings" onClick={() => setUserMenuOpen(false)}>
                <Settings size={16} /> Cài đặt
              </Link>
              <button onClick={onSignOut}>Đăng xuất</button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}

export default Header
