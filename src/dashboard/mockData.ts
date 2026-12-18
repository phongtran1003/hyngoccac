import { addDays, format, startOfToday, subDays } from 'date-fns'
import type { Member, MusicProject } from './types'

const dateOffset = (amount: number) =>
  format(amount < 0 ? subDays(startOfToday(), Math.abs(amount)) : addDays(startOfToday(), amount), 'yyyy-MM-dd')

export const initialMembers: Member[] = [
  { id: 'm-shyn', username: 'shyn', stageName: 'Shyn', email: 'shyn@musichouse.local', role: 'admin', roleName: 'Admin', status: 'active', joinedAt: dateOffset(-420) },
  { id: 'm-an', username: 'anmusic', stageName: 'An', email: 'an@musichouse.local', role: 'member', roleName: 'Member', status: 'active', joinedAt: dateOffset(-360) },
  { id: 'm-minh', username: 'minhbeats', stageName: 'Minh', email: 'minh@musichouse.local', role: 'member', roleName: 'Member', status: 'active', joinedAt: dateOffset(-270) },
  { id: 'm-linh', username: 'linh.vox', stageName: 'Linh', email: 'linh@musichouse.local', role: 'member', roleName: 'Member', status: 'active', joinedAt: dateOffset(-190) },
  { id: 'm-kaito', username: 'kaito', stageName: 'Kaito', email: 'kaito@musichouse.local', role: 'member', roleName: 'Member', status: 'active', joinedAt: dateOffset(-120) },
  { id: 'm-hana', username: 'hanasings', stageName: 'Hana', email: 'hana@musichouse.local', role: 'member', roleName: 'Member', status: 'inactive', joinedAt: dateOffset(-80) },
  { id: 'm-ken', username: 'ken.wav', stageName: 'Ken', email: 'ken@musichouse.local', role: 'member', roleName: 'Member', status: 'active', joinedAt: dateOffset(-35) },
]

export const initialProjects: MusicProject[] = [
  {
    id: 'pj-moonlit',
    songName: 'Moonlit Avenue',
    memberIds: ['m-shyn', 'm-an', 'm-minh', 'm-linh'],
    manualVoiceApprovedMemberIds: [],
    recordingApprovedMemberIds: [],
    startDate: dateOffset(-24),
    deadline: dateOffset(-2),
    progress: 100,
    completed: true,
    updatedAt: dateOffset(-2),
  },
  {
    id: 'pj-paper-sky',
    songName: 'Paper Sky',
    memberIds: ['m-an', 'm-kaito', 'm-hana'],
    manualVoiceApprovedMemberIds: [],
    recordingApprovedMemberIds: [],
    startDate: dateOffset(-10),
    deadline: dateOffset(9),
    progress: 64,
    completed: false,
    updatedAt: dateOffset(-1),
  },
  {
    id: 'pj-after-rain',
    songName: 'After the Rain',
    memberIds: ['m-shyn', 'm-minh', 'm-ken'],
    manualVoiceApprovedMemberIds: [],
    recordingApprovedMemberIds: [],
    startDate: dateOffset(-18),
    deadline: dateOffset(-3),
    progress: 42,
    completed: false,
    updatedAt: dateOffset(-2),
  },
  {
    id: 'pj-home-tape',
    songName: 'Home Tape',
    memberIds: ['m-linh', 'm-hana', 'm-ken'],
    manualVoiceApprovedMemberIds: [],
    recordingApprovedMemberIds: [],
    startDate: dateOffset(-4),
    deadline: dateOffset(18),
    progress: 18,
    completed: false,
    updatedAt: dateOffset(0),
  },
  {
    id: 'pj-soft-focus',
    songName: 'Soft Focus',
    memberIds: ['m-shyn', 'm-an', 'm-kaito'],
    manualVoiceApprovedMemberIds: [],
    recordingApprovedMemberIds: [],
    startDate: dateOffset(-42),
    deadline: dateOffset(-14),
    progress: 100,
    completed: true,
    updatedAt: dateOffset(-14),
  },
]

