import { describe, expect, it } from 'vitest'
import type { MusicProject } from './types'
import { getWeeklyProjectUpdates } from './metrics'

function project(id: string, updatedAt: string): MusicProject {
  return {
    id,
    songName: `Project ${id}`,
    memberIds: [],
    manualVoiceApprovedMemberIds: [],
    recordingApprovedMemberIds: [],
    startDate: '2026-12-01',
    deadline: '2026-12-31',
    progress: 0,
    completed: false,
    updatedAt,
  }
}

describe('weekly project updates', () => {
  it('counts project API update timestamps by day and excludes dates outside the week', () => {
    const today = new Date(2026, 11, 10, 12)
    const projects = [
      project('today-1', '2026-12-10'),
      project('today-2', '2026-12-10T16:30:00'),
      project('two-days-ago', '2026-12-08'),
      project('last-week', '2026-12-03'),
    ]

    expect(getWeeklyProjectUpdates(projects, today).map((day) => day.projects)).toEqual([0, 0, 0, 0, 1, 0, 2])
  })
})
