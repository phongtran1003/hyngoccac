import type { AppUser } from '../dashboard/types'
import { isRemovedVotePermission, isRolePermission, permissionCatalog } from '../dashboard/permissions'

const accountsKey = 'music-house-demo-accounts'
const localSessionKey = 'music-house-demo-session'
const sessionKey = 'music-house-demo-session-tab'

type DemoAccount = AppUser
type DemoAccountInput = Omit<
  AppUser,
  'roleName' | 'isAdmin' | 'permissions' | 'accountStatus' | 'approvalStatus' | 'emailVerified' | 'rejectionReason'
> &
  Partial<
    Pick<
      AppUser,
      'roleName' | 'isAdmin' | 'permissions' | 'accountStatus' | 'approvalStatus' | 'emailVerified' | 'rejectionReason'
    >
  >
const adminPermissions = permissionCatalog.flatMap(({ page, actions }) =>
  actions.map(({ action }) => ({ page, action })),
)
const memberPermissions = [
  { page: 'dashboard' as const, action: 'view' as const },
  { page: 'projects' as const, action: 'view' as const },
  { page: 'members' as const, action: 'view' as const },
  { page: 'settings' as const, action: 'view' as const },
  { page: 'settings' as const, action: 'edit' as const },
]

const defaultAccount: DemoAccount = {
  id: 'm-shyn',
  username: 'shyn',
  email: 'shyn@musichouse.local',
  stageName: 'Shyn',
  role: 'admin',
  roleName: 'Admin',
  isAdmin: true,
  permissions: adminPermissions,
  accountStatus: 'active',
  approvalStatus: 'approved',
  emailVerified: true,
  rejectionReason: null,
}

function readAccounts(): DemoAccount[] {
  const raw = localStorage.getItem(accountsKey)
  if (!raw) return [defaultAccount]

  try {
    const accounts: unknown = JSON.parse(raw)
    if (
      Array.isArray(accounts) &&
      accounts.every(
        (account) =>
          typeof account === 'object' &&
          account !== null &&
          typeof account.id === 'string' &&
          typeof account.username === 'string' &&
          typeof account.email === 'string' &&
          typeof account.stageName === 'string',
      )
    ) {
      return (accounts as DemoAccount[]).map(normalizeDemoAccount)
    }
    throw new Error('Stored demo accounts have an invalid format.')
  } catch (error) {
    console.error('Could not read local demo accounts.', error)
    localStorage.removeItem(accountsKey)
    return [defaultAccount]
  }
}

export function createDemoAccount(
  account: Omit<
    AppUser,
    'role' | 'roleName' | 'isAdmin' | 'permissions' | 'accountStatus' | 'approvalStatus' | 'emailVerified' | 'rejectionReason'
  >,
): void {
  const accounts = readAccounts()
  const usernameExists = accounts.some(
    (existing) => existing.username.toLowerCase() === account.username.toLowerCase(),
  )
  const emailExists = accounts.some(
    (existing) => existing.email.toLowerCase() === account.email.toLowerCase(),
  )
  if (usernameExists || emailExists) {
    throw new Error('That email address or username is already in use.')
  }

  localStorage.setItem(
    accountsKey,
    JSON.stringify([...accounts, normalizeDemoAccount({ ...account, role: 'member' })]),
  )
}

export function createDemoSession(identifier: string, rememberMe: boolean): AppUser {
  const account = readAccounts().find(
    (candidate) =>
      candidate.username.toLowerCase() === identifier.toLowerCase() ||
      candidate.email.toLowerCase() === identifier.toLowerCase(),
  )

  if (!account) throw new Error('The username/email or password you entered is incorrect.')

  localStorage.removeItem(localSessionKey)
  sessionStorage.removeItem(sessionKey)
  const storage = rememberMe ? localStorage : sessionStorage
  storage.setItem(rememberMe ? localSessionKey : sessionKey, JSON.stringify(account))
  return account
}

export function readDemoSession(): AppUser | null {
  const raw = localStorage.getItem(localSessionKey) ?? sessionStorage.getItem(sessionKey)
  if (!raw) return null

  try {
    const user: unknown = JSON.parse(raw)
    if (
      typeof user === 'object' &&
      user !== null &&
      'id' in user &&
      typeof user.id === 'string' &&
      'username' in user &&
      typeof user.username === 'string' &&
      'email' in user &&
      typeof user.email === 'string' &&
      'stageName' in user &&
      typeof user.stageName === 'string' &&
      'role' in user &&
      typeof user.role === 'string'
    ) {
      return normalizeDemoAccount(user as DemoAccount)
    }
    throw new Error('Stored demo session has an invalid format.')
  } catch (error) {
    console.error('Could not read the local demo session.', error)
    clearDemoSession()
    return null
  }
}

export function clearDemoSession(): void {
  localStorage.removeItem(localSessionKey)
  sessionStorage.removeItem(sessionKey)
}

export function updateDemoProfile(user: AppUser): void {
  const accounts = readAccounts()
  const updatedAccounts = accounts.map((account) => (account.id === user.id ? user : account))
  localStorage.setItem(accountsKey, JSON.stringify(updatedAccounts))

  if (localStorage.getItem(localSessionKey)) {
    localStorage.setItem(localSessionKey, JSON.stringify(user))
  }
  if (sessionStorage.getItem(sessionKey)) {
    sessionStorage.setItem(sessionKey, JSON.stringify(user))
  }
}

function normalizeDemoAccount(account: DemoAccountInput): DemoAccount {
  const role = isMemberRole(account.role) ? account.role : 'member'
  const isAdmin = role === 'admin'
  const storedPermissions = Array.isArray(account.permissions)
    ? account.permissions.filter((permission) => !isRemovedVotePermission(permission) && isRolePermission(permission))
    : []
  return {
    ...account,
    role,
    roleName: typeof account.roleName === 'string' ? account.roleName : getDefaultRoleName(role),
    isAdmin: account.isAdmin ?? isAdmin,
    accountStatus: account.accountStatus ?? 'active',
    approvalStatus: account.approvalStatus ?? 'approved',
    emailVerified: account.emailVerified ?? true,
    rejectionReason: account.rejectionReason ?? null,
    permissions:
      storedPermissions.length
        ? storedPermissions
        : isAdmin
          ? adminPermissions
          : memberPermissions,
  }
}

function isMemberRole(value: string): value is AppUser['role'] {
  return value === 'admin' || value === 'qtv' || value === 'member'
}

function getDefaultRoleName(role: AppUser['role']): string {
  if (role === 'admin') return 'Admin'
  if (role === 'qtv') return 'QTV'
  return 'Member'
}
