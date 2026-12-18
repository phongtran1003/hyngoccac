import { isBefore, parseISO, startOfToday } from 'date-fns'
import type { MusicProject, ProjectInput, ProjectStatus } from '../../../dashboard/types'
import { getAuthenticatedSupabaseClient } from '../../../services/auth.service'

export function getProjectStatus(
  project: Pick<MusicProject, 'completed' | 'progress' | 'deadline'>,
): ProjectStatus {
  if (project.completed || project.progress >= 100) return 'completed'
  return isBefore(parseISO(project.deadline), startOfToday()) ? 'overdue' : 'in-progress'
}

export async function listProjects(): Promise<MusicProject[]> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase.rpc('list_projects')
  if (error) throw error
  return (Array.isArray(data) ? data : []).map(mapProject)
}

export async function createProject(input: ProjectInput): Promise<MusicProject> {
  const supabase = await getAuthenticatedSupabaseClient()
  const progress = input.completed ? 100 : input.progress
  const { data, error } = await supabase.rpc('create_project', {
    p_song_name: input.songName,
    p_start_date: input.startDate,
    p_deadline: input.deadline,
    p_progress: progress,
    p_completed: input.completed,
    p_member_ids: input.memberIds,
  })
  if (error) throw error
  return mapProject(data)
}

export async function updateProject(id: string, input: ProjectInput): Promise<MusicProject> {
  const supabase = await getAuthenticatedSupabaseClient()
  const progress = input.completed ? 100 : input.progress
  const { data, error } = await supabase.rpc('update_project_with_voice_approvals', {
    p_project_id: id,
    p_song_name: input.songName,
    p_start_date: input.startDate,
    p_deadline: input.deadline,
    p_progress: progress,
    p_completed: input.completed,
    p_member_ids: input.memberIds,
    p_manual_voice_approved_artist_ids: input.manualVoiceApprovedMemberIds ?? [],
  })
  if (error) throw error
  return mapProject(data)
}

export async function deleteProject(id: string): Promise<void> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { error } = await supabase.rpc('delete_project', { p_project_id: id })
  if (error) throw error
}

function mapProject(row: unknown): MusicProject {
  if (!row || typeof row !== 'object') throw new Error('Danh sách PJ trả về bản ghi không hợp lệ.')
  const value = row as Record<string, unknown>
  const memberIds = value.member_ids
  const manualVoiceApprovedMemberIds = value.manual_voice_approved_member_ids
  const recordingApprovedMemberIds = value.recording_approved_member_ids
  if (
    typeof value.id !== 'string'
    || typeof value.song_name !== 'string'
    || typeof value.start_date !== 'string'
    || typeof value.deadline !== 'string'
    || typeof value.progress !== 'number'
    || typeof value.completed !== 'boolean'
    || typeof value.updated_at !== 'string'
    || !Array.isArray(memberIds)
    || !memberIds.every((id) => typeof id === 'string')
    || !Array.isArray(manualVoiceApprovedMemberIds)
    || !manualVoiceApprovedMemberIds.every((id) => typeof id === 'string')
    || !Array.isArray(recordingApprovedMemberIds)
    || !recordingApprovedMemberIds.every((id) => typeof id === 'string')
  ) {
    throw new Error('Danh sách PJ trả về bản ghi có cấu trúc không được hỗ trợ.')
  }
  return {
    id: value.id,
    songName: value.song_name,
    memberIds,
    manualVoiceApprovedMemberIds,
    recordingApprovedMemberIds,
    startDate: value.start_date,
    deadline: value.deadline,
    progress: value.completed || value.progress >= 100 ? 100 : value.progress,
    completed: value.completed || value.progress >= 100,
    updatedAt: value.updated_at,
  }
}
