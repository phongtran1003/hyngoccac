// Runtime validation coverage for local demo authentication.
import { beforeEach, describe, expect, it } from 'vitest'
import {
  clearDemoSession,
  createDemoAccount,
  createDemoSession,
  readDemoSession,
} from './mockAuth.service'

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>()

  get length(): number {
    return this.values.size
  }

  clear(): void {
    this.values.clear()
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null
  }

  key(index: number): string | null {
    return [...this.values.keys()][index] ?? null
  }

  removeItem(key: string): void {
    this.values.delete(key)
  }

  setItem(key: string, value: string): void {
    this.values.set(key, String(value))
  }
}

describe('local demo authentication', () => {
  let local: MemoryStorage
  let session: MemoryStorage

  beforeEach(() => {
    local = new MemoryStorage()
    session = new MemoryStorage()
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: local })
    Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: session })
  })

  it('creates accounts with case-insensitive username and email uniqueness', () => {
    createDemoAccount({
      id: 'm-test',
      username: 'BeatMaker',
      email: 'beat@house.test',
      stageName: 'Beat',
    })

    expect(() =>
      createDemoAccount({
        id: 'm-duplicate-username',
        username: 'beatmaker',
        email: 'another@house.test',
        stageName: 'Another Beat',
      }),
    ).toThrow('already in use')

    expect(() =>
      createDemoAccount({
        id: 'm-duplicate-email',
        username: 'another',
        email: 'BEAT@HOUSE.TEST',
        stageName: 'Another Beat',
      }),
    ).toThrow('already in use')
  })

  it('supports case-insensitive username and email sign-in with both remember options', () => {
    createDemoAccount({
      id: 'm-test',
      username: 'BeatMaker',
      email: 'beat@house.test',
      stageName: 'Beat',
    })

    const rememberedUser = createDemoSession('BEATMAKER', true)
    expect(rememberedUser.stageName).toBe('Beat')
    expect(readDemoSession()?.id).toBe('m-test')
    expect(local.getItem('music-house-demo-session')).not.toContain('password')
    expect(session.getItem('music-house-demo-session-tab')).toBeNull()

    clearDemoSession()
    expect(readDemoSession()).toBeNull()

    const tabUser = createDemoSession('BEAT@HOUSE.TEST', false)
    expect(tabUser.id).toBe('m-test')
    expect(local.getItem('music-house-demo-session')).toBeNull()
    expect(session.getItem('music-house-demo-session-tab')).toContain('"id":"m-test"')
  })

  it('rejects unknown accounts without starting a session', () => {
    expect(() => createDemoSession('unknown', true)).toThrow('incorrect')
    expect(readDemoSession()).toBeNull()
  })
})
