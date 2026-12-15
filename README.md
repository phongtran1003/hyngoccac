# Hy Ngọc Các Manager

Private music-house collaboration manager built with React, TypeScript, Vite, Tailwind CSS 4, React Router, TanStack Query, and Supabase Auth.

## Local setup

1. Run `npm run dev` for local demo mode. Sign in with username `shyn` and any password. Demo profiles, projects, members, and appearance settings are saved in this browser; passwords are never saved.
2. Run `npm run build`, `npm run lint`, and `npm test` to validate the app.
3. To use Supabase Auth, copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from your Supabase project.
4. Apply all SQL files in `supabase/migrations` in filename order. This creates the profiles, fixed Admin/QTV/Member roles, projects, artists, activity logs, account approval workflow, and row-level security.
5. In Supabase Auth settings, enable email confirmation for the Email provider and configure the site URL/redirect allow-list to include `{your-app-origin}/auth/callback`. The database and username sign-in endpoint require Supabase Auth’s confirmed-email timestamp; Supabase may treat addresses as confirmed when email confirmation is disabled, so keep this setting enabled.
6. Deploy the public sign-in endpoint with `supabase functions deploy username-login --no-verify-jwt`. It uses `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` only on the server.
7. After applying the migrations, deploy the Admin-only permanent member deletion endpoint with `supabase functions deploy hard-delete-member`. It uses `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` only on the server.

Create an artist with a stage name from the Artists page before assigning them to a PJ. After the person registers, map their account to that artist from House Members. Existing project participants are migrated to artist profiles. Recent activity is recorded by database triggers for project changes, project assignments, member registration, and profile, role, or status updates. The signup trigger stores the username and stage name in `public.profiles` without storing passwords or exposing email addresses there. Email confirmation follows the Supabase project's Auth settings. Username sign-in resolves account details inside the Edge Function; email sign-in uses Supabase Auth directly.

The account-approval migration marks existing profiles approved while preserving their active/inactive status. Existing accounts must still have verified email addresses. New registrations start pending; an Admin or QTV can approve or reject verified registrations from **Account Approvals**. Role migrations preserve Admin and Member assignments, add QTV, map existing custom-role assignments to Member, and reset Member/QTV to the standard member permissions. At least one existing active, verified Admin must remain available to manage approvals and roles.
