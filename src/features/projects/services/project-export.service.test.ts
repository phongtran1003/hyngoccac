import { describe, expect, it } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
import type { Artist, MusicProject } from '../../../dashboard/types'
import { createProjectsWorkbook } from './project-export.service'

const projects: MusicProject[] = [
  {
    id: 'project-1',
    songName: 'Moon & Stars',
    memberIds: ['member-1'],
    manualVoiceApprovedMemberIds: [],
    recordingApprovedMemberIds: [],
    startDate: '2026-12-01',
    deadline: '2026-12-20',
    progress: 40,
    completed: false,
    updatedAt: '2026-12-10T10:00:00.000Z',
  },
  {
    id: 'project-2',
    songName: 'January Song',
    memberIds: [],
    manualVoiceApprovedMemberIds: [],
    recordingApprovedMemberIds: [],
    startDate: '2027-01-01',
    deadline: '2027-01-20',
    progress: 100,
    completed: true,
    updatedAt: '2027-01-02T10:00:00.000Z',
  },
]

const members: Artist[] = [
  {
    id: 'member-1',
    stageName: 'Singer',
    facebookName: null,
    facebookUrl: null,
    status: 'active',
    username: 'singer',
    accountId: null,
    accountStageName: null,
    accountAvatarUrl: null,
    accountAvatarRef: null,
    avatarPath: null,
    createdAt: '2026-01-01',
  },
]

describe('project Excel export', () => {
  it('creates a valid workbook with all projects and escaped member/song text', () => {
    const workbookFiles = unzipSync(createProjectsWorkbook(projects, members))
    const sheet = strFromU8(workbookFiles['xl/worksheets/sheet1.xml'])

    expect(workbookFiles['[Content_Types].xml']).toBeDefined()
    expect(sheet).toContain('Moon &amp; Stars')
    expect(sheet).toContain('Singer')
    expect(sheet).toContain('January Song')
    expect(sheet).toContain('Hoàn thành')
  })

  it('limits the workbook to projects starting in the selected month', () => {
    const workbookFiles = unzipSync(createProjectsWorkbook(projects, members, '2026-12'))
    const sheet = strFromU8(workbookFiles['xl/worksheets/sheet1.xml'])

    expect(sheet).toContain('Moon &amp; Stars')
    expect(sheet).not.toContain('January Song')
    expect(sheet).toContain('dimension ref="A1:H2"')
  })
})
