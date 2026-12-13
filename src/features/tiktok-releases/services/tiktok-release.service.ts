import type { TikTokRelease, TikTokReleaseStatus } from '../../../dashboard/types'
import { getAuthenticatedSupabaseClient } from '../../../services/auth.service'

export async function listTikTokReleases(): Promise<TikTokRelease[]> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase.rpc('list_tiktok_releases')
  if (error) throw error
  return (Array.isArray(data) ? data : []).map(mapTikTokRelease)
}

export async function upsertTikTokRelease(values: {
  releaseId: string | null
  projectId: string
  status: TikTokReleaseStatus
  assignedTo: string | null
  notes: string | null
  tiktokUrl: string | null
  publishedAt: string | null
}): Promise<TikTokRelease> {
  if (!values.projectId) {
    throw new Error('Vui lòng chọn PJ đã hoàn thành để tạo bản ghi phát hành.')
  }
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase.rpc('upsert_tiktok_release', {
    p_release_id: values.releaseId,
    p_project_id: values.projectId,
    p_status: values.status,
    p_assigned_to: values.assignedTo || null,
    p_notes: emptyToNull(values.notes),
    p_tiktok_url: emptyToNull(values.tiktokUrl),
    p_published_at: toIsoOrNull(values.publishedAt),
  })
  if (error) throw error
  return mapTikTokRelease(data)
}

function emptyToNull(value: string | null): string | null {
  const trimmed = value?.trim() ?? ''
  return trimmed ? trimmed : null
}

// Form dung datetime-local (gio dia phuong, khong timezone) -> doi sang ISO cho timestamptz.
function toIsoOrNull(value: string | null): string | null {
  const trimmed = emptyToNull(value)
  if (!trimmed) return null
  const date = new Date(trimmed)
  return Number.isNaN(date.getTime()) ? trimmed : date.toISOString()
}

export async function getTikTokRelease(releaseId: string): Promise<TikTokRelease> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase.rpc('get_tiktok_release', { p_release_id: releaseId })
  if (error) throw error
  if (!data) throw new Error('Không tìm thấy bản ghi phát hành TikTok.')
  return mapTikTokRelease(data)
}

export async function deleteTikTokRelease(releaseId: string): Promise<void> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { error } = await supabase.rpc('delete_tiktok_release', { p_release_id: releaseId })
  if (error) throw error
}

function mapTikTokRelease(row: unknown): TikTokRelease {
  if (!row || typeof row !== 'object') {
    throw new Error('Danh sách phát hành TikTok trả về bản ghi không hợp lệ.')
  }
  const value = row as Record<string, unknown>
  const memberIds = value.member_ids
  if (
    typeof value.id !== 'string' ||
    typeof value.project_id !== 'string' ||
    typeof value.status !== 'string' ||
    typeof value.created_at !== 'string' ||
    typeof value.updated_at !== 'string' ||
    typeof value.song_name !== 'string' ||
    typeof value.start_date !== 'string' ||
    typeof value.deadline !== 'string' ||
    typeof value.project_completed !== 'boolean' ||
    (value.project_updated_at !== undefined && typeof value.project_updated_at !== 'string') ||
    !Array.isArray(memberIds) ||
    !memberIds.every((id) => typeof id === 'string')
  ) {
    throw new Error('Danh sách phát hành TikTok trả về bản ghi có cấu trúc không được hỗ trợ.')
  }
  return {
    id: value.id,
    projectId: value.project_id,
    status: value.status as TikTokReleaseStatus,
    assignedTo: typeof value.assigned_to === 'string' ? value.assigned_to : null,
    notes: typeof value.notes === 'string' ? value.notes : null,
    tiktokUrl: typeof value.tiktok_url === 'string' ? value.tiktok_url : null,
    publishedAt: typeof value.published_at === 'string' ? value.published_at : null,
    completedAt: typeof value.completed_at === 'string' ? value.completed_at : null,
    createdAt: value.created_at,
    updatedAt: value.updated_at,
    songName: value.song_name,
    startDate: value.start_date,
    deadline: value.deadline,
    projectCompleted: value.project_completed,
    // get_tiktok_release cua migration cu khong tra project_updated_at -> fallback updated_at.
    projectUpdatedAt: typeof value.project_updated_at === 'string' ? value.project_updated_at : value.updated_at,
    memberIds,
    assignedToName: typeof value.assigned_to_name === 'string' ? value.assigned_to_name : null,
  }
}