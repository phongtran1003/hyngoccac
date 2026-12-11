import { format, parseISO, startOfDay, subDays } from 'date-fns'
import { vi } from 'date-fns/locale'
import type { MusicProject } from './types'

export interface DailyProjectUpdates {
  name: string
  projects: number
}

export function getWeeklyProjectUpdates(
  projects: readonly MusicProject[],
  now: Date = new Date(),
): DailyProjectUpdates[] {
  const days = Array.from({ length: 7 }, (_, index) => subDays(startOfDay(now), 6 - index))
  const dayKeys = days.map((day) => format(day, 'yyyy-MM-dd'))
  const counts = new Map(dayKeys.map((key) => [key, 0]))

  for (const project of projects) {
    const updatedAt = parseISO(project.updatedAt)
    if (Number.isNaN(updatedAt.getTime())) continue
    const key = format(updatedAt, 'yyyy-MM-dd')
    if (counts.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1)
  }

  return days.map((day) => {
    const key = format(day, 'yyyy-MM-dd')
    return { name: format(day, 'EEE', { locale: vi }), projects: counts.get(key) ?? 0 }
  })
}
