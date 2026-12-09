import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { format, parseISO } from 'date-fns'
import { ArrowDownWideNarrow, ArrowUpWideNarrow, CalendarDays, ChevronLeft, ChevronRight, Eye, FileSpreadsheet, Filter, Music2, Pencil, Plus, Search, Trash2, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import Avatar from '../../../components/shared/Avatar'
import ConfirmDialog from '../../../components/shared/ConfirmDialog'
import PageHeader from '../../../components/shared/PageHeader'
import { hasPermission } from '../../../dashboard/permissions'
import type { Artist, MusicProject, ProjectStatus } from '../../../dashboard/types'
import { useAuth } from '../../../dashboard/useAuth'
import { listArtists } from '../../artists/services/artist.service'
import ProjectDetailsModal from '../components/ProjectDetailsModal'
import ProjectExportModal from '../components/ProjectExportModal'
import ProjectFormModal from '../components/ProjectFormModal'
import type { ProjectFormValues } from '../schemas/project.schema'
import { exportProjectsToExcel } from '../services/project-export.service'
import { createProject, deleteProject, getProjectStatus, listProjects, updateProject } from '../services/project.service'

const pageSize = 6
type SortKey = 'songName' | 'startDate' | 'deadline' | 'progress'

function ProjectsPage() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const canCreate = hasPermission(user, 'projects', 'create')
  const canEdit = hasPermission(user, 'projects', 'edit')
  const canDelete = hasPermission(user, 'projects', 'delete')
  const { data: projects = [], isLoading, isError } = useQuery({ queryKey: ['projects'], queryFn: listProjects })
  const { data: members = [] } = useQuery({ queryKey: ['artists'], queryFn: listArtists })
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [memberFilter, setMemberFilter] = useState('all')
  const [monthFilter, setMonthFilter] = useState('')
  const [sortKey, setSortKey] = useState<SortKey>('deadline')
  const [ascending, setAscending] = useState(true)
  const [page, setPage] = useState(1)
  const [formOpen, setFormOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [editing, setEditing] = useState<MusicProject | null>(null)
  const [selectedProject, setSelectedProject] = useState<MusicProject | null>(null)
  const [deleting, setDeleting] = useState<MusicProject | null>(null)

  const createMutation = useMutation({
    mutationFn: createProject,
    onSuccess: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: ['projects'] }),
      queryClient.invalidateQueries({ queryKey: ['activities', 'recent'] }),
    ]),
  })
  const updateMutation = useMutation({
    mutationFn: ({ id, values }: { id: string; values: ProjectFormValues }) => updateProject(id, values),
    onSuccess: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: ['projects'] }),
      queryClient.invalidateQueries({ queryKey: ['activities', 'recent'] }),
    ]),
  })
  const deleteMutation = useMutation({
    mutationFn: deleteProject,
    onSuccess: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: ['projects'] }),
      queryClient.invalidateQueries({ queryKey: ['activities', 'recent'] }),
    ]),
  })

  const filteredProjects = useMemo(() => {
    const filtered = projects.filter((project) => {
      const status = getProjectStatus(project)
      const matchesSearch = `${project.songName} ${project.memberIds.map((id) => members.find((member) => member.id === id)?.stageName ?? '').join(' ')}`
        .toLowerCase()
        .includes(search.toLowerCase())
      return (
        matchesSearch &&
        (statusFilter === 'all' || status === statusFilter) &&
        (memberFilter === 'all' || project.memberIds.includes(memberFilter)) &&
        (!monthFilter || project.startDate.startsWith(monthFilter))
      )
    })
    filtered.sort((left, right) => {
      const a = left[sortKey]
      const b = right[sortKey]
      const result = typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b))
      return ascending ? result : -result
    })
    return filtered
  }, [projects, members, search, statusFilter, memberFilter, monthFilter, sortKey, ascending])

  const totalPages = Math.max(1, Math.ceil(filteredProjects.length / pageSize))
  const currentPage = Math.min(page, totalPages)
  const visibleProjects = filteredProjects.slice((currentPage - 1) * pageSize, currentPage * pageSize)

  const handleSave = async (values: ProjectFormValues) => {
    try {
      if (editing) {
        await updateMutation.mutateAsync({ id: editing.id, values })
        toast.success(`${values.songName} was updated.`)
      } else {
        await createMutation.mutateAsync(values)
        toast.success(`${values.songName} was added to PJ Management.`)
      }
      setFormOpen(false)
      setEditing(null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save this project.')
    }
  }

  const handleDelete = async () => {
    if (!deleting) return
    try {
      await deleteMutation.mutateAsync(deleting.id)
      toast.success(`${deleting.songName} was deleted.`)
      setDeleting(null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete this project.')
    }
  }

  const openEdit = (project: MusicProject) => {
    setSelectedProject(null)
    setEditing(project)
    setFormOpen(true)
  }

  const openCreate = () => {
    setEditing(null)
    setFormOpen(true)
  }

  const setSort = (key: SortKey) => {
    setPage(1)
    if (sortKey === key) setAscending((value) => !value)
    else {
      setSortKey(key)
      setAscending(true)
    }
  }

  const handleExport = (month?: string) => {
    try {
      const count = exportProjectsToExcel(projects, members, month)
      if (!count) {
        toast.error(month ? 'No projects start in the selected month.' : 'There are no projects to export.')
        return
      }
      toast.success(`${count} project${count === 1 ? '' : 's'} exported to Excel.`)
      setExportOpen(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not export projects.')
    }
  }

  return (
    <div className="dashboard-page">
      <PageHeader
        title="PJ Management"
        subtitle="Manage your music projects, songs, team members, deadlines, and progress."
        actions={
          <>
            <button type="button" className="button button-outline" onClick={() => setExportOpen(true)} disabled={isLoading || isError}>
              <FileSpreadsheet size={17} /> Export Excel
            </button>
            {canCreate && <button className="button button-primary" onClick={openCreate}><Plus size={17} /> Add New PJ</button>}
          </>
        }
      />

      <section className="data-card">
        <div className="table-toolbar">
          <label className="toolbar-search">
            <Search size={17} />
            <input
              value={search}
              onChange={(event) => { setSearch(event.target.value); setPage(1) }}
              placeholder="Search songs or members"
              aria-label="Search projects"
            />
          </label>
          <div className="toolbar-filters">
            <label className="filter-control">
              <Filter size={15} />
              <select aria-label="Filter by status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1) }}>
                <option value="all">All statuses</option>
                <option value="in-progress">In Progress</option>
                <option value="overdue">Overdue</option>
                <option value="completed">Completed</option>
              </select>
            </label>
            <label className="filter-control">
              <Users size={15} />
              <select aria-label="Filter by member" value={memberFilter} onChange={(event) => { setMemberFilter(event.target.value); setPage(1) }}>
                <option value="all">All members</option>
                {members.map((member) => <option value={member.id} key={member.id}>{member.stageName}</option>)}
              </select>
            </label>
            <label className="filter-control filter-date">
              <CalendarDays size={15} />
              <input aria-label="Filter by start month" type="month" value={monthFilter} onChange={(event) => { setMonthFilter(event.target.value); setPage(1) }} />
            </label>
          </div>
        </div>

        {isLoading ? (
          <div className="table-state">Loading your music projects…</div>
        ) : isError ? (
          <div className="table-state is-error">Could not load projects. Refresh to try again.</div>
        ) : (
          <>
            <div className="table-scroll">
              <table className="data-table projects-table">
                <thead>
                  <tr>
                    <th><button className="sort-button" onClick={() => setSort('songName')}>Song Name {sortKey === 'songName' && (ascending ? <ArrowUpWideNarrow size={13} /> : <ArrowDownWideNarrow size={13} />)}</button></th>
                    <th>Participants</th>
                    <th>Members</th>
                    <th><button className="sort-button" onClick={() => setSort('startDate')}>PJ Start Date {sortKey === 'startDate' && (ascending ? <ArrowUpWideNarrow size={13} /> : <ArrowDownWideNarrow size={13} />)}</button></th>
                    <th><button className="sort-button" onClick={() => setSort('deadline')}>Deadline {sortKey === 'deadline' && (ascending ? <ArrowUpWideNarrow size={13} /> : <ArrowDownWideNarrow size={13} />)}</button></th>
                    <th><button className="sort-button" onClick={() => setSort('progress')}>Progress {sortKey === 'progress' && (ascending ? <ArrowUpWideNarrow size={13} /> : <ArrowDownWideNarrow size={13} />)}</button></th>
                    <th>Status</th>
                    <th><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {visibleProjects.map((project) => (
                    <ProjectRow
                      key={project.id}
                      project={project}
                      members={members}
                      onView={() => setSelectedProject(project)}
                      onEdit={() => openEdit(project)}
                      onDelete={() => setDeleting(project)}
                      canEdit={canEdit}
                      canDelete={canDelete}
                    />
                  ))}
                </tbody>
              </table>
              {!visibleProjects.length && <div className="table-state">No projects match those filters. Try broadening your search.</div>}
            </div>
            <div className="table-footer">
              <span>Showing {filteredProjects.length ? (currentPage - 1) * pageSize + 1 : 0}–{Math.min(currentPage * pageSize, filteredProjects.length)} of {filteredProjects.length} projects</span>
              <div className="pagination">
                <button aria-label="Previous page" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={16} /></button>
                <span>Page {currentPage} of {totalPages}</span>
                <button aria-label="Next page" disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)}><ChevronRight size={16} /></button>
              </div>
            </div>
          </>
        )}
      </section>

      {formOpen && (
        <ProjectFormModal
          members={members}
          project={editing}
          busy={createMutation.isPending || updateMutation.isPending}
          onClose={() => { setFormOpen(false); setEditing(null) }}
          onSave={handleSave}
        />
      )}
      {exportOpen && (
        <ProjectExportModal
          projects={projects}
          onClose={() => setExportOpen(false)}
          onExport={handleExport}
        />
      )}
      {selectedProject && (
        <ProjectDetailsModal
          project={selectedProject}
          members={members}
          canEdit={canEdit}
          onClose={() => setSelectedProject(null)}
          onEdit={() => openEdit(selectedProject)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title="Delete this PJ?"
          message={`“${deleting.songName}” will be permanently removed. This can’t be undone.`}
          onCancel={() => setDeleting(null)}
          onConfirm={() => void handleDelete()}
          busy={deleteMutation.isPending}
        />
      )}
    </div>
  )
}

interface ProjectRowProps {
  project: MusicProject
  members: Artist[]
  onView: () => void
  onEdit: () => void
  onDelete: () => void
  canEdit: boolean
  canDelete: boolean
}

function ProjectRow({ project, members, onView, onEdit, onDelete, canEdit, canDelete }: ProjectRowProps) {
  const participants = members.filter((member) => project.memberIds.includes(member.id))
  const shownMembers = participants.slice(0, 2)
  const status: ProjectStatus = getProjectStatus(project)
  const progress = project.completed || project.progress >= 100 ? 100 : project.progress

  return (
    <tr>
      <td>
        <button className="song-cell" onClick={onView}>
          <span className="song-icon"><Music2 size={16} /></span>
          <span><strong>{project.songName}</strong><small>Updated {format(parseISO(project.updatedAt), 'MMM d')}</small></span>
        </button>
      </td>
      <td><span className="participant-count"><Users size={14} /> {project.memberIds.length}</span></td>
      <td>
        <div className="member-stack">
          <div className="avatar-stack">
            {shownMembers.map((member) => <Avatar key={member.id} name={member.stageName} src={member.avatarUrl ?? undefined} size="sm" />)}
            {participants.length > 2 && <span className="avatar-overflow">+{participants.length - 2}</span>}
          </div>
          <span>{shownMembers.map((member) => member.stageName).join(', ')}{participants.length > 2 ? ` +${participants.length - 2}` : ''}</span>
        </div>
      </td>
      <td>{format(parseISO(project.startDate), 'MMM d, yyyy')}</td>
      <td className={status === 'overdue' ? 'overdue-date' : ''}>{format(parseISO(project.deadline), 'MMM d, yyyy')}</td>
      <td>
        <div className="table-progress">
          <div className="progress-track"><span style={{ width: `${progress}%` }} /></div>
          <small>{progress}%</small>
        </div>
      </td>
      <td><span className={`status-badge status-${status}`}>{status === 'in-progress' ? 'In Progress' : status === 'overdue' ? 'Overdue' : 'Completed'}</span></td>
      <td>
        <div className="row-actions">
          <button className="icon-button" aria-label={`View ${project.songName}`} onClick={onView}><Eye size={16} /></button>
          {canEdit && <button className="icon-button" aria-label={`Edit ${project.songName}`} onClick={onEdit}><Pencil size={15} /></button>}
          {canDelete && <button className="icon-button action-delete" aria-label={`Delete ${project.songName}`} onClick={onDelete}><Trash2 size={15} /></button>}
        </div>
      </td>
    </tr>
  )
}

export default ProjectsPage
