import { z } from 'zod'

const passwordSchema = z.string().min(8, 'Password must be at least 8 characters.')

export const registerSchema = z
  .object({
    username: z
      .string()
      .trim()
      .min(1, 'Username is required.')
      .regex(/^[a-zA-Z0-9._-]+$/, 'Use letters, numbers, dots, underscores, or hyphens.'),
    email: z
      .string()
      .trim()
      .min(1, 'Vui lòng nhập địa chỉ email.')
      .email('Email không đúng định dạng.'),
    stageName: z.string().trim().min(1, 'Stage name is required.'),
    password: passwordSchema,
    confirmPassword: z.string().min(1, 'Please confirm your password.'),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  })

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Username or email is required.'),
  password: z.string().min(1, 'Password is required.'),
})

export type RegisterValues = z.infer<typeof registerSchema>
export type LoginValues = z.infer<typeof loginSchema>
