# Facilitator domain model

```mermaid
erDiagram
  Tenant ||--o{ Organization : contains
  Tenant ||--o{ User : owns
  Tenant ||--o{ Meeting : schedules
  Tenant ||--o{ MeetingFacilitator : configures
  Meeting ||--o{ MeetingParticipant : includes
  Meeting ||--o{ MeetingConsentRequest : asks
  MeetingConsentRequest ||--o| MeetingConsentAnswer : receives
  Meeting ||--o| MeetingRecording : stores
  Meeting ||--o| MeetingRecordingUpload : receives
  Meeting ||--o{ MeetingTranscriptLine : transcribes
  Meeting ||--o{ MeetingMinutesRevision : revises
  MeetingFacilitator ||--o{ Meeting : joins
  Organization ||--o{ Meeting : scopes
  Meeting ||--o| MeetingStopRequest : receives
  InterviewApplicant ||--o{ Interview : "is chosen for"
  Interview ||--o{ InterviewConnection : "is talked through"
  Interview ||--o{ InterviewTranscriptLine : "keeps"
  Interview ||--o| InterviewReport : "ends with"
  InterviewApplicant {
    string slug
    string name
    string role
    string photoKey
    string voice
    string instructions
    string facts
  }
  Interview {
    string bookingId
    string applicantSlug
    datetime startsAt
    string tokenHash
    string status
    string endReason
    string deviceClaimHash
    datetime transcriptRefusedAt
    datetime humanInterviewStartsAt
  }
  InterviewConnection {
    string liveSessionId
    datetime connectedAt
    datetime disconnectedAt
    number connectedSeconds
  }
  InterviewTranscriptLine {
    number sequence
    string speaker
    string text
    datetime spokenAt
  }
  InterviewReport {
    boolean refused
    string to
    string subject
    string bodyText
    datetime mailedAt
  }
```

A meeting belongs to one tenant and organization. Consent answers, recordings, transcript lines, and minutes revisions remain scoped to that meeting. Facilitator configuration is tenant-scoped and selected by a scheduled meeting. MeetingStopRequest records a stop-and-delete request. MeetingStatus controls admission, consent, recording, transcript completion, refusal, recording failure, and deletion outcomes; a failed meeting keeps existing records visible, and deleting an active meeting records stoppedAndDeleted before deleting its records. MeetingRecording stores object keys, total byte size, thumbnail, and duration; MeetingTranscriptLine stores ordered captions; MeetingMinutesRevision stores append-only draft or confirmed minutes versions.

MeetingRecordingUpload stores the R2 multipart upload identifier, object key, expected size, and completion state while a recording is received.

## Interview

An InterviewApplicant is the AI staff member a visitor talks with; its name, role, photo, voice, instructions, and facts are data, not code. An Interview is one booking's 30-minute session with one applicant. The token is an HMAC-SHA-256 of the booking id under the server secret; only its hash is stored (tokenHash), so the token itself is never persisted. Claiming sets deviceClaimHash exactly once, atomically, and moves the interview to inProgress; a second device is refused. transcriptRefusedAt records that the visitor refused the transcript, so "transcript allowed" is the absence of that timestamp. Refusing deletes every InterviewTranscriptLine of that interview and keeps no transcript afterwards. An InterviewConnection is one live voice connection, keyed by its live session id. An InterviewReport is the follow-up mail for one interview; markSent records mailedAt once, atomically, and a report that was already mailed is never marked again. Report fields (requested work, approach, questions, next step) are generated from the transcript and are not stored as separate columns.
