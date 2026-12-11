import { getAuthenticatedSupabaseClient } from '../../../services/auth.service'

export interface StorageTable {
  name: string
  bytes: number
  rowEstimate: number
}

export interface StorageBucket {
  name: string
  objects: number
  bytes: number
}

export interface StorageUsage {
  databaseBytes: number
  storageBytes: number
  storageObjects: number
  tables: StorageTable[]
  buckets: StorageBucket[]
}

const num = (value: unknown) => (typeof value === 'number' ? value : Number(value) || 0)

export async function getStorageUsage(): Promise<StorageUsage> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase.rpc('get_storage_usage')
  if (error) throw error
  if (!data || typeof data !== 'object') throw new Error('Storage usage returned an invalid response.')
  const value = data as Record<string, unknown>
  const list = (key: string) => (Array.isArray(value[key]) ? (value[key] as Record<string, unknown>[]) : [])
  return {
    databaseBytes: num(value.database_bytes),
    storageBytes: num(value.storage_bytes),
    storageObjects: num(value.storage_objects),
    tables: list('tables').map((row) => ({ name: String(row.name), bytes: num(row.bytes), rowEstimate: num(row.row_estimate) })),
    buckets: list('buckets').map((row) => ({ name: String(row.name), objects: num(row.objects), bytes: num(row.bytes) })),
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value.toFixed(value >= 100 ? 0 : 2)} ${units[unit]}`
}
