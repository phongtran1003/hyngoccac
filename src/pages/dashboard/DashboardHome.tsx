import { useQuery } from '@tanstack/react-query'
import { format, formatDistanceToNow, parseISO } from 'date-fns'
import { Activity, ArrowUpRight, CircleCheck, Clock3, Music2, Users } from 'lucide-react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
} from 'recharts'
import { useAuth } from '../../dashboard/useAuth'
import { getProjectStatus, listProjects } from '../../features/projects/services/project.service'
import { listMembers } from '../../features/members/services/member.service'
import { listRecentActivities, type ActivityItem } from '../../features/activity/services/activity.service'
import Avatar from '../../components/shared/Avatar'
import { getWeeklyProjectUpdates } from '../../dashboard/metrics'

function DashboardHome() {
  const { user } = useAuth()
  const projectsQuery = useQuery({ queryKey: ['projects'], queryFn: listProjects })
  const membersQuery = useQuery({ queryKey: ['members'], queryFn: listMembers })
  const activitiesQuery = useQuery({
    queryKey: ['activities', 'recent'],
    queryFn: () => listRecentActivities(5, 0),
  })

  if (projectsQuery.isError || membersQuery.isError) {
    return <p className="page-error">Some dashboard information could not be loaded. Refresh and try again.</p>
  }

  const projects = projectsQuery.data ?? []
  const chartData = getWeeklyProjectUpdates(projects)
  const activeProjects = projects.filter((project) => getProjectStatus(project) !== 'completed').length
  const activeMembers = (membersQuery.data ?? []).filter((member) => member.status === 'active').length

  return (
    <div className="dashboard-page">
      <div className="welcome-panel">
        <div>
          <span className="section-eyebrow">YOUR Hy Ngọc Các</span>
          <h1>Good to see you, {user?.stageName ?? 'there'} <span aria-hidden="true">✦</span></h1>
          <p>Here’s what’s happening with your Hy Ngọc Các today.</p>
        </div>
        <div className="welcome-art" aria-hidden="true">
          <Music2 size={26} />
          <span className="welcome-wave" />
          <span className="welcome-wave wave-small" />
        </div>
      </div>

      <section className="stat-grid" aria-label="Workspace overview">
        <article className="stat-card">
          <span className="stat-icon stat-violet"><Music2 size={19} /></span>
          <div className="stat-label">Projects in motion</div>
          <strong>{projectsQuery.isLoading ? '—' : activeProjects}</strong>
          <span className="stat-note">Across your house</span>
        </article>
        <article className="stat-card">
          <span className="stat-icon stat-peach"><Users size={19} /></span>
          <div className="stat-label">Active members</div>
          <strong>{membersQuery.isLoading ? '—' : activeMembers}</strong>
          <span className="stat-note">Making music together</span>
        </article>
        <article className="stat-card">
          <span className="stat-icon stat-green"><CircleCheck size={19} /></span>
          <div className="stat-label">Finished songs</div>
          <strong>{projectsQuery.isLoading ? '—' : projects.length - activeProjects}</strong>
          <span className="stat-note">Ready to celebrate</span>
        </article>
      </section>

      <section className="dashboard-grid">
        <article className="dashboard-card chart-card">
          <div className="card-heading">
            <div>
              <h2>Creative rhythm</h2>
              <p>Projects updated over the last 7 days</p>
            </div>
            <span className="card-heading-icon"><Activity size={17} /></span>
          </div>
          <div className="chart-area">
            {projectsQuery.isLoading ? (
              <div className="chart-empty-state">Loading project updates…</div>
            ) : chartData.every((day) => day.projects === 0) ? (
              <div className="chart-empty-state">No projects updated in the last 7 days.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ left: -18, right: 4, top: 8, bottom: 0 }}>
                  <defs>
                    <linearGradient id="activityFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#7466c2" stopOpacity={0.2} />
                      <stop offset="100%" stopColor="#7466c2" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 5" />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{ background: 'var(--surface)', borderColor: 'var(--border)', borderRadius: 10 }}
                    labelStyle={{ color: 'var(--text)' }}
                  />
                  <Area type="monotone" dataKey="projects" name="Updated projects" stroke="#7466c2" strokeWidth={2.5} fill="url(#activityFill)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </article>

        <article className="dashboard-card next-up-card">
          <div className="card-heading">
            <div>
              <h2>On the horizon</h2>
              <p>Deadlines coming up</p>
            </div>
            <Clock3 size={18} className="muted-icon" />
          </div>
          <div className="upcoming-list">
            {projects
              .filter((project) => getProjectStatus(project) === 'in-progress')
              .sort((a, b) => a.deadline.localeCompare(b.deadline))
              .slice(0, 3)
              .map((project) => (
                <div className="upcoming-item" key={project.id}>
                  <span className="upcoming-mark"><Music2 size={15} /></span>
                  <div className="upcoming-copy">
                    <strong>{project.songName}</strong>
                    <span>{format(parseISO(project.deadline), 'MMM d, yyyy')}</span>
                  </div>
                  <ArrowUpRight size={15} className="muted-icon" />
                </div>
              ))}
            {!projects.some((project) => getProjectStatus(project) === 'in-progress') && (
              <p className="empty-note">No upcoming deadlines right now.</p>
            )}
          </div>
        </article>
      </section>

      <section className="dashboard-card activity-card">
        <div className="card-heading">
          <div>
            <h2>Recent activity</h2>
            <p>A few things your house has been up to</p>
          </div>
          <span className="activity-count">Latest 5</span>
        </div>
        {activitiesQuery.isLoading ? (
          <div className="activity-list" aria-label="Loading recent activity" aria-busy="true">
            {Array.from({ length: 5 }, (_, index) => (
              <div className="activity-loading-row" key={index}>
                <span className="activity-skeleton-avatar" />
                <span className="activity-skeleton-line" />
                <span className="activity-skeleton-time" />
              </div>
            ))}
          </div>
        ) : activitiesQuery.isError ? (
          <div className="activity-state is-error" role="alert">
            <p>Could not load recent activity.</p>
            <button type="button" className="button button-outline" onClick={() => void activitiesQuery.refetch()}>Retry</button>
          </div>
        ) : activitiesQuery.data?.length ? (
          <div className="activity-list">
            {activitiesQuery.data.map((item) => {
              const happenedAt = parseISO(item.createdAt)
              return (
                <div className="activity-row" key={item.id}>
                  <Avatar name={item.actorName} src={item.actorAvatarUrl ?? undefined} size="sm" />
                  <ActivityTypeIcon item={item} />
                  <ActivityDescription item={item} />
                  <time dateTime={item.createdAt}>
                    {formatDistanceToNow(happenedAt, { addSuffix: true })}
                  </time>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="activity-state">No activity yet. New project and member updates will appear here.</div>
        )}
      </section>
    </div>
  )
}

function ActivityTypeIcon({ item }: { item: ActivityItem }) {
  const Icon = item.entityType === 'project' ? Music2 : Users
  return (
    <span className={`activity-type-icon activity-type-${item.entityType}`} aria-hidden="true">
      <Icon size={13} />
    </span>
  )
}

function ActivityDescription({ item }: { item: ActivityItem }) {
  const actor = item.actorName
  const entityName = metadataText(item, 'entity_name') ?? item.description ?? 'a record'
  const memberName = metadataText(item, 'member_name') ?? 'a member'

  switch (item.action) {
    case 'project_created':
      return <p><strong>{actor}</strong> created project <b>{entityName}</b>.</p>
    case 'project_updated':
      return <p><strong>{actor}</strong> updated project <b>{entityName}</b>.</p>
    case 'project_progress_updated':
      return <p><strong>{actor}</strong> updated progress on <b>{entityName}</b> ({metadataText(item, 'old_progress') ?? '?'}% → {metadataText(item, 'new_progress') ?? '?'}%).</p>
    case 'project_completed':
      return <p><strong>{actor}</strong> completed project <b>{entityName}</b>.</p>
    case 'project_deadline_changed':
      return <p><strong>{actor}</strong> changed the deadline for <b>{entityName}</b>.</p>
    case 'project_member_added':
      return <p><strong>{actor}</strong> added <b>{memberName}</b> to <b>{entityName}</b>.</p>
    case 'project_member_removed':
      return <p><strong>{actor}</strong> removed <b>{memberName}</b> from <b>{entityName}</b>.</p>
    case 'member_joined':
      return <p><strong>{actor}</strong> joined the house.</p>
    case 'member_profile_updated':
      return <p><strong>{actor}</strong> updated the profile for <b>{entityName}</b>.</p>
    case 'member_role_changed':
      return <p><strong>{actor}</strong> changed the role for <b>{entityName}</b> to {metadataText(item, 'new_role') ?? 'a new role'}.</p>
    case 'member_status_changed':
      return <p><strong>{actor}</strong> changed <b>{entityName}</b> to {metadataText(item, 'new_status') ?? 'a new status'}.</p>
    default:
      return null
  }
}

function metadataText(item: ActivityItem, key: string): string | null {
  const value = item.metadata[key]
  return typeof value === 'string' || typeof value === 'number' ? String(value) : null
}

export default DashboardHome
