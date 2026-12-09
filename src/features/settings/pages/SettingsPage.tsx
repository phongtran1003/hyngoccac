import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, Laptop, Moon, Sun } from 'lucide-react'
import { hasPermission } from '../../../dashboard/permissions'
import { useAuth } from '../../../dashboard/useAuth'
import { useTheme } from '../../../dashboard/useTheme'
import type { ThemePreference } from '../../../dashboard/types'
import Avatar from '../../../components/shared/Avatar'
import PasswordInput from '../../../components/auth/PasswordInput'
import { isSupabaseConfigured } from '../../../lib/supabase/client'
import { changePassword, saveProfile } from '../services/settings.service'
import { passwordChangeSchema, profileSchema, type PasswordChangeValues, type ProfileFormValues } from '../schemas/settings.schema'

const themeChoices: { value: ThemePreference; label: string; description: string; Icon: typeof Sun }[] = [
  { value: 'light', label: 'Light Mode', description: 'A bright, calm workspace', Icon: Sun },
  { value: 'dark', label: 'Dark Mode', description: 'Easy on the eyes after hours', Icon: Moon },
  { value: 'system', label: 'System Default', description: 'Follow your device settings', Icon: Laptop },
]

function SettingsPage() {
  const { user, updateUser, signOut } = useAuth()
  const canEditSettings = hasPermission(user, 'settings', 'edit')
  const { preference, setPreference } = useTheme()
  const navigate = useNavigate()
  const [savingProfile, setSavingProfile] = useState(false)
  const [savingPassword, setSavingPassword] = useState(false)
  const profileForm = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { username: user?.username ?? '', email: user?.email ?? '', stageName: user?.stageName ?? '' },
  })
  const passwordForm = useForm<PasswordChangeValues>({
    resolver: zodResolver(passwordChangeSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  })

  useEffect(() => {
    profileForm.reset({ username: user?.username ?? '', email: user?.email ?? '', stageName: user?.stageName ?? '' })
  }, [profileForm, user])

  const savePersonalInformation = async (values: ProfileFormValues) => {
    if (!user || !canEditSettings) return
    setSavingProfile(true)
    try {
      const updatedUser = await saveProfile(user, values)
      updateUser(updatedUser)
      toast.success('Personal information saved.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save your profile.')
    } finally {
      setSavingProfile(false)
    }
  }

  const saveNewPassword = async (values: PasswordChangeValues) => {
    setSavingPassword(true)
    try {
      await changePassword(values)
      passwordForm.reset()
      toast.success('Your password has been updated.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update your password.')
    } finally {
      setSavingPassword(false)
    }
  }

  const handleSignOut = async () => {
    try {
      await signOut()
      navigate('/login', { replace: true })
      toast.success('You have signed out.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not sign out.')
    }
  }

  return (
    <div className="dashboard-page settings-page">
      <div className="page-heading"><div><h1>Settings</h1><p>Personalize your space and account preferences.</p></div></div>
      <div className="settings-layout">
        <div className="settings-main">
          <section className="settings-card">
            <header className="settings-card-heading"><div><h2>Personal information</h2><p>How you appear to your Hy Ngọc Các.</p></div></header>
            <form className="settings-form" onSubmit={(event) => void profileForm.handleSubmit(savePersonalInformation)(event)}>
              <div className="profile-avatar-row">
                <Avatar name={user?.stageName ?? 'Member'} src={user?.avatarUrl ?? undefined} size="lg" />
                <div><strong>Profile avatar</strong><span>A linked Artist profile can share its avatar with this account.</span></div>
                <span className="avatar-local-tag">{user?.avatarUrl ? 'Image' : 'Initials'}</span>
              </div>
              <div className="settings-form-grid">
                <label className="form-field"><span>Username</span><input className={`field-control${profileForm.formState.errors.username ? ' has-error' : ''}`} autoComplete="username" readOnly={!canEditSettings} {...profileForm.register('username')} />{profileForm.formState.errors.username && <small className="field-error">{profileForm.formState.errors.username.message}</small>}</label>
                <label className="form-field"><span>Email</span><input className={`field-control${profileForm.formState.errors.email ? ' has-error' : ''}`} type="email" autoComplete="email" readOnly={!canEditSettings} {...profileForm.register('email')} />{profileForm.formState.errors.email && <small className="field-error">{profileForm.formState.errors.email.message}</small>}</label>
                <label className="form-field"><span>Stage Name</span><input className={`field-control${profileForm.formState.errors.stageName ? ' has-error' : ''}`} autoComplete="nickname" readOnly={!canEditSettings} {...profileForm.register('stageName')} />{profileForm.formState.errors.stageName && <small className="field-error">{profileForm.formState.errors.stageName.message}</small>}</label>
              </div>
              <div className="settings-save-row"><span>{canEditSettings ? isSupabaseConfigured() ? 'Changes apply to your account profile.' : 'Demo changes are saved in this browser.' : 'Your role can view but not edit account details.'}</span>{canEditSettings && <button type="submit" className="button button-primary" disabled={savingProfile}>{savingProfile ? 'Saving…' : 'Save Changes'}</button>}</div>
            </form>
          </section>

          {canEditSettings && <section className="settings-card">
            <header className="settings-card-heading"><div><h2>Appearance</h2><p>Choose the look that feels right for your studio.</p></div></header>
            <div className="theme-choices" role="radiogroup" aria-label="Color theme">
              {themeChoices.map(({ value, label, description, Icon }) => (
                <button key={value} className={`theme-choice${preference === value ? ' is-selected' : ''}`} role="radio" aria-checked={preference === value} onClick={() => setPreference(value)}>
                  <span className="theme-choice-icon"><Icon size={18} /></span>
                  <span><strong>{label}</strong><small>{description}</small></span>
                  {preference === value && <Check size={17} className="theme-check" />}
                </button>
              ))}
            </div>
          </section>}

          <section className="settings-card">
            <header className="settings-card-heading"><div><h2>Account security</h2><p>Change your account password.</p></div></header>
            <form className="settings-form" onSubmit={(event) => void passwordForm.handleSubmit(saveNewPassword)(event)}>
              <div className="settings-form-grid">
                <PasswordInput {...passwordForm.register('currentPassword')} label="Current Password" placeholder="Enter your current password" autoComplete="current-password" error={passwordForm.formState.errors.currentPassword?.message} />
                <PasswordInput {...passwordForm.register('newPassword')} label="New Password" placeholder="Enter a new password" autoComplete="new-password" error={passwordForm.formState.errors.newPassword?.message} hint="Use at least 8 characters." />
                <PasswordInput {...passwordForm.register('confirmPassword')} label="Confirm New Password" placeholder="Re-enter the new password" autoComplete="new-password" error={passwordForm.formState.errors.confirmPassword?.message} />
              </div>
              {!isSupabaseConfigured() && <p className="prototype-note"><Laptop size={14} /> Password updates are not saved in local demo mode.</p>}
              <div className="settings-save-row"><span>We’ll never store your password in this app.</span><button type="submit" className="button button-primary" disabled={savingPassword}>{savingPassword ? 'Updating…' : 'Update Password'}</button></div>
            </form>
          </section>
        </div>
        <aside className="settings-side-card">
          <div className="settings-side-mark"><Check size={18} /></div>
          <h2>Account</h2>
          <p>Signed in as <strong>{user?.stageName}</strong></p>
          <span className="settings-account-email">{user?.email}</span>
          <button type="button" className="button button-outline" onClick={() => void handleSignOut()}>Sign Out</button>
        </aside>
      </div>
    </div>
  )
}

export default SettingsPage
