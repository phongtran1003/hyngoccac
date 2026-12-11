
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
  { value: 'light', label: 'Giao diện sáng', description: 'Không gian sáng sủa, nhẹ nhàng', Icon: Sun },
  { value: 'dark', label: 'Giao diện tối', description: 'Dễ nhìn hơn khi sử dụng ban đêm', Icon: Moon },
  { value: 'system', label: 'Theo thiết bị', description: 'Tự động theo cài đặt thiết bị của bạn', Icon: Laptop },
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
      toast.success('Đã lưu thông tin cá nhân.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể lưu thông tin cá nhân.')
    } finally {
      setSavingProfile(false)
    }
  }

  const saveNewPassword = async (values: PasswordChangeValues) => {
    setSavingPassword(true)
    try {
      await changePassword(values)
      passwordForm.reset()
      toast.success('Đã cập nhật mật khẩu.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể cập nhật mật khẩu.')
    } finally {
      setSavingPassword(false)
    }
  }

  const handleSignOut = async () => {
    try {
      await signOut()
      navigate('/login', { replace: true })
      toast.success('Bạn đã đăng xuất.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể đăng xuất.')
    }
  }

  return (
    <div className="dashboard-page settings-page">
      <div className="page-heading">
        <div>
          <h1>Cài đặt</h1>
          <p>Cá nhân hóa không gian làm việc và tùy chỉnh tài khoản của bạn.</p>
        </div>
      </div>

      <div className="settings-layout">
        <div className="settings-main">
          <section className="settings-card">
            <header className="settings-card-heading">
              <div>
                <h2>Thông tin cá nhân</h2>
                <p>Thông tin hiển thị của bạn trong Hy Ngọc Các.</p>
              </div>
            </header>

            <form className="settings-form" onSubmit={(event) => void profileForm.handleSubmit(savePersonalInformation)(event)}>
              <div className="profile-avatar-row">
                <Avatar name={user?.stageName ?? 'Thành viên'} src={user?.avatarUrl ?? undefined} size="lg" />
                <div>
                  <strong>Ảnh đại diện</strong>
                  <span>Hồ sơ nghệ sĩ được liên kết có thể chia sẻ ảnh đại diện với tài khoản này.</span>
                </div>
                <span className="avatar-local-tag">{user?.avatarUrl ? 'Ảnh đại diện' : 'Chữ cái đầu'}</span>
              </div>

              <div className="settings-form-grid">
                <label className="form-field">
                  <span>Tên đăng nhập</span>
                  <input
                    className={`field-control${profileForm.formState.errors.username ? ' has-error' : ''}`}
                    autoComplete="username"
                    readOnly={!canEditSettings}
                    {...profileForm.register('username')}
                  />
                  {profileForm.formState.errors.username && (
                    <small className="field-error">{profileForm.formState.errors.username.message}</small>
                  )}
                </label>

                <label className="form-field">
                  <span>Email</span>
                  <input
                    className={`field-control${profileForm.formState.errors.email ? ' has-error' : ''}`}
                    type="email"
                    autoComplete="email"
                    readOnly={!canEditSettings}
                    {...profileForm.register('email')}
                  />
                  {profileForm.formState.errors.email && (
                    <small className="field-error">{profileForm.formState.errors.email.message}</small>
                  )}
                </label>

                <label className="form-field">
                  <span>Nghệ danh</span>
                  <input
                    className={`field-control${profileForm.formState.errors.stageName ? ' has-error' : ''}`}
                    autoComplete="nickname"
                    readOnly={!canEditSettings}
                    {...profileForm.register('stageName')}
                  />
                  {profileForm.formState.errors.stageName && (
                    <small className="field-error">{profileForm.formState.errors.stageName.message}</small>
                  )}
                </label>
              </div>

              <div className="settings-save-row">
                <span>
                  {canEditSettings
                    ? isSupabaseConfigured()
                      ? 'Các thay đổi sẽ được áp dụng vào hồ sơ tài khoản của bạn.'
                      : 'Các thay đổi dùng thử được lưu trên trình duyệt này.'
                    : 'Vai trò của bạn chỉ có quyền xem, không thể chỉnh sửa thông tin tài khoản.'}
                </span>
                {canEditSettings && (
                  <button type="submit" className="button button-primary" disabled={savingProfile}>
                    {savingProfile ? 'Đang lưu…' : 'Lưu thay đổi'}
                  </button>
                )}
              </div>
            </form>
          </section>

          {canEditSettings && (
            <section className="settings-card">
              <header className="settings-card-heading">
                <div>
                  <h2>Giao diện</h2>
                  <p>Chọn giao diện phù hợp với không gian làm việc của bạn.</p>
                </div>
              </header>

              <div className="theme-choices" role="radiogroup" aria-label="Chủ đề màu sắc">
                {themeChoices.map(({ value, label, description, Icon }) => (
                  <button
                    key={value}
                    className={`theme-choice${preference === value ? ' is-selected' : ''}`}
                    role="radio"
                    aria-checked={preference === value}
                    onClick={() => setPreference(value)}
                  >
                    <span className="theme-choice-icon">
                      <Icon size={18} />
                    </span>
                    <span>
                      <strong>{label}</strong>
                      <small>{description}</small>
                    </span>
                    {preference === value && <Check size={17} className="theme-check" />}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="settings-card">
            <header className="settings-card-heading">
              <div>
                <h2>Bảo mật tài khoản</h2>
                <p>Thay đổi mật khẩu tài khoản của bạn.</p>
              </div>
            </header>

            <form className="settings-form" onSubmit={(event) => void passwordForm.handleSubmit(saveNewPassword)(event)}>
              <div className="settings-form-grid">
                <PasswordInput
                  {...passwordForm.register('currentPassword')}
                  label="Mật khẩu hiện tại"
                  placeholder="Nhập mật khẩu hiện tại"
                  autoComplete="current-password"
                  error={passwordForm.formState.errors.currentPassword?.message}
                />

                <PasswordInput
                  {...passwordForm.register('newPassword')}
                  label="Mật khẩu mới"
                  placeholder="Nhập mật khẩu mới"
                  autoComplete="new-password"
                  error={passwordForm.formState.errors.newPassword?.message}
                  hint="Mật khẩu phải có ít nhất 8 ký tự."
                />

                <PasswordInput
                  {...passwordForm.register('confirmPassword')}
                  label="Xác nhận mật khẩu mới"
                  placeholder="Nhập lại mật khẩu mới"
                  autoComplete="new-password"
                  error={passwordForm.formState.errors.confirmPassword?.message}
                />
              </div>

              {!isSupabaseConfigured() && (
                <p className="prototype-note">
                  <Laptop size={14} /> Chế độ dùng thử không lưu thay đổi mật khẩu.
                </p>
              )}

              <div className="settings-save-row">
                <span>Ứng dụng không lưu trữ mật khẩu của bạn.</span>
                <button type="submit" className="button button-primary" disabled={savingPassword}>
                  {savingPassword ? 'Đang cập nhật…' : 'Cập nhật mật khẩu'}
                </button>
              </div>
            </form>
          </section>
        </div>

        <aside className="settings-side-card">
          <div className="settings-side-mark">
            <Check size={18} />
          </div>
          <h2>Tài khoản</h2>
          <p>Đang đăng nhập với tên <strong>{user?.stageName}</strong></p>
          <span className="settings-account-email">{user?.email}</span>
          <button type="button" className="button button-outline" onClick={() => void handleSignOut()}>
            Đăng xuất
          </button>
        </aside>
      </div>
    </div>
  )
}

export default SettingsPage
