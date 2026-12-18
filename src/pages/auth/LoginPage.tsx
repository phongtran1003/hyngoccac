
import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { LoaderCircle, UserRound } from 'lucide-react'
import { useAuth } from '../../dashboard/useAuth'
import { getAccountAccessMessage } from '../../dashboard/access-state'
import { isSupabaseConfigured } from '../../lib/supabase/client'
import AuthCard from '../../components/auth/AuthCard'
import AuthInput from '../../components/auth/AuthInput'
import AuthLayout from '../../components/auth/AuthLayout'
import PasswordInput from '../../components/auth/PasswordInput'
import { loginSchema, type LoginValues } from '../../schemas/auth.schema'
import { getAuthErrorMessage, sendPasswordReset, signIn } from '../../services/auth.service'

function LoginPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const redirect = searchParams.get('redirect')
  const { refreshUser } = useAuth()
  const [rememberMe, setRememberMe] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isResettingPassword, setIsResettingPassword] = useState(false)

  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    mode: 'onTouched',
    defaultValues: { identifier: '', password: '' },
  })

  const onSubmit = async (values: LoginValues) => {
    setIsSubmitting(true)
    try {
      const result = await signIn(values, rememberMe)

      if (result.kind === 'access-blocked') {
        toast.info(result.message)
        navigate(`/account-status?state=${result.accessState}`, { replace: true })
        return
      }

      if (result.kind !== 'signed-in') {
        throw new Error('Không thể khởi tạo phiên đăng nhập. Vui lòng thử lại.')
      }

      const currentUser = await refreshUser() ?? result.user
      const accessMessage = getAccountAccessMessage(currentUser)

      if (accessMessage) {
        toast.info(accessMessage.title)
        navigate('/account-status', { replace: true })
      } else {
        toast.success(
          isSupabaseConfigured()
            ? 'Chào mừng bạn quay trở lại!'
            : `Chào mừng ${result.user.stageName} quay trở lại!`
        )
        const safeRedirect = redirect?.startsWith('/') ? redirect : '/dashboard'
        navigate(safeRedirect, { replace: true })
      }
    } catch (error) {
      toast.error(getAuthErrorMessage(error))
    } finally {
      setIsSubmitting(false)
    }
  }

  const onForgotPassword = async () => {
    const identifier = getValues('identifier')

    if (!identifier) {
      toast.error('Vui lòng nhập địa chỉ email ở phía trên để nhận liên kết đặt lại mật khẩu.')
      return
    }

    setIsResettingPassword(true)
    try {
      await sendPasswordReset(identifier)
      toast.success('Nếu tài khoản tồn tại với email này, liên kết đặt lại mật khẩu sẽ được gửi đến bạn.')
    } catch (error) {
      toast.error(getAuthErrorMessage(error))
    } finally {
      setIsResettingPassword(false)
    }
  }

  return (
    <AuthLayout>
      <AuthCard
        title="Chào mừng trở lại"
        subtitle="Đăng nhập để tiếp tục quản lý các hoạt động âm nhạc của bạn."
        footer={
          <p>
            Chưa có tài khoản? <Link to="/register">Đăng ký ngay</Link>
          </p>
        }
      >
        {!isSupabaseConfigured() && (
          <p className="demo-auth-note">
            Đang bật chế độ đăng nhập dùng thử. Sử dụng tài khoản{' '}
            <strong>shyn</strong> với mật khẩu bất kỳ.
          </p>
        )}

        <form className="auth-form" onSubmit={handleSubmit(onSubmit)} noValidate>
          <AuthInput
            {...register('identifier')}
            label="Tên đăng nhập hoặc Email"
            placeholder="Nhập tên đăng nhập hoặc email"
            autoComplete="username"
            error={errors.identifier?.message}
            leadingIcon={<UserRound size={17} strokeWidth={1.8} />}
          />

          <PasswordInput
            {...register('password')}
            label="Mật khẩu"
            placeholder="Nhập mật khẩu của bạn"
            autoComplete="current-password"
            error={errors.password?.message}
          />

          <div className="auth-options">
            <label className="remember-option">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(event) => setRememberMe(event.target.checked)}
              />
              <span className="custom-checkbox" aria-hidden="true" />
              <span>Ghi nhớ đăng nhập</span>
            </label>

            <button
              type="button"
              className="text-link forgot-link"
              onClick={onForgotPassword}
              disabled={isResettingPassword}
            >
              {isResettingPassword ? 'Đang gửi liên kết…' : 'Quên mật khẩu?'}
            </button>
          </div>

          <button className="auth-submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? <LoaderCircle className="spin" size={18} /> : null}
            {isSubmitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
          </button>
        </form>
      </AuthCard>
    </AuthLayout>
  )
}

export default LoginPage
