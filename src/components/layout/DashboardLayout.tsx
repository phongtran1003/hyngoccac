import { useState } from 'react'
import { Outlet, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from '../../dashboard/useAuth'
import Header from './Header'
import Sidebar from './Sidebar'

function DashboardLayout() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  if (!user) return null

  const handleSignOut = async () => {
    try {
      await signOut()
      navigate('/login', { replace: true })
      toast.success('You have signed out.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not sign out. Please try again.')
    }
  }

  return (
    <div className={`dashboard-frame${collapsed ? ' sidebar-is-collapsed' : ''}`}>
      <Sidebar
        user={user}
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        onToggleCollapsed={() => setCollapsed((value) => !value)}
        onCloseMobile={() => setMobileOpen(false)}
        onSignOut={handleSignOut}
      />
      <div className="dashboard-main">
        <Header
          user={user}
          onOpenMenu={() => { setCollapsed(false); setMobileOpen(true) }}
          onSignOut={handleSignOut}
        />
        <main className="dashboard-content">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

export default DashboardLayout
