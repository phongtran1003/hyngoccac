import { getAuthenticatedSupabaseClient } from '../../../services/auth.service'
import type {
  RecordingAssignment,
  RecordingStatus,
  RecordingTask,
  RecordingTaskAssignment,
  VoiceReviewSubmission,
  VoiceSubmission,
  VoiceSubmissionStatus,
} from '../../../dashboard/types'

export interface RecordingTaskInput {
  pjId: string | null
  songName: string
  coverUrl: string
  description: string
  referenceLink: string
  beatLink: string
  deadline: string
  assignments: {
    artistId: string
    roleInSong: string
    recordingSection: string
    instruction: string
  }[]
}

export async function listMyRecordings(): Promise<RecordingAssignment[]> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase.rpc('list_my_recordings')
  if (error) throw error
  return (Array.isArray(data) ? data : []).map(mapRecordingAssignment)
}

export async function listVoiceSubmissions(): Promise<VoiceReviewSubmission[]> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase.rpc('list_voice_submissions')
  if (error) throw error
  return (Array.isArray(data) ? data : []).map(mapVoiceReview)
}

export async function listRecordingTasks(): Promise<RecordingTask[]> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase.rpc('list_recording_tasks')
  if (error) throw error
  return (Array.isArray(data) ? data : []).map(mapRecordingTask)
}

export async function createRecordingTask(input: RecordingTaskInput): Promise<string> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase.rpc('create_recording_task', {
    p_project_id: input.pjId,
    p_song_name: input.songName,
    p_cover_url: input.coverUrl,
    p_description: input.description,
    p_reference_link: input.referenceLink,
    p_beat_link: input.beatLink,
    p_deadline: input.deadline || null,
    p_assignments: input.assignments.map((assignment) => ({
      artist_id: assignment.artistId,
      role_in_song: assignment.roleInSong,
      recording_section: assignment.recordingSection,
      instruction: assignment.instruction,
    })),
  })
  if (error) throw error
  if (typeof data !== 'string') throw new Error('The recording task could not be created.')
  return data
}

export async function updateRecordingTask(task: RecordingTask, input: RecordingTaskInput): Promise<void> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { error } = await supabase.rpc('update_recording_task', {
    p_task_id: task.id,
    p_project_id: input.pjId,
    p_song_name: input.songName,
    p_cover_url: input.coverUrl,
    p_description: input.description,
    p_reference_link: input.referenceLink,
    p_beat_link: input.beatLink,
    p_deadline: input.deadline || null,
  })
  if (error) throw error
}

export async function cancelRecordingTask(taskId: string): Promise<void> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { error } = await supabase.rpc('cancel_recording_task', { p_task_id: taskId })
  if (error) throw error
}

export async function submitRecording(assignmentId: string, audioUrl: string | null, note: string): Promise<string> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase.rpc('submit_recording', {
    p_assignment_id: assignmentId,
    p_audio_url: audioUrl,
    p_note: note,
  })
  if (error) throw error
  if (typeof data !== 'string') throw new Error('The recording could not be submitted.')
  return data
}

export async function cancelRecordingRequest(assignmentId: string): Promise<void> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { error } = await supabase.rpc('cancel_recording_request', {
    p_assignment_id: assignmentId,
  })
  if (error) throw error
}

export async function approveRecording(submissionId: string): Promise<void> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { error } = await supabase.rpc('approve_recording', { p_submission_id: submissionId })
  if (error) throw error
}

export async function rejectRecording(submissionId: string, reason: string): Promise<void> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { error } = await supabase.rpc('reject_recording', {
    p_submission_id: submissionId,
    p_reason: reason,
  })
  if (error) throw error
}

export async function revokeProjectVoiceApproval(projectId: string, artistId: string): Promise<void> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { error } = await supabase.rpc('revoke_project_voice_approval', {
    p_artist_id: artistId,
    p_project_id: projectId,
  })
  if (error) throw error
}

export async function getRecordingStatistics(): Promise<Record<string, number>> {
  const supabase = await getAuthenticatedSupabaseClient()
  const { data, error } = await supabase.rpc('recording_statistics')
  if (error) throw error
  if (!data || typeof data !== 'object') return {}
  return data as Record<string, number>
}

