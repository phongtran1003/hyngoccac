import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
}

function respond(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return respond(405, { error: 'Method not allowed' })

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    console.error('Vote notification function is missing Supabase configuration.')
    return respond(500, { error: 'Notification service is not configured.' })
  }

  const authorization = request.headers.get('Authorization')
  const accessToken = authorization?.replace(/^Bearer\s+/i, '')
  if (!accessToken) return respond(401, { error: 'Authentication is required.' })

  let payload: unknown
  try {
    payload = await request.json()
  } catch {
    return respond(400, { error: 'Invalid request.' })
  }
  if (!isRecord(payload) || typeof payload.action !== 'string') {
    return respond(400, { error: 'Invalid request.' })
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  })
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: authData, error: authError } = await userClient.auth.getUser(accessToken)
  if (authError || !authData.user) return respond(401, { error: 'Your session is invalid.' })

  const userId = authData.user.id
  const { data: profile, error: profileError } = await adminClient
    .from('profiles')
    .select('status, approval_status')
    .eq('id', userId)
    .maybeSingle()
  if (profileError) {
    console.error('Notification profile lookup failed:', profileError.message)
    return respond(500, { error: 'Could not verify notification access.' })
  }
  if (!profile || profile.status !== 'active' || profile.approval_status !== 'approved') {
    return respond(403, { error: 'An active, approved account is required.' })
  }

  if (payload.action === 'public-key') {
    const publicKey = Deno.env.get('VAPID_PUBLIC_KEY')
    if (!publicKey) return respond(500, { error: 'Push notifications are not configured.' })
    return respond(200, { publicKey })
  }

  if (payload.action === 'register-subscription') {
    if (!isRecord(payload.subscription) || typeof payload.subscription.endpoint !== 'string') {
      return respond(400, { error: 'Invalid push subscription.' })
    }
    let endpoint: URL
    try {
      endpoint = new URL(payload.subscription.endpoint)
    } catch {
      return respond(400, { error: 'Invalid push subscription endpoint.' })
    }
    const keys = payload.subscription.keys
    if (
      endpoint.protocol !== 'https:'
      || !isRecord(keys)
      || typeof keys.p256dh !== 'string'
      || typeof keys.auth !== 'string'
    ) {
      return respond(400, { error: 'Invalid push subscription.' })
    }

    const { error } = await adminClient.from('push_subscriptions').upsert({
      endpoint: endpoint.toString(),
      user_id: userId,
      subscription: payload.subscription,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'endpoint' })
    if (error) {
      console.error('Push subscription registration failed:', error.message)
      return respond(500, { error: 'Could not enable push notifications.' })
    }
    return respond(200, { registered: true })
  }

  if (payload.action === 'remove-subscription') {
    if (typeof payload.endpoint !== 'string') return respond(400, { error: 'Invalid push endpoint.' })
    const { error } = await adminClient
      .from('push_subscriptions')
      .delete()
      .eq('user_id', userId)
      .eq('endpoint', payload.endpoint)
    if (error) {
      console.error('Push subscription removal failed:', error.message)
      return respond(500, { error: 'Could not disable push notifications.' })
    }
    return respond(200, { removed: true })
  }

  if (payload.action !== 'publish-vote' || typeof payload.songId !== 'string') {
    return respond(400, { error: 'Invalid notification action.' })
  }

  const { data: canPublish, error: permissionError } = await userClient.rpc('has_house_permission', {
    p_page: 'vote_statistics',
    p_action: 'create',
  })
  if (permissionError) {
    console.error('Vote notification permission check failed:', permissionError.message)
    return respond(500, { error: 'Could not verify vote publishing permission.' })
  }
  if (canPublish !== true) return respond(403, { error: 'You cannot publish vote notifications.' })

  const { data: song, error: songError } = await adminClient
    .from('vote_songs')
    .select('id, title, status, month_id')
    .eq('id', payload.songId)
    .maybeSingle()
  if (songError) {
    console.error('Vote song lookup failed:', songError.message)
    return respond(500, { error: 'Could not load the vote item.' })
  }
  if (!song || song.status !== 'voting') return respond(409, { error: 'This item is not open for voting.' })

  const { data: month, error: monthError } = await adminClient
    .from('vote_months')
    .select('month, year, status, start_at, end_at')
    .eq('id', song.month_id)
    .maybeSingle()
  if (monthError) {
    console.error('Vote month lookup failed:', monthError.message)
    return respond(500, { error: 'Could not load the vote period.' })
  }
  if (!month || month.status !== 'open') {
    return respond(200, { skipped: true, reason: 'vote_period_not_open' })
  }
  const now = Date.now()
  if ((month.start_at && Date.parse(month.start_at) > now) || (month.end_at && Date.parse(month.end_at) <= now)) {
    return respond(200, { skipped: true, reason: 'vote_period_not_active' })
  }

  const { data: recipients, error: recipientError } = await adminClient
    .from('profiles')
    .select('id')
    .eq('status', 'active')
    .eq('approval_status', 'approved')
  if (recipientError) {
    console.error('Notification recipient lookup failed:', recipientError.message)
    return respond(500, { error: 'Could not find notification recipients.' })
  }
  if (!recipients?.length) return respond(200, { notificationsCreated: 0, pushSent: 0, pushFailed: 0 })

  const eventKey = `vote-published:${song.id}`
  const monthKey = `${month.year}-${String(month.month).padStart(2, '0')}`
  const notificationRows = recipients.map((recipient) => ({
    user_id: recipient.id,
    event_key: eventKey,
    type: 'vote_published',
    title: `Bình chọn mới: ${song.title}`,
    body: 'Bài hát mới đã mở bình chọn. Chạm để bình chọn ngay.',
    url: `/vote/${monthKey}/${song.id}`,
  }))
  const { data: createdNotifications, error: notificationError } = await adminClient
    .from('notifications')
    .upsert(notificationRows, { onConflict: 'user_id,event_key', ignoreDuplicates: true })
    .select('user_id')
  if (notificationError) {
    console.error('In-app notification creation failed:', notificationError.message)
    return respond(500, { error: 'Could not create in-app notifications.' })
  }

  const createdUserIds = [...new Set((createdNotifications ?? []).map((row) => row.user_id))]
  if (!createdUserIds.length) {
    return respond(200, { notificationsCreated: 0, pushSent: 0, pushFailed: 0 })
  }

  const { data: subscriptions, error: subscriptionsError } = await adminClient
    .from('push_subscriptions')
    .select('endpoint, subscription')
    .in('user_id', createdUserIds)
  if (subscriptionsError) {
    console.error('Push subscription lookup failed:', subscriptionsError.message)
    return respond(200, {
      notificationsCreated: createdUserIds.length,
      pushSent: 0,
      pushFailed: 0,
      pushError: 'Could not load device subscriptions.',
    })
  }
  if (!subscriptions?.length) {
    return respond(200, { notificationsCreated: createdUserIds.length, pushSent: 0, pushFailed: 0 })
  }

  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY')
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY')
  const subject = Deno.env.get('VAPID_SUBJECT')
  if (!publicKey || !privateKey || !subject) {
    console.error('VAPID configuration is incomplete.')
    return respond(200, {
      notificationsCreated: createdUserIds.length,
      pushSent: 0,
      pushFailed: subscriptions.length,
      pushError: 'VAPID secrets are incomplete.',
    })
  }

  webpush.setVapidDetails(subject, publicKey, privateKey)
  const results = await Promise.all(subscriptions.map(async (subscription) => {
    try {
      await webpush.sendNotification(subscription.subscription, JSON.stringify({
        title: `Bình chọn mới: ${song.title}`,
        body: 'Bài hát mới đã mở bình chọn. Chạm để bình chọn ngay.',
        url: `/vote/${monthKey}/${song.id}`,
      }))
      return true
    } catch (error) {
      const statusCode = isRecord(error) && typeof error.statusCode === 'number' ? error.statusCode : null
      if (statusCode === 404 || statusCode === 410) {
        const { error: deleteError } = await adminClient
          .from('push_subscriptions')
          .delete()
          .eq('endpoint', subscription.endpoint)
        if (deleteError) console.error('Expired push subscription cleanup failed:', deleteError.message)
      } else {
        console.error('Push delivery failed:', statusCode ?? 'unknown status')
      }
      return false
    }
  }))

  return respond(200, {
    notificationsCreated: createdUserIds.length,
    pushSent: results.filter(Boolean).length,
    pushFailed: results.filter((result) => !result).length,
  })
})
