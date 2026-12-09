import { z } from 'zod'

export const memberSchema = z.object({
  username: z.string().trim().min(2, 'Username must be at least 2 characters.').regex(/^[a-zA-Z0-9._-]+$/, 'Use letters, numbers, dots, underscores, or hyphens.'),
  stageName: z.string().trim().min(1, 'Stage name is required.'),
  artistId: z.string(),
  role: z.enum(['admin', 'qtv', 'member']),
  status: z.enum(['active', 'inactive']),
  avatarUrl: z.string().trim().url('Enter a valid avatar URL.').or(z.literal('')),
})

export type MemberFormValues = z.infer<typeof memberSchema>
