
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
    return <p className="page-error">Không thể tải một số thông tin tổng quan. Vui lòng tải lại trang và thử lại.</p>
  }

  const projects = projectsQuery.data ?? []
  const chartData = getWeeklyProjectUpdates(projects)
  const activeProjects = projects.filter((project) => getProjectStatus(project) !== 'completed').length
  const activeMembers = (membersQuery.data ?? []).filter((member) => member.status === 'active').length

  return (
    <div className="dashboard-page">
      <div className="welcome-panel">
        <div>
          <span className="section-eyebrow">HY NGỌC CÁC CỦA BẠN</span>
          <h1>Rất vui được gặp bạn, {user?.stageName ?? 'bạn'} <span aria-hidden="true">✦</span></h1>
          <p>Đây là những gì đang diễn ra với Hy Ngọc Các của bạn hôm nay.</p>
        </div>
        <div className="welcome-art" aria-hidden="true">
          <Music2 size={26} />
          <span className="welcome-wave" />
          <span className="welcome-wave wave-small" />
        </div>
      </div>

      <section className="stat-grid" aria-label="Tổng quan hoạt động">
        <article className="stat-card">
          <span className="stat-icon stat-violet"><Music2 size={19} /></span>
          <div className="stat-label">Dự án đang triển khai</div>
          <strong>{projectsQuery.isLoading ? '—' : activeProjects}</strong>
          <span className="stat-note">Trong toàn bộ nhà</span>
        </article>
        <article className="stat-card">
          <span className="stat-icon stat-peach"><Users size={19} /></span>
          <div className="stat-label">Thành viên đang hoạt động</div>
          <strong>{membersQuery.isLoading ? '—' : activeMembers}</strong>
          <span className="stat-note">Cùng nhau làm nhạc</span>
        </article>
        <article className="stat-card">
          <span className="stat-icon stat-green"><CircleCheck size={19} /></span>
          <div className="stat-label">Bài hát đã hoàn thành</div>
          <strong>{projectsQuery.isLoading ? '—' : projects.length - activeProjects}</strong>
          <span className="stat-note">Sẵn sàng ra mắt</span>
        </article>
      </section>

      <section className="dashboard-grid">
        <article className="dashboard-card chart-card">
          <div className="card-heading">
            <div>
              <h2>Nhịp điệu sáng tạo</h2>
              <p>Số dự án được cập nhật trong 7 ngày qua</p>
            </div>
            <span className="card-heading-icon"><Activity size={17} /></span>
          </div>
          <div className="chart-area">
            {projectsQuery.isLoading ? (
              <div className="chart-empty-state">Đang tải dữ liệu cập nhật dự án…</div>
            ) : chartData.every((day) => day.projects === 0) ? (
              <div className="chart-empty-state">Không có dự án nào được cập nhật trong 7 ngày qua.</div>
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
                  <Area type="monotone" dataKey="projects" name="Dự án được cập nhật" stroke="#7466c2" strokeWidth={2.5} fill="url(#activityFill)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </article>

        <article className="dashboard-card next-up-card">
          <div className="card-heading">
            <div>
              <h2>Sắp tới</h2>
              <p>Các hạn chót đang đến gần</p>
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
                    <span>{format(parseISO(project.deadline), 'dd/MM/yyyy')}</span>
                  </div>
                  <ArrowUpRight size={15} className="muted-icon" />
                </div>
              ))}
            {!projects.some((project) => getProjectStatus(project) === 'in-progress') && (
              <p className="empty-note">Hiện chưa có hạn chót nào sắp đến.</p>
            )}
          </div>
        </article>
      </section>

      <section className="dashboard-card activity-card">
        <div className="card-heading">
          <div>
            <h2>Hoạt động gần đây</h2>
            <p>Những hoạt động mới nhất của các thành viên trong 7 ngày qua</p>
          </div>
          <span className="activity-count">5 hoạt động mới nhất</span>
        </div>
        {activitiesQuery.isLoading ? (
          <div className="activity-list" aria-label="Đang tải hoạt động gần đây" aria-busy="true">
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
            <p>Không thể tải danh sách hoạt động gần đây.</p>
            <button type="button" className="button button-outline" onClick={() => void activitiesQuery.refetch()}>Thử lại</button>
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
          <div className="activity-state">Chưa có hoạt động nào. Các cập nhật dự án và thành viên mới sẽ xuất hiện tại đây.</div>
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
  const entityName = metadataText(item, 'entity_name') ?? item.description ?? 'một bản ghi'
  const memberName = metadataText(item, 'member_name') ?? 'một thành viên'

  switch (item.action) {
    case 'project_created':
      return <p><strong>{actor}</strong> đã tạo dự án <b>{entityName}</b>.</p>
    case 'project_updated':
      return <p><strong>{actor}</strong> đã cập nhật dự án <b>{entityName}</b>.</p>
    case 'project_progress_updated':
      return <p><strong>{actor}</strong> đã cập nhật tiến độ <b>{entityName}</b> ({metadataText(item, 'old_progress') ?? '?'}% → {metadataText(item, 'new_progress') ?? '?'}%).</p>
    case 'project_completed':
      return <p><strong>{actor}</strong> đã hoàn thành dự án <b>{entityName}</b>.</p>
    case 'project_deadline_changed':
      return <p><strong>{actor}</strong> đã thay đổi hạn chót của dự án <b>{entityName}</b>.</p>
    case 'project_member_added':
      return <p><strong>{actor}</strong> đã thêm <b>{memberName}</b> vào dự án <b>{entityName}</b>.</p>
    case 'project_member_removed':
      return <p><strong>{actor}</strong> đã xóa <b>{memberName}</b> khỏi dự án <b>{entityName}</b>.</p>
    case 'member_joined':
      return <p><strong>{actor}</strong> đã tham gia Hy Ngọc Các.</p>
    case 'member_profile_updated':
      return <p><strong>{actor}</strong> đã cập nhật hồ sơ của <b>{entityName}</b>.</p>
    case 'member_role_changed':
      return <p><strong>{actor}</strong> đã thay đổi vai trò của <b>{entityName}</b> thành {metadataText(item, 'new_role') ?? 'vai trò mới'}.</p>
    case 'member_status_changed':
      return <p><strong>{actor}</strong> đã thay đổi trạng thái của <b>{entityName}</b> thành {metadataText(item, 'new_status') ?? 'trạng thái mới'}.</p>
    default:
      return null
  }
}

function metadataText(item: ActivityItem, key: string): string | null {
  const value = item.metadata[key]
  return typeof value === 'string' || typeof value === 'number' ? String(value) : null
}

export default DashboardHome
