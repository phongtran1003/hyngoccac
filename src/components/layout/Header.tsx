import { Bell, ChevronDown, Menu, Search, Settings, UserRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { formatDistanceToNow } from 'date-fns'
import { vi } from 'date-fns/locale'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import type { AppUser } from '../../dashboard/types'
import { isSupabaseConfigured } from '../../lib/supabase/client'
import {
  disableDevicePushNotifications,
  enableDevicePushNotifications,
  getDevicePushState,
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  subscribeToNotifications,
  syncDevicePushSubscription,
  type DevicePushState,
} from '../../features/notifications/services/notification.service'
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
  const [pushState, setPushState] = useState<DevicePushState | 'checking'>(
    () => isSupabaseConfigured() ? 'checking' : 'unsupported',
  )
  const [pushBusy, setPushBusy] = useState(false)
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const title = pageTitles[pathname]
    ?? (pathname.startsWith('/dashboard/vote-statistics') ? 'Thống kê Vote' : 'Tổng quan')

  const unreadQuery = useQuery({
    queryKey: ['notifications', user.id, 'unread-count'],
    queryFn: () => getUnreadNotificationCount(user.id),
    enabled: isSupabaseConfigured(),
  })
  const notificationsQuery = useQuery({
    queryKey: ['notifications', user.id, 'list'],
    queryFn: () => listNotifications(user.id),
    enabled: notificationsOpen && isSupabaseConfigured(),
  })
  const unreadCount = unreadQuery.data ?? 0

  useEffect(() => {
    let active = true
    let unsubscribe: (() => void) | undefined
    if (!isSupabaseConfigured()) return

    void (async () => {
      const state = await getDevicePushState()
      if (state === 'enabled') {
        try {
          await syncDevicePushSubscription()
        } catch (error) {
          if (active) {
            toast.error(error instanceof Error ? error.message : 'Không thể đồng bộ đăng ký thông báo.')
          }
        }
      }
      if (active) setPushState(state)
    })().catch((error: unknown) => {
      if (active) {
        setPushState('unsupported')
        toast.error(error instanceof Error ? error.message : 'Không thể kiểm tra cài đặt thông báo.')
      }
    })

    void subscribeToNotifications(user.id, () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications', user.id] })
    }).then((cleanup) => {
      if (active) unsubscribe = cleanup
      else cleanup()
    }).catch((error: unknown) => {
      if (active) toast.error(error instanceof Error ? error.message : 'Không thể kết nối thông báo trực tiếp.')
    })

    return () => {
      active = false
      unsubscribe?.()
    }
  }, [queryClient, user.id])

  const handlePushToggle = async () => {
    setPushBusy(true)
    try {
      if (pushState === 'enabled') {
        await disableDevicePushNotifications()
        setPushState('disabled')
        toast.success('Đã tắt thông báo trên thiết bị này.')
      } else {
        await enableDevicePushNotifications()
        setPushState('enabled')
        toast.success('Đã bật thông báo trên thiết bị này.')
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể cập nhật thông báo trên thiết bị.')
      try {
        setPushState(await getDevicePushState())
      } catch {
        setPushState('unsupported')
      }
    } finally {
      setPushBusy(false)
    }
  }

  const handleMarkAllRead = async () => {
    try {
      await markAllNotificationsRead(user.id)
      await queryClient.invalidateQueries({ queryKey: ['notifications', user.id] })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể đánh dấu đã đọc.')
    }
  }

  const handleNotificationClick = async (notificationId: string, url: string) => {
    try {
      await markNotificationRead(user.id, notificationId)
      await queryClient.invalidateQueries({ queryKey: ['notifications', user.id] })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể cập nhật trạng thái thông báo.')
    } finally {
      setNotificationsOpen(false)
      navigate(url)
    }
  }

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
            aria-label={unreadCount > 0 ? `Thông báo, ${unreadCount} chưa đọc` : 'Thông báo'}
            aria-expanded={notificationsOpen}
            onClick={() => {
              setNotificationsOpen((open) => !open)
              setUserMenuOpen(false)
            }}
          >
            <Bell size={19} />
            {unreadCount > 0 && <span className="notification-count">{unreadCount > 99 ? '99+' : unreadCount}</span>}
          </button>
          {notificationsOpen && (
            <div className="header-popover notification-popover">
              <div className="notification-popover-heading">
                <div>
                  <strong>Thông báo</strong>
                  <span>{unreadCount} chưa đọc</span>
                </div>
                {unreadCount > 0 && (
                  <button type="button" onClick={() => void handleMarkAllRead()}>Đọc tất cả</button>
                )}
              </div>
              {pushState === 'denied' ? (
                <p className="notification-push-note">Quyền thông báo đang bị chặn. Hãy bật lại trong cài đặt trình duyệt hoặc thiết bị.</p>
              ) : pushState === 'unsupported' ? (
                <p className="notification-push-note">Thiết bị hoặc trình duyệt này chưa hỗ trợ thông báo đẩy.</p>
              ) : (
                <button
                  type="button"
                  className="notification-push-toggle"
                  disabled={pushBusy || pushState === 'checking'}
                  onClick={() => void handlePushToggle()}
                >
                  {pushBusy || pushState === 'checking'
                    ? 'Đang cập nhật…'
                    : pushState === 'enabled' ? 'Tắt thông báo trên thiết bị này' : 'Bật thông báo trên thiết bị này'}
                </button>
              )}
              {notificationsQuery.isLoading ? (
                <p className="notification-empty">Đang tải thông báo…</p>
              ) : notificationsQuery.isError ? (
                <p className="notification-error">
                  {notificationsQuery.error instanceof Error
                    ? notificationsQuery.error.message
                    : 'Không thể tải thông báo.'}
                </p>
              ) : notificationsQuery.data?.length ? (
                <div className="notification-list">
                  {notificationsQuery.data.map((notification) => (
                    <button
                      type="button"
                      key={notification.id}
                      className={`notification-item${notification.readAt ? '' : ' is-unread'}`}
                      onClick={() => void handleNotificationClick(notification.id, notification.url)}
                    >
                      <strong>{notification.title}</strong>
                      <span>{notification.body}</span>
                      <time dateTime={notification.createdAt}>
                        {formatDistanceToNow(new Date(notification.createdAt), { addSuffix: true, locale: vi })}
                      </time>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="notification-empty">Chưa có thông báo mới.</p>
              )}
              <p className="notification-push-note">Trên iPhone/iPad, hãy thêm ứng dụng vào Màn hình chính để nhận push.</p>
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
