import { describe, expect, it } from 'vitest'
import { MAX_AVATAR_SIZE_BYTES, validateAvatarFile } from './avatar-storage.service'

describe('avatar file validation', () => {
  it('accepts supported image types within the 5 MB limit', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
      expect(validateAvatarFile(new File(['image'], 'avatar', { type }))).toBeNull()
    }
  })

  it('rejects unsupported, empty, and oversized images', () => {
    expect(validateAvatarFile(new File(['image'], 'avatar.gif', { type: 'image/gif' }))).toContain('JPG, PNG, or WebP')
    expect(validateAvatarFile(new File([], 'empty.png', { type: 'image/png' }))).toContain('empty')
    expect(validateAvatarFile(new File([new Uint8Array(MAX_AVATAR_SIZE_BYTES + 1)], 'large.png', { type: 'image/png' }))).toContain('5 MB')
  })
})
