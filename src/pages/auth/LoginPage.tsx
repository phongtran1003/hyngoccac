import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router-dom'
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
      if (result.kind !== 'signed-in') throw new Error('Unable to start your session. Please try again.')
      const currentUser = await refreshUser() ?? result.user
      const accessMessage = getAccountAccessMessage(currentUser)
      if (accessMessage) {
        toast.info(accessMessage.title)
        navigate('/account-status', { replace: true })
      } else {
        toast.success(isSupabaseConfigured() ? 'Welcome back!' : `Welcome, ${result.user.stageName}!`)
        navigate('/dashboard', { replace: true })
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
      toast.error('Enter your email address above to receive a password reset link.')
      return
    }

    setIsResettingPassword(true)
    try {
      await sendPasswordReset(identifier)
      toast.success('If an account exists for this email, a reset link is on its way.')
    } catch (error) {
      toast.error(getAuthErrorMessage(error))
    } finally {
      setIsResettingPassword(false)
    }
  }

  return (
    <AuthLayout>
      <AuthCard
        title="Welcome Back"
        subtitle="Sign in to continue managing your music activities."
        footer={
          <p>
            Don’t have an account? <Link to="/register">Create one</Link>
          </p>
        }
      >
        {!isSupabaseConfigured() && (
          <p className="demo-auth-note">
            Demo sign-in is enabled. Use <strong>shyn</strong> with any password.
          </p>
        )}
        <form className="auth-form" onSubmit={handleSubmit(onSubmit)} noValidate>
          <AuthInput
            {...register('identifier')}
            label="Username or Email"
            placeholder="Enter your username or email"
            autoComplete="username"
            error={errors.identifier?.message}
            leadingIcon={<UserRound size={17} strokeWidth={1.8} />}
          />
          <PasswordInput
            {...register('password')}
            label="Password"
            placeholder="Enter your password"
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
              <span>Remember me</span>
            </label>
            <button
              type="button"
              className="text-link forgot-link"
              onClick={onForgotPassword}
              disabled={isResettingPassword}
            >
              {isResettingPassword ? 'Sending link…' : 'Forgot password?'}
            </button>
          </div>
          <button className="auth-submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? <LoaderCircle className="spin" size={18} /> : null}
            {isSubmitting ? 'Signing in…' : 'Sign In'}
          </button>
        </form>
      </AuthCard>
    </AuthLayout>
  )
}

export default LoginPage
