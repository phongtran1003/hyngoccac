export type MemberRole = 'admin' | 'qtv' | 'member'
export type MemberStatus = 'active' | 'inactive'
export type ApprovalStatus = 'pending' | 'approved' | 'rejected'
export type ProjectStatus = 'completed' | 'in-progress' | 'overdue'
export type PermissionPage = 'dashboard' | 'projects' | 'members' | 'settings' | 'vote_statistics' | 'tiktok_releases' | 'recordings' | 'voice_review'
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
  facebookName: string | null
  facebookUrl: string | null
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
  manualVoiceApprovedMemberIds: string[]
  recordingApprovedMemberIds: string[]
  startDate: string
  deadline: string
  progress: number
  completed: boolean
  updatedAt: string
}

export type TikTokReleaseStatus = 'pending' | 'preparing' | 'ready' | 'published' | 'cancelled'

export interface TikTokRelease {
  id: string
  projectId: string
  status: TikTokReleaseStatus
  assignedTo: string | null
  notes: string | null
  tiktokUrl: string | null
  publishedAt: string | null
  completedAt: string | null
  createdAt: string
  updatedAt: string
  songName: string
  startDate: string
  deadline: string
  projectCompleted: boolean
  projectUpdatedAt: string
  memberIds: string[]
  assignedToName: string | null
}

export interface VoteStatisticsArtist {
  participationId?: string
  id: string
  stageName: string
  status: MemberStatus
  username: string | null
  accountId: string | null
  accountStageName: string | null
  accountAvatarUrl: string | null
  avatarPath: string | null
  avatarUrl: string | null
  participationRole: string | null
  participationStatus: string | null
}

export interface VoteStatisticsVoter {
  id: string
  artistId: string | null
  voteSource: 'account' | 'manager'
  stageName: string
  username: string | null
  artistStageName: string | null
  avatarPath: string | null
  avatarUrl: string | null
  votedAt: string
}

export interface VoteStatisticsSong {
  id: string
  songName: string
  startDate: string
  deadline: string
  progress: number
  completed: boolean
  updatedAt: string
  voteCount: number
  artists: VoteStatisticsArtist[]
  voters: VoteStatisticsVoter[]
}

export type VoteMonthStatus = 'planning' | 'open' | 'closed'
export type VoteSongStatus = 'planning' | 'voting' | 'completed' | 'cancelled'

export interface VoteMonth {
  id: string
  month: number
  year: number
  description: string | null
  status: VoteMonthStatus
  startAt?: string | null
  endAt?: string | null
  showPublicResults?: boolean
  songs: VoteSong[]
}

export interface VoteSong {
  id: string
  monthId: string
  title: string
  originalTitle: string | null
  coverUrl: string | null
  songUrl: string | null
  originalArtist: string | null
  voteDate: string | null
  status: VoteSongStatus
  notes: string | null
  createdAt: string
  updatedAt: string
  voteCount: number
  artists: VoteStatisticsArtist[]
  voters: VoteStatisticsVoter[]
}

export type ThemePreference = 'light' | 'dark' | 'system'

export interface ProjectInput {
  songName: string
  memberIds: string[]
  manualVoiceApprovedMemberIds?: string[]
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

export type RecordingStatus = 'assigned' | 'recording' | 'pending_review' | 'rejected' | 'approved'
export type VoiceSubmissionStatus = 'pending_review' | 'approved' | 'rejected' | 'cancelled'

export interface VoiceSubmission {
  id: string
  version: number
  audioUrl: string | null
  note: string | null
  status: VoiceSubmissionStatus
  submittedAt: string
  reviewedBy: string | null
  reviewedAt: string | null
  rejectionReason: string | null
}

export interface RecordingAssignment {
  id: string
  taskId: string
  pjId: string | null
  songName: string
  coverUrl: string | null
  description: string | null
  referenceLink: string | null
  beatLink: string | null
  deadline: string | null
  roleInSong: string
  recordingSection: string | null
  instruction: string | null
  status: RecordingStatus
  assignedAt: string
  updatedAt: string
  submissions: VoiceSubmission[]
}

export interface VoiceReviewSubmission {
  id: string
  assignmentId: string
  approvalSource: 'submission' | 'project'
  version: number
  audioUrl: string | null
  note: string | null
  status: VoiceSubmissionStatus
  submittedAt: string
  reviewedBy: string | null
  reviewedAt: string | null
  artistId: string
  artistName: string
  songName: string
  coverUrl: string | null
  roleInSong: string
  recordingSection: string | null
  deadline: string | null
  rejectionReason: string | null
}

export interface RecordingTaskAssignment {
  id: string
  artistId: string
  artistName: string
  roleInSong: string
  recordingSection: string | null
  instruction: string | null
  status: RecordingStatus
}

export interface RecordingTask {
  id: string
  pjId: string | null
  songName: string
  coverUrl: string | null
  description: string | null
  referenceLink: string | null
  beatLink: string | null
  deadline: string | null
  cancelledAt: string | null
  createdAt: string
  updatedAt: string
  assignments: RecordingTaskAssignment[]
}
