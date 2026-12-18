import { z } from 'zod'

export const projectSchema = z
  .object({
    songName: z.string().trim().min(1, 'Vui lòng nhập tên bài hát.'),
    memberIds: z.array(z.string()).min(1, 'Vui lòng chọn ít nhất một thành viên tham gia.'),
    manualVoiceApprovedMemberIds: z.array(z.string()),
    startDate: z.string().min(1, 'Vui lòng chọn ngày bắt đầu.'),
    deadline: z.string().min(1, 'Vui lòng chọn deadline.'),
    progress: z.number().min(0).max(100),
    completed: z.boolean(),
  })
  .refine((value) => value.deadline >= value.startDate, {
    message: 'Deadline không được sớm hơn ngày bắt đầu.',
    path: ['deadline'],
  })
  .refine((value) => !value.completed || value.progress === 100, {
    message: 'PJ đã hoàn thành phải đạt tiến độ 100%.',
    path: ['progress'],
  })

export type ProjectFormValues = z.infer<typeof projectSchema>
