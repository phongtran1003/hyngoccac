
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { Check, LoaderCircle, UserRound } from 'lucide-react'
import { useForm, useWatch } from 'react-hook-form'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from '../../dashboard/useAuth'
import { getAccountAccessMessage } from '../../dashboard/access-state'
import { isSupabaseConfigured } from '../../lib/supabase/client'
import AuthCard from '../../components/auth/AuthCard'
import AuthInput from '../../components/auth/AuthInput'
import AuthLayout from '../../components/auth/AuthLayout'
import PasswordInput from '../../components/auth/PasswordInput'
import { registerSchema, type RegisterValues } from '../../schemas/auth.schema'
import { getAuthErrorMessage, registerAccount } from '../../services/auth.service'

function RegisterPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { refreshUser } = useAuth()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [successMessage, setSuccessMessage] = useState('')
  const {
    register,
    handleSubmit,
    control,
    setError,
    formState: { errors },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    mode: 'onTouched',
    defaultValues: {
      username: '',
      email: '',
      stageName: '',
      password: '',
      confirmPassword: '',
    },
  })
  const password = useWatch({ control, name: 'password', defaultValue: '' })

  const onSubmit = async (values: RegisterValues) => {
    setIsSubmitting(true)
    setSuccessMessage('')
    try {
      const result = await registerAccount(values)
      if (result.kind === 'email-already-registered') {
        const message = 'Email này đã có tài khoản.'
        setError('email', { type: 'manual', message })
        toast.error(message)
        return
      }
      await queryClient.invalidateQueries({ queryKey: ['activities', 'recent'] })
      if (result.kind === 'signed-in') {
        const currentUser = await refreshUser() ?? result.user
        if (getAccountAccessMessage(currentUser)) {
          toast.success('Tạo tài khoản thành công. Vui lòng xác minh email và chờ Quản trị viên hoặc QTV phê duyệt.')
          navigate('/account-status', { replace: true })
        } else {
          toast.success('Tạo tài khoản thành công. Chào mừng bạn đến với Hy Ngọc Các!')
          navigate('/dashboard', { replace: true })
        }
        return
      }
      if (result.kind === 'access-blocked') {
        throw new Error(result.message)
      }

      const message =
        result.kind === 'mock-account-created'
          ? 'Tài khoản dùng thử đã được lưu trên thiết bị này. Không có mật khẩu nào được lưu lại. Hãy đăng nhập bằng tên tài khoản và mật khẩu bất kỳ.'
          : 'Vui lòng kiểm tra hộp thư đến để xác minh email. Sau khi xác minh, tài khoản cần được Quản trị viên hoặc QTV phê duyệt trước khi bạn có thể truy cập hệ thống.'
      setSuccessMessage(message)
      toast.success(
        result.kind === 'verification-required'
          ? 'Vui lòng kiểm tra email'
          : 'Đã tạo tài khoản dùng thử',
      )
    } catch (error) {
      toast.error(getAuthErrorMessage(error))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <AuthLayout>
      <AuthCard
        title="Tạo tài khoản"
        subtitle="Tham gia Hy Ngọc Các và bắt đầu kết nối cùng mọi người."
        footer={
          <p>
            Bạn đã có tài khoản? <Link to="/login">Đăng nhập</Link>
          </p>
        }
      >
        {!isSupabaseConfigured() && (
          <p className="demo-auth-note">
            Chế độ đăng ký dùng thử đang được bật. Tài khoản dùng thử chỉ được lưu trong trình duyệt này.
          </p>
        )}
        <form className="auth-form register-form" onSubmit={handleSubmit(onSubmit)} noValidate>
          <AuthInput
            {...register('username')}
            label="Tên đăng nhập"
            placeholder="Nhập tên đăng nhập"
            autoComplete="username"
            error={errors.username?.message}
            leadingIcon={<UserRound size={17} strokeWidth={1.8} />}
          />
          <AuthInput
            {...register('email')}
            label="Địa chỉ email"
            type="email"
            placeholder="Nhập địa chỉ email"
            autoComplete="email"
            error={errors.email?.message}
          />
          <AuthInput
            {...register('stageName')}
            label="Nghệ danh"
            placeholder="Nhập nghệ danh của bạn"
            autoComplete="nickname"
            error={errors.stageName?.message}
            hint="Đây là tên hiển thị của bạn với các thành viên khác trong Hy Ngọc Các."
          />
          <div className="password-field-group">
            <PasswordInput
              {...register('password')}
              label="Mật khẩu"
              placeholder="Tạo mật khẩu"
              autoComplete="new-password"
              error={errors.password?.message}
            />
            <div className="password-requirement" aria-live="polite">
              <span className={password.length >= 8 ? 'requirement-met' : ''}>
                <Check size={13} /> Tối thiểu 8 ký tự
              </span>
            </div>
          </div>
          <PasswordInput
            {...register('confirmPassword')}
            label="Xác nhận mật khẩu"
            placeholder="Nhập lại mật khẩu"
            autoComplete="new-password"
            error={errors.confirmPassword?.message}
          />
          {successMessage && <p className="auth-success" role="status">{successMessage}</p>}
          <button className="auth-submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? <LoaderCircle className="spin" size={18} /> : null}
            {isSubmitting ? 'Đang tạo tài khoản…' : 'Tạo tài khoản'}
          </button>
        </form>
      </AuthCard>
    </AuthLayout>
  )
}

export default RegisterPage