function mapRecordingAssignment(row: unknown): RecordingAssignment {
  const value = requireObject(row)
  const submissions = Array.isArray(value.submissions) ? value.submissions.map(mapVoiceSubmission) : []
  return {
    id: requireString(value.id),
    taskId: requireString(value.task_id),
    pjId: nullableString(value.pj_id),
    songName: requireString(value.song_name),
    coverUrl: nullableString(value.cover_url),
    description: nullableString(value.description),
    referenceLink: nullableString(value.reference_link),
    beatLink: nullableString(value.beat_link),
    deadline: nullableString(value.deadline),
    roleInSong: requireString(value.role_in_song),
    recordingSection: nullableString(value.recording_section),
    instruction: nullableString(value.instruction),
    status: requireRecordingStatus(value.status),
    assignedAt: requireString(value.assigned_at),
    updatedAt: requireString(value.updated_at),
    submissions,
  }
}

function mapVoiceSubmission(row: unknown): VoiceSubmission {
  const value = requireObject(row)
  return {
    id: requireString(value.id),
    version: typeof value.version === 'number' ? value.version : 0,
    audioUrl: nullableString(value.audio_url),
    note: nullableString(value.note),
    status: requireVoiceStatus(value.status),
    submittedAt: requireString(value.submitted_at),
    reviewedBy: nullableString(value.reviewed_by),
    reviewedAt: nullableString(value.reviewed_at),
    rejectionReason: nullableString(value.rejection_reason),
  }
}

function mapVoiceReview(row: unknown): VoiceReviewSubmission {
  const value = requireObject(row)
  if (value.approval_source !== 'submission' && value.approval_source !== 'project') {
    throw new Error('The voice review response has an unsupported approval source.')
  }
  return {
    id: requireString(value.id),
    assignmentId: requireString(value.assignment_id),
    approvalSource: value.approval_source,
    version: typeof value.version === 'number' ? value.version : 0,
    audioUrl: nullableString(value.audio_url),
    note: nullableString(value.note),
    status: requireVoiceStatus(value.status),
    submittedAt: requireString(value.submitted_at),
    reviewedBy: nullableString(value.reviewed_by),
    reviewedAt: nullableString(value.reviewed_at),
    artistId: requireString(value.artist_id),
    artistName: requireString(value.artist_name),
    songName: requireString(value.song_name),
    coverUrl: nullableString(value.cover_url),
    roleInSong: requireString(value.role_in_song),
    recordingSection: nullableString(value.recording_section),
    deadline: nullableString(value.deadline),
    rejectionReason: nullableString(value.rejection_reason),
  }
}

function mapRecordingTask(row: unknown): RecordingTask {
  const value = requireObject(row)
  return {
    id: requireString(value.id),
    pjId: nullableString(value.pj_id),
    songName: requireString(value.song_name),
    coverUrl: nullableString(value.cover_url),
    description: nullableString(value.description),
    referenceLink: nullableString(value.reference_link),
    beatLink: nullableString(value.beat_link),
    deadline: nullableString(value.deadline),
    cancelledAt: nullableString(value.cancelled_at),
    createdAt: requireString(value.created_at),
    updatedAt: requireString(value.updated_at),
    assignments: Array.isArray(value.assignments)
      ? value.assignments.map((item) => {
          const assignment = requireObject(item)
          return {
            id: requireString(assignment.id),
            artistId: requireString(assignment.artist_id),
            artistName: requireString(assignment.artist_name),
            roleInSong: requireString(assignment.role_in_song),
            recordingSection: nullableString(assignment.recording_section),
            instruction: nullableString(assignment.instruction),
            status: requireRecordingStatus(assignment.status),
          } satisfies RecordingTaskAssignment
        })
      : [],
  }
}

function requireObject(row: unknown): Record<string, unknown> {
  if (!row || typeof row !== 'object') throw new Error('A recording record returned an invalid response.')
  return row as Record<string, unknown>
}

function requireString(value: unknown): string {
  if (typeof value !== 'string') throw new Error('A recording record returned an invalid field.')
  return value
}

function nullableString(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function requireRecordingStatus(value: unknown): RecordingStatus {
  if (value === 'assigned' || value === 'recording' || value === 'pending_review' || value === 'rejected' || value === 'approved') return value
  throw new Error('A recording record returned an unsupported status.')
}

function requireVoiceStatus(value: unknown): VoiceSubmissionStatus {
  if (value === 'pending_review' || value === 'approved' || value === 'rejected' || value === 'cancelled') return value
  throw new Error('A voice submission returned an unsupported status.')
}
