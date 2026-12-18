import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import type { ReactNode } from 'react'
import { Toaster } from 'sonner'
import Providers from './app/Providers'
import DashboardLayout from './components/layout/DashboardLayout'
import { hasPermission } from './dashboard/permissions'
import { getAccountAccessMessage } from './dashboard/access-state'
import type { PermissionPage } from './dashboard/types'
import { useAuth } from './dashboard/useAuth'
import { isSupabaseConfigured } from './lib/supabase/client'
import LoginPage from './pages/auth/LoginPage'
import RegisterPage from './pages/auth/RegisterPage'
import AccountAccessPage from './pages/auth/AccountAccessPage'
import './dashboard/dashboard.css'

const DashboardHome = lazy(() => import('./pages/dashboard/DashboardHome'))
const MembersPage = lazy(() => import('./features/members/pages/MembersPage'))
const ArtistsPage = lazy(() => import('./features/artists/pages/ArtistsPage'))
const ProjectsPage = lazy(() => import('./features/projects/pages/ProjectsPage'))
const SettingsPage = lazy(() => import('./features/settings/pages/SettingsPage'))
const RolesPage = lazy(() => import('./features/roles/pages/RolesPage'))
const AccountApprovalsPage = lazy(() => import('./features/accounts/pages/AccountApprovalsPage'))
const StorageUsagePage = lazy(() => import('./features/storage-usage/pages/StorageUsagePage'))
const VoteStatisticsPage = lazy(() => import('./features/vote-statistics/pages/VoteStatisticsPage'))
const TikTokReleasesPage = lazy(() => import('./features/tiktok-releases/pages/TikTokReleasesPage'))
const MyRecordingsPage = lazy(() => import('./features/recordings/pages/MyRecordingsPage'))
const VoiceReviewPage = lazy(() => import('./features/recordings/pages/VoiceReviewPage'))
const VotingPage = lazy(() => import('./features/voting/pages/VotingPage'))

function PageLoading() {
  return <div className="page-loading"><span className="spinner" />Đang tải trang…</div>
}

function RequireAuth() {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) {
    return <main className="auth-restoring"><span className="spinner" />Đang khôi phục phiên đăng nhập Hy Ngọc Các…</main>
  }
  if (!user) {
    const redirect = `${location.pathname}${location.search}${location.hash}`
    return <Navigate to={`/login?redirect=${encodeURIComponent(redirect)}`} replace />
  }
  if (getAccountAccessMessage(user)) return <Navigate to="/account-status" replace />
  return <Outlet />
}

function RequirePagePermission({ page, children }: { page: PermissionPage; children: ReactNode }) {
  const { user } = useAuth()
  return user && hasPermission(user, page, 'view')
    ? children
    : <div className="dashboard-page"><h1>Truy cập bị hạn chế</h1><p>Vai trò của bạn không có quyền xem trang này.</p></div>
}

function RequireRoleAdmin({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  return user?.isAdmin && isSupabaseConfigured()
    ? children
    : <div className="dashboard-page"><h1>Truy cập bị hạn chế</h1><p>Quản lý vai trò yêu cầu tài khoản quản trị viên Supabase đã được cấu hình.</p></div>
}

function RequireApprovalManager({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  return user && (user.role === 'admin' || user.role === 'qtv') && isSupabaseConfigured()
    ? children
    : <div className="dashboard-page"><h1>Truy cập bị hạn chế</h1><p>Chỉ Admin hoặc QTV mới có thể duyệt đăng ký tài khoản.</p></div>
}

function AuthCallbackRedirect() {
  const { user, loading } = useAuth()
  if (loading) return <main className="auth-restoring"><span className="spinner" />Đang xác minh email của bạn…</main>
  return user ? <Navigate to="/dashboard" replace /> : <Navigate to="/login" replace />
}

function AppRoutes() {
  return (
    <>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/auth/callback" element={<AuthCallbackRedirect />} />
        <Route path="/account-status" element={<AccountAccessPage />} />
        <Route element={<RequireAuth />}>
          <Route element={<DashboardLayout />}>
            <Route path="/vote" element={<Suspense fallback={<PageLoading />}><VotingPage /></Suspense>} />
            <Route path="/vote/:monthKey" element={<Suspense fallback={<PageLoading />}><VotingPage /></Suspense>} />
            <Route path="/vote/:monthKey/:songId" element={<Suspense fallback={<PageLoading />}><VotingPage /></Suspense>} />
          </Route>
          <Route path="/dashboard" element={<DashboardLayout />}>
            <Route index element={<RequirePagePermission page="dashboard"><Suspense fallback={<PageLoading />}><DashboardHome /></Suspense></RequirePagePermission>} />
            <Route path="projects" element={<RequirePagePermission page="projects"><Suspense fallback={<PageLoading />}><ProjectsPage /></Suspense></RequirePagePermission>} />
            <Route path="vote-statistics" element={<RequirePagePermission page="vote_statistics"><Suspense fallback={<PageLoading />}><VoteStatisticsPage /></Suspense></RequirePagePermission>} />
            <Route path="vote-statistics/:monthKey" element={<RequirePagePermission page="vote_statistics"><Suspense fallback={<PageLoading />}><VoteStatisticsPage /></Suspense></RequirePagePermission>} />
            <Route path="vote-statistics/:monthKey/:songId" element={<RequirePagePermission page="vote_statistics"><Suspense fallback={<PageLoading />}><VoteStatisticsPage /></Suspense></RequirePagePermission>} />
            <Route path="members" element={<RequirePagePermission page="members"><Suspense fallback={<PageLoading />}><MembersPage /></Suspense></RequirePagePermission>} />
            <Route path="artists" element={<RequirePagePermission page="members"><Suspense fallback={<PageLoading />}><ArtistsPage /></Suspense></RequirePagePermission>} />
            <Route path="settings" element={<RequirePagePermission page="settings"><Suspense fallback={<PageLoading />}><SettingsPage /></Suspense></RequirePagePermission>} />
            <Route path="roles" element={<RequireRoleAdmin><Suspense fallback={<PageLoading />}><RolesPage /></Suspense></RequireRoleAdmin>} />
            <Route path="storage" element={<RequireRoleAdmin><Suspense fallback={<PageLoading />}><StorageUsagePage /></Suspense></RequireRoleAdmin>} />
            <Route path="approvals" element={<RequireApprovalManager><Suspense fallback={<PageLoading />}><AccountApprovalsPage /></Suspense></RequireApprovalManager>} />
            <Route path="tiktok-releases" element={<RequirePagePermission page="tiktok_releases"><Suspense fallback={<PageLoading />}><TikTokReleasesPage /></Suspense></RequirePagePermission>} />
            <Route path="recordings" element={<RequirePagePermission page="recordings"><Suspense fallback={<PageLoading />}><MyRecordingsPage /></Suspense></RequirePagePermission>} />
            <Route path="recordings/requests" element={<RequirePagePermission page="voice_review"><Suspense fallback={<PageLoading />}><VoiceReviewPage /></Suspense></RequirePagePermission>} />
          </Route>
        </Route>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
      <Toaster position="top-center" richColors mobileOffset={{ top: 84, left: 12, right: 12 }} />
    </>
  )
}

function App() {
  return (
    <BrowserRouter>
      <Providers>
        <AppRoutes />
      </Providers>
    </BrowserRouter>
  )
}

export default App
