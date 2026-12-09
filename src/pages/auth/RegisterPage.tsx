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
      await queryClient.invalidateQueries({ queryKey: ['activities', 'recent'] })
      if (result.kind === 'signed-in') {
        const currentUser = await refreshUser() ?? result.user
        if (getAccountAccessMessage(currentUser)) {
          toast.success('Account created. Verify your email and wait for Admin or QTV approval.')
          navigate('/account-status', { replace: true })
        } else {
          toast.success('Account created. Welcome to the Hy Ngọc Các!')
          navigate('/dashboard', { replace: true })
        }
        return
      }
      if (result.kind === 'access-blocked') {
        throw new Error(result.message)
      }

      const message =
        result.kind === 'mock-account-created'
          ? 'Demo account saved on this device. No password is stored. Sign in with your username and any password.'
          : 'Check your inbox to verify your email. After verification, an Admin or QTV must approve your account before you can access the workspace.'
      setSuccessMessage(message)
      toast.success(
        result.kind === 'verification-required'
          ? 'Check your email'
          : 'Demo account saved',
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
        title="Create Your Account"
        subtitle="Join your Hy Ngọc Các and start collaborating."
        footer={
          <p>
            Already have an account? <Link to="/login">Sign in</Link>
          </p>
        }
      >
        {!isSupabaseConfigured() && (
          <p className="demo-auth-note">
            Demo registration is enabled. Demo accounts are saved only in this browser.
          </p>
        )}
        <form className="auth-form register-form" onSubmit={handleSubmit(onSubmit)} noValidate>
          <AuthInput
            {...register('username')}
            label="Username"
            placeholder="Enter your username"
            autoComplete="username"
            error={errors.username?.message}
            leadingIcon={<UserRound size={17} strokeWidth={1.8} />}
          />
          <AuthInput
            {...register('email')}
            label="Email Address"
            type="email"
            placeholder="Enter your email address"
            autoComplete="email"
            error={errors.email?.message}
          />
          <AuthInput
            {...register('stageName')}
            label="Stage Name"
            placeholder="Enter your stage name"
            autoComplete="nickname"
            error={errors.stageName?.message}
            hint="This is the name displayed to other members in your Hy Ngọc Các."
          />
          <div className="password-field-group">
            <PasswordInput
              {...register('password')}
              label="Password"
              placeholder="Create a password"
              autoComplete="new-password"
              error={errors.password?.message}
            />
            <div className="password-requirement" aria-live="polite">
              <span className={password.length >= 8 ? 'requirement-met' : ''}>
                <Check size={13} /> At least 8 characters
              </span>
            </div>
          </div>
          <PasswordInput
            {...register('confirmPassword')}
            label="Confirm Password"
            placeholder="Re-enter your password"
            autoComplete="new-password"
            error={errors.confirmPassword?.message}
          />
          {successMessage && <p className="auth-success" role="status">{successMessage}</p>}
          <button className="auth-submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? <LoaderCircle className="spin" size={18} /> : null}
            {isSubmitting ? 'Creating account…' : 'Create Account'}
          </button>
        </form>
      </AuthCard>
    </AuthLayout>
  )
}

export default RegisterPage
