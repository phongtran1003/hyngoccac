import type { SupabaseClient } from '@supabase/supabase-js'

export const AVATAR_BUCKET = 'avatars'
export const MAX_AVATAR_SIZE_BYTES = 5 * 1024 * 1024
const SIGNED_URL_EXPIRY_SECONDS = 7 * 24 * 60 * 60

const extensionByMimeType: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

export function validateAvatarFile(file: File): string | null {
  if (!extensionByMimeType[file.type]) return 'Choose a JPG, PNG, or WebP image.'
  if (file.size === 0) return 'The selected image is empty.'
  if (file.size > MAX_AVATAR_SIZE_BYTES) return 'The image must be 5 MB or smaller.'
  return null
}

export function createArtistAvatarPath(artistId: string, file: File): string {
  const validationError = validateAvatarFile(file)
  if (validationError) throw new Error(validationError)
  return `artists/${artistId}/${crypto.randomUUID()}.${extensionByMimeType[file.type]}`
}

export function isArtistAvatarPath(value: string): boolean {
  return value.startsWith('artists/')
}

export async function resolveAvatarUrls(
  supabase: SupabaseClient,
  references: readonly (string | null | undefined)[],
): Promise<Map<string, string>> {
  const paths = [...new Set(references.filter((reference): reference is string =>
    Boolean(reference && isArtistAvatarPath(reference)),
  ))]
  if (!paths.length) return new Map()

  const { data, error } = await supabase.storage
    .from(AVATAR_BUCKET)
    .createSignedUrls(paths, SIGNED_URL_EXPIRY_SECONDS)
  if (error) throw new Error(`Could not load artist avatars: ${error.message}`)
  if (!data) throw new Error('Supabase did not return artist avatar URLs.')

  const urls = new Map<string, string>()
  for (const result of data) {
    if (result.error || !result.path || !result.signedUrl) continue
    urls.set(result.path, result.signedUrl)
  }
  return urls
}

export function getAvatarDisplayUrl(
  reference: string | null | undefined,
  signedUrls: ReadonlyMap<string, string>,
): string | null {
  if (!reference) return null
  return isArtistAvatarPath(reference) ? signedUrls.get(reference) ?? null : reference
}
