import { z } from 'zod'

// RHF text inputs tra ve '' khi trong, DB/RPC yeu cau null -> chuan hoa o day.
const nullableText = z
  .string()
  .trim()
  .nullable()
  .transform((value) => (value ? value : null))

export const tiktokReleaseSchema = z
  .object({
    status: z.enum({
      pending: 'pending',
      preparing: 'preparing',
      ready: 'ready',
      published: 'published',
      cancelled: 'cancelled',
    } as const),
    assignedTo: z
      .union([z.string().uuid(), z.null(), z.literal('')])
      .transform((value) => (value ? value : null)),
    notes: nullableText,
    tiktokUrl: nullableText,
    publishedAt: nullableText,
  })
  .refine(
    (value) => {
      if (value.status === 'published') {
        return Boolean(value.tiktokUrl && value.publishedAt)
      }
      return true
    },
    {
      message: 'Khi trạng thái là "Đã đăng", bạn phải nhập link TikTok và ngày đăng.',
      path: ['tiktokUrl'],
    }
  )
  .refine(
    (value) => {
      if (value.tiktokUrl) {
        try {
          const url = new URL(value.tiktokUrl)
          return url.protocol === 'http:' || url.protocol === 'https:'
        } catch {
          return false
        }
      }
      return true
    },
    {
      message: 'Link TikTok không hợp lệ. Vui lòng nhập URL đầy đủ (bắt đầu bằng http:// hoặc https://).',
      path: ['tiktokUrl'],
    }
  )

export type TikTokReleaseFormValues = z.infer<typeof tiktokReleaseSchema>
