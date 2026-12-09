import { z } from 'zod'

export const projectSchema = z
  .object({
    songName: z.string().trim().min(1, 'Song name is required.'),
    memberIds: z.array(z.string()).min(1, 'Choose at least one participating member.'),
    startDate: z.string().min(1, 'Start date is required.'),
    deadline: z.string().min(1, 'Deadline is required.'),
    progress: z.number().min(0).max(100),
    completed: z.boolean(),
  })
  .refine((value) => value.deadline >= value.startDate, {
    message: 'Deadline cannot be earlier than the start date.',
    path: ['deadline'],
  })
  .refine((value) => !value.completed || value.progress === 100, {
    message: 'Completed projects must have 100% progress.',
    path: ['progress'],
  })

export type ProjectFormValues = z.infer<typeof projectSchema>
