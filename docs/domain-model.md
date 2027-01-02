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
```

A meeting belongs to one tenant and organization. Consent answers, recordings, transcript lines, and minutes revisions remain scoped to that meeting. Facilitator configuration is tenant-scoped and selected by a scheduled meeting. MeetingStopRequest records a stop-and-delete request. MeetingStatus controls admission, consent, recording, transcript completion, refusal, recording failure, and deletion outcomes; a failed meeting keeps existing records visible, and deleting an active meeting records stoppedAndDeleted before deleting its records. MeetingRecording stores object keys, total byte size, thumbnail, and duration; MeetingTranscriptLine stores ordered captions; MeetingMinutesRevision stores append-only draft or confirmed minutes versions.

MeetingRecordingUpload stores the R2 multipart upload identifier, object key, expected size, and completion state while a recording is received.
