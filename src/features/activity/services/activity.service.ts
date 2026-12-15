import { getAuthenticatedSupabaseClient } from '../../../services/auth.service'
import { getAvatarDisplayUrl, resolveAvatarUrls } from '../../../services/avatar-storage.service'

export type ActivityAction =
  | 'project_created'
  | 'project_updated'
  | 'project_progress_updated'
  | 'project_completed'
  | 'project_deadline_changed'
  | 'project_member_added'
  | 'project_member_removed'
  | 'member_joined'
  | 'member_profile_updated'
  | 'member_role_changed'
  | 'member_status_changed'

export type ActivityEntityType = 'project' | 'member'

export interface ActivityItem {
  id: string
  actorId: string | null
  actorName: string
  actorAvatarUrl: string | null
  action: ActivityAction
  entityType: ActivityEntityType
  entityId: string
  description: string | null
  metadata: Record<string, unknown>
  createdAt: string
}

const actions: readonly ActivityAction[] = [
  'project_created',
  'project_updated',
  'project_progress_updated',
  'project_completed',
  'project_deadline_changed',
  'project_member_added',
  'project_member_removed',
  'member_joined',
  'member_profile_updated',
  'member_role_changed',
  'member_status_changed',
]

export async function listRecentActivities(limit: number, offset: number): Promise<ActivityItem[]> {
  if (!Number.isInteger(limit) || limit < 1) throw new RangeError('Giới hạn hoạt động phải là số nguyên dương.')
  if (!Number.isInteger(offset) || offset < 0) throw new RangeError('Vị trí bắt đầu của hoạt động phải là số nguyên không âm.')

  const supabase = await getAuthenticatedSupabaseClient()
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
  const { data, error } = await supabase
    .from('activity_logs')
    .select('id, actor_id, actor_name_snapshot, actor_avatar_url_snapshot, action, entity_type, entity_id, description, metadata, created_at')
    .neq('entity_type', 'vote')
    .gte('created_at', sevenDaysAgo)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(offset, offset + limit - 1)

  if (error) throw error
  if (!Array.isArray(data)) throw new Error('Nguồn cấp hoạt động trả về phản hồi không hợp lệ.')
  const activities: ActivityItem[] = data.map(mapActivity)
  const signedUrls = await resolveAvatarUrls(supabase, activities.map((activity) => activity.actorAvatarUrl))
  return activities.map((activity) => ({
    ...activity,
    actorAvatarUrl: getAvatarDisplayUrl(activity.actorAvatarUrl, signedUrls),
  }))
}

function mapActivity(row: unknown): ActivityItem {
  if (!row || typeof row !== 'object') throw new Error('Nguồn cấp hoạt động trả về bản ghi không hợp lệ.')
  const value = row as Record<string, unknown>
  if (
    typeof value.id !== 'string'
    || (value.actor_id !== null && typeof value.actor_id !== 'string')
    || typeof value.actor_name_snapshot !== 'string'
    || (value.actor_avatar_url_snapshot !== null && typeof value.actor_avatar_url_snapshot !== 'string')
    || !isActivityAction(value.action)
    || !isEntityType(value.entity_type)
    || typeof value.entity_id !== 'string'
    || (value.description !== null && typeof value.description !== 'string')
    || !isRecord(value.metadata)
    || typeof value.created_at !== 'string'
    || Number.isNaN(Date.parse(value.created_at))
  ) {
    throw new Error('Nguồn cấp hoạt động trả về bản ghi có cấu trúc không được hỗ trợ.')
  }

  return {
    id: value.id,
    actorId: typeof value.actor_id === 'string' ? value.actor_id : null,
    actorName: value.actor_name_snapshot,
    actorAvatarUrl: typeof value.actor_avatar_url_snapshot === 'string' ? value.actor_avatar_url_snapshot : null,
    action: value.action,
    entityType: value.entity_type,
    entityId: value.entity_id,
    description: typeof value.description === 'string' ? value.description : null,
    metadata: value.metadata,
    createdAt: value.created_at,
  }
}

function isEntityType(value: unknown): value is ActivityEntityType {
  return value === 'project' || value === 'member'
}

function isActivityAction(value: unknown): value is ActivityAction {
  return typeof value === 'string' && actions.some((action) => action === value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}
