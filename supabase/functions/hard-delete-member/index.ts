import { createClient } from 'npm:@supabase/supabase-js@2'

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

function stringArray(value: unknown): string[] | null {
  return Array.isArray(value) && value.every((item) => typeof item === 'string') ? value : null
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return respond(405, { error: 'Method not allowed' })

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    console.error('Hard-delete member is missing required Supabase environment variables.')
    return respond(500, { error: 'Member deletion is not configured.' })
  }

  const authorization = request.headers.get('Authorization')
  if (!authorization?.startsWith('Bearer ')) {
    return respond(401, { error: 'Sign in as an Admin to permanently delete a member.' })
  }

  let payload: unknown
  try {
    payload = await request.json()
  } catch {
    return respond(400, { error: 'Invalid request.' })
  }
  if (
    !isRecord(payload) ||
    typeof payload.member_id !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(payload.member_id)
  ) {
    return respond(400, { error: 'A valid member ID is required.' })
  }

  const caller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: userData, error: userError } = await caller.auth.getUser(
    authorization.slice('Bearer '.length),
  )
  if (userError || !userData.user) {
    return respond(401, { error: 'Your session is invalid or has expired.' })
  }

  const { data, error } = await caller.rpc('hard_delete_member', {
    p_member_id: payload.member_id,
  })
  if (error) {
    console.error('Hard-delete member request failed:', error.message)
    return respond(400, { error: error.message })
  }
  if (!isRecord(data)) {
    console.error('Hard-delete member returned an invalid cleanup result.')
    return respond(500, { error: 'The member was deleted, but file cleanup could not be completed.' })
  }

  const avatarPaths = stringArray(data.avatar_paths)
  const recordingPaths = stringArray(data.recording_paths)
  if (!avatarPaths || !recordingPaths) {
    console.error('Hard-delete member returned invalid storage paths.')
    return respond(500, { error: 'The member was deleted, but file cleanup could not be completed.' })
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const cleanupWarnings: string[] = []
  const cleanupResults = await Promise.all([
    avatarPaths.length ? admin.storage.from('avatars').remove(avatarPaths) : Promise.resolve({ error: null }),
    recordingPaths.length
      ? admin.storage.from('recording-files').remove(recordingPaths)
      : Promise.resolve({ error: null }),
  ])
  if (cleanupResults[0].error) {
    console.error('Hard-delete member avatar cleanup failed:', cleanupResults[0].error.message)
    cleanupWarnings.push('Không thể dọn một số ảnh đại diện đã lưu.')
  }
  if (cleanupResults[1].error) {
    console.error('Hard-delete member recording cleanup failed:', cleanupResults[1].error.message)
    cleanupWarnings.push('Không thể dọn một số tệp ghi âm đã lưu.')
  }

  return respond(200, { ok: true, cleanupWarnings })
})
