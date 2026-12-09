import { createContext } from 'react'
import type { AppUser } from './types'

export interface AuthContextValue {
  user: AppUser | null
  loading: boolean
  refreshUser: () => Promise<AppUser | null>
  signOut: () => Promise<void>
  updateUser: (user: AppUser) => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)
