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

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return respond(405, { error: 'Method not allowed' })

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    console.error('Username sign-in is missing required Supabase environment variables.')
    return respond(500, { error: 'Authentication service is not configured.' })
  }

  let payload: unknown
  try {
    payload = await request.json()
  } catch {
    return respond(400, { error: 'Invalid request.' })
  }

  if (
    typeof payload !== 'object' ||
    payload === null ||
    !('username' in payload) ||
    !('password' in payload)
  ) {
    return respond(400, { error: 'Invalid request.' })
  }
  if (
    typeof payload.username !== 'string' ||
    !/^[a-zA-Z0-9._-]+$/.test(payload.username) ||
    typeof payload.password !== 'string' ||
    payload.password.length === 0
  ) {
    return respond(400, { error: 'Enter a valid username and password.' })
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('id')
    .eq('username', payload.username.toLowerCase())
    .maybeSingle()

  if (profileError) {
    console.error('Username lookup failed:', profileError.message)
    return respond(500, { error: 'Could not sign in at this time.' })
  }
  if (!profile) return respond(401, { error: 'Invalid username or password.' })

  const { data: account, error: accountError } = await admin.auth.admin.getUserById(profile.id)
  if (accountError || !account.user?.email) {
    if (accountError) console.error('Account lookup failed:', accountError.message)
    return respond(401, { error: 'Invalid username or password.' })
  }

  const authResponse = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      apikey: anonKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email: account.user.email, password: payload.password }),
  })

  let authResult: unknown
  try {
    authResult = await authResponse.json()
  } catch {
    console.error('Supabase password authentication returned invalid JSON.')
    return respond(502, { error: 'Could not sign in at this time.' })
  }

  if (!authResponse.ok) {
    const authMessage =
      typeof authResult === 'object' && authResult !== null && 'msg' in authResult
        ? String(authResult.msg)
        : typeof authResult === 'object' && authResult !== null && 'message' in authResult
          ? String(authResult.message)
          : ''
    if (authMessage.toLowerCase().includes('email not confirmed')) {
      return respond(200, {
        access_state: 'email_unverified',
        message: 'Please verify your email address before signing in.',
      })
    }
    if (authResponse.status >= 500) {
      console.error('Supabase password authentication failed with status:', authResponse.status)
      return respond(502, { error: 'Could not sign in at this time.' })
    }
    return respond(401, { error: 'Invalid username or password.' })
  }

  if (!account.user.email_confirmed_at) {
    return respond(200, {
      access_state: 'email_unverified',
      message: 'Please verify your email address before signing in.',
    })
  }

  const { data: accessProfile, error: accessProfileError } = await admin
    .from('profiles')
    .select('approval_status, status')
    .eq('id', profile.id)
    .maybeSingle()

  if (accessProfileError) {
    console.error('Account access lookup failed:', accessProfileError.message)
    return respond(500, { error: 'Could not sign in at this time.' })
  }
  if (!accessProfile) return respond(401, { error: 'Invalid username or password.' })

  if (accessProfile.status !== 'active') {
    return respond(200, { access_state: 'inactive', message: 'This account is inactive.' })
  }
  if (accessProfile.approval_status === 'pending') {
    return respond(200, { access_state: 'pending', message: 'Your account is awaiting Admin or QTV approval.' })
  }
  if (accessProfile.approval_status === 'rejected') {
    return respond(200, { access_state: 'rejected', message: 'This account was not approved.' })
  }
  if (accessProfile.approval_status !== 'approved') {
    console.error('Account access lookup returned an unsupported approval state.')
    return respond(500, { error: 'Could not sign in at this time.' })
  }

  const session: unknown = authResult
  if (
    typeof session !== 'object' ||
    session === null ||
    !('access_token' in session) ||
    !('refresh_token' in session)
  ) {
    console.error('Supabase password authentication returned an invalid session.')
    return respond(502, { error: 'Could not sign in at this time.' })
  }

  return respond(200, {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
  })
})
