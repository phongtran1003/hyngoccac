import { getAuthenticatedSupabaseClient } from '../../../services/auth.service'

export interface AppNotification {
  id: string
  type: 'vote_published'
  title: string
  body: string
  url: string
  createdAt: string
  readAt: string | null
}

export type DevicePushState = 'enabled' | 'disabled' | 'denied' | 'unsupported'

export async function listNotifications(userId: string): Promise<AppNotification[]> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase
    .from('notifications')
    .select('id, type, title, body, url, created_at, read_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(20)
  if (error) throw error
  if (!Array.isArray(data)) return []

  return data.map((row) => {
    if (
      typeof row.id !== 'string'
      || row.type !== 'vote_published'
      || typeof row.title !== 'string'
      || typeof row.body !== 'string'
      || typeof row.url !== 'string'
      || typeof row.created_at !== 'string'
      || (row.read_at !== null && typeof row.read_at !== 'string')
    ) {
      throw new Error('Dữ liệu thông báo không hợp lệ.')
    }
    return {
      id: row.id,
      type: row.type,
      title: row.title,
      body: row.body,
      url: row.url,
      createdAt: row.created_at,
      readAt: row.read_at,
    }
  })
}

export async function getUnreadNotificationCount(userId: string): Promise<number> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { count, error } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .is('read_at', null)
  if (error) throw error
  return count ?? 0
}

export async function markNotificationRead(userId: string, notificationId: string): Promise<void> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { error } = await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', notificationId)
    .eq('user_id', userId)
    .is('read_at', null)
  if (error) throw error
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { error } = await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('user_id', userId)
    .is('read_at', null)
  if (error) throw error
}

export async function subscribeToNotifications(
  userId: string,
  onChange: () => void,
): Promise<() => void> {
  const supabase = await getAuthenticatedSupabaseClient()
  const channel = supabase
    .channel(`notifications:${userId}`)
    .on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: 'notifications',
      filter: `user_id=eq.${userId}`,
    }, onChange)
    .subscribe()
  return () => {
    void supabase.removeChannel(channel)
  }
}

export async function getDevicePushState(): Promise<DevicePushState> {
  if (
    typeof window === 'undefined'
    || !('Notification' in window)
    || !('PushManager' in window)
    || !('serviceWorker' in navigator)
  ) return 'unsupported'

  if (Notification.permission === 'denied') return 'denied'
  const registration = await navigator.serviceWorker.getRegistration()
  if (!registration) return 'unsupported'
  return await registration.pushManager.getSubscription() ? 'enabled' : 'disabled'
}

export async function syncDevicePushSubscription(): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  const registration = await navigator.serviceWorker.getRegistration()
  const subscription = await registration?.pushManager.getSubscription()
  if (!subscription) return

  const supabase = await getAuthenticatedSupabaseClient()
  const { error } = await supabase.functions.invoke('vote-notifications', {
    body: { action: 'register-subscription', subscription: subscription.toJSON() },
  })
  if (error) throw error
}

export async function enableDevicePushNotifications(): Promise<void> {
  if (
    !('Notification' in window)
    || !('PushManager' in window)
    || !('serviceWorker' in navigator)
  ) {
    throw new Error('Thiết bị hoặc trình duyệt này chưa hỗ trợ thông báo đẩy.')
  }

  const permission = await Notification.requestPermission()
  if (permission !== 'granted') {
    throw new Error(permission === 'denied'
      ? 'Quyền thông báo đang bị chặn. Hãy bật lại trong cài đặt trình duyệt hoặc thiết bị.'
      : 'Bạn chưa cấp quyền gửi thông báo.')
  }

  const registration = await navigator.serviceWorker.ready
  const supabase = await getAuthenticatedSupabaseClient()
  const { data: keyResponse, error: keyError } = await supabase.functions.invoke<{ publicKey?: string }>(
    'vote-notifications',
    { body: { action: 'public-key' } },
  )
  if (keyError) throw keyError
  if (typeof keyResponse?.publicKey !== 'string') {
    throw new Error('Máy chủ chưa cung cấp khóa thông báo đẩy.')
  }

  let subscription = await registration.pushManager.getSubscription()
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeVapidPublicKey(keyResponse.publicKey),
    })
  }

  const { error: registerError } = await supabase.functions.invoke('vote-notifications', {
    body: { action: 'register-subscription', subscription: subscription.toJSON() },
  })
  if (registerError) {
    await subscription.unsubscribe()
    throw registerError
  }
}

export async function disableDevicePushNotifications(): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  const registration = await navigator.serviceWorker.getRegistration()
  const subscription = await registration?.pushManager.getSubscription()
  if (!subscription) return

  const supabase = await getAuthenticatedSupabaseClient()
  const { error } = await supabase.functions.invoke('vote-notifications', {
    body: { action: 'remove-subscription', endpoint: subscription.endpoint },
  })
  const unsubscribed = await subscription.unsubscribe()
  if (error) throw error
  if (!unsubscribed) {
    throw new Error('Không thể tắt thông báo trên thiết bị này.')
  }
}

export async function publishVoteNotification(songId: string): Promise<{
  notificationsCreated: number
  pushSent: number
  pushFailed: number
  pushError?: string
  skipped?: boolean
}> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase.functions.invoke<{
    notificationsCreated?: number
    pushSent?: number
    pushFailed?: number
    pushError?: string
    skipped?: boolean
  }>('vote-notifications', { body: { action: 'publish-vote', songId } })
  if (error) throw error
  if (!data) throw new Error('Máy chủ không trả về kết quả gửi thông báo.')
  return {
    notificationsCreated: data.notificationsCreated ?? 0,
    pushSent: data.pushSent ?? 0,
    pushFailed: data.pushFailed ?? 0,
    ...(typeof data.pushError === 'string' ? { pushError: data.pushError } : {}),
    ...(data.skipped === true ? { skipped: true } : {}),
  }
}

export function decodeVapidPublicKey(value: string): ArrayBuffer {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
  const raw = atob(padded)
  const bytes = new Uint8Array(raw.length)
  for (let index = 0; index < raw.length; index += 1) {
    bytes[index] = raw.charCodeAt(index)
  }
  return bytes.buffer
}
