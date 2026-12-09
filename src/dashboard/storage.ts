export function readStoredList<T>(key: string, initialValue: T[]): T[] {
  const raw = localStorage.getItem(key)
  if (!raw) return [...initialValue]

  try {
    const stored: unknown = JSON.parse(raw)
    if (!Array.isArray(stored)) throw new Error(`Stored value for "${key}" is not a list.`)
    return stored as T[]
  } catch (error) {
    console.error(`Could not read local data for "${key}".`, error)
    localStorage.removeItem(key)
    return [...initialValue]
  }
}

export function writeStoredList<T>(key: string, value: T[]): void {
  localStorage.setItem(key, JSON.stringify(value))
}

export function readStoredValue<T>(key: string, initialValue: T): T {
  const raw = localStorage.getItem(key)
  if (!raw) return initialValue

  try {
    return JSON.parse(raw) as T
  } catch (error) {
    console.error(`Could not read local setting "${key}".`, error)
    localStorage.removeItem(key)
    return initialValue
  }
}

export function writeStoredValue<T>(key: string, value: T): void {
  localStorage.setItem(key, JSON.stringify(value))
}
