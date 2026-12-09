export type MemberRole = 'admin' | 'qtv' | 'member'
export type MemberStatus = 'active' | 'inactive'
export type ApprovalStatus = 'pending' | 'approved' | 'rejected'
export type ProjectStatus = 'completed' | 'in-progress' | 'overdue'
export type PermissionPage = 'dashboard' | 'projects' | 'members' | 'settings'
export type PermissionAction = 'view' | 'create' | 'edit' | 'delete' | 'deactivate' | 'assign_role'

export interface RolePermission {
  page: PermissionPage
  action: PermissionAction
}

export interface AppUser {
  id: string
  username: string
  email: string
  stageName: string
  role: MemberRole
  roleName: string
  isAdmin: boolean
  permissions: RolePermission[]
  accountStatus: MemberStatus
  approvalStatus: ApprovalStatus
  emailVerified: boolean
  rejectionReason: string | null
  avatarUrl?: string | null
}

export interface Member {
  id: string
  username: string
  email: string
  stageName: string
  artistId?: string | null
  role: MemberRole
  roleName: string
  status: MemberStatus
  joinedAt: string
  avatarUrl?: string | null
  avatarRef?: string | null
}

export interface Artist {
  id: string
  stageName: string
  status: MemberStatus
  username: string | null
  accountId: string | null
  accountStageName: string | null
  accountAvatarUrl: string | null
  accountAvatarRef: string | null
  avatarPath: string | null
  avatarUrl?: string | null
  createdAt: string
}

export interface HouseRole {
  id: string
  name: string
  isSystemAdmin: boolean
  permissions: RolePermission[]
}

export interface MusicProject {
  id: string
  songName: string
  memberIds: string[]
  startDate: string
  deadline: string
  progress: number
  completed: boolean
  updatedAt: string
}

export type ThemePreference = 'light' | 'dark' | 'system'

export interface ProjectInput {
  songName: string
  memberIds: string[]
  startDate: string
  deadline: string
  progress: number
  completed: boolean
}

export interface MemberInput {
  username: string
  stageName: string
  artistId?: string
  role: MemberRole
  status: MemberStatus
  avatarUrl?: string | null
}
