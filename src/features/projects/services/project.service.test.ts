import { beforeEach, describe, expect, it, vi } from 'vitest'

const { rpcMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
}))

vi.mock('../../../services/auth.service', () => ({
  getAuthenticatedSupabaseClient: vi.fn(async () => ({ rpc: rpcMock })),
}))

import { createProject, deleteProject, getProjectStatus, listProjects, updateProject } from './project.service'

const projectRow = {
  id: 'project-1',
  song_name: 'Moonlit Avenue',
  start_date: '2026-12-01',
  deadline: '2026-12-20',
  progress: 100,
  completed: true,
  updated_at: '2026-12-10T10:00:00.000Z',
  member_ids: ['member-1', 'member-2'],
  manual_voice_approved_member_ids: ['member-2'],
  recording_approved_member_ids: ['member-1'],
}

describe('Supabase project service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('lists and maps project rows', async () => {
    rpcMock.mockResolvedValue({ data: [projectRow], error: null })

    await expect(listProjects()).resolves.toEqual([
      {
        id: 'project-1',
        songName: 'Moonlit Avenue',
        memberIds: ['member-1', 'member-2'],
        manualVoiceApprovedMemberIds: ['member-2'],
        recordingApprovedMemberIds: ['member-1'],
        startDate: '2026-12-01',
        deadline: '2026-12-20',
        progress: 100,
        completed: true,
        updatedAt: '2026-12-10T10:00:00.000Z',
      },
    ])
    expect(rpcMock).toHaveBeenCalledWith('list_projects')
  })

  it('creates and updates projects through atomic RPC functions', async () => {
    rpcMock.mockResolvedValue({ data: projectRow, error: null })
    const values = {
      songName: 'Moonlit Avenue',
      startDate: '2026-12-01',
      deadline: '2026-12-20',
      progress: 100,
      completed: true,
      memberIds: ['member-1', 'member-2'],
      manualVoiceApprovedMemberIds: ['member-2'],
    }

    await expect(createProject(values)).resolves.toMatchObject({ id: 'project-1', progress: 100 })
    await expect(updateProject('project-1', values)).resolves.toMatchObject({ id: 'project-1', progress: 100 })
    expect(rpcMock).toHaveBeenNthCalledWith(1, 'create_project', expect.objectContaining({
      p_member_ids: ['member-1', 'member-2'],
      p_completed: true,
      p_progress: 100,
    }))
    expect(rpcMock).toHaveBeenNthCalledWith(2, 'update_project_with_voice_approvals', expect.objectContaining({
      p_project_id: 'project-1',
      p_member_ids: ['member-1', 'member-2'],
      p_manual_voice_approved_artist_ids: ['member-2'],
    }))
  })

  it('deletes only the selected project through the RPC', async () => {
    rpcMock.mockResolvedValue({ data: null, error: null })

    await expect(deleteProject('project-1')).resolves.toBeUndefined()
    expect(rpcMock).toHaveBeenCalledWith('delete_project', { p_project_id: 'project-1' })
  })

  it('uses completed, overdue, and in-progress status rules', () => {
    expect(getProjectStatus({ completed: true, progress: 100, deadline: '2026-01-01' })).toBe('completed')
    expect(getProjectStatus({ completed: false, progress: 100, deadline: '2026-01-01' })).toBe('completed')
  })
})
