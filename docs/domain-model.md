# Facilitator domain model

```mermaid
erDiagram
  Tenant ||--o{ Organization : contains
  Tenant ||--o{ User : owns
  Tenant ||--o{ Role : defines
  Tenant ||--o{ Invitation : invites
  Invitation }o--o{ Role : grants
  Tenant ||--o{ Session : scopes
  User ||--o{ Session : signs_in
  User ||--o{ UserRole : holds
  Role ||--o{ UserRole : assigned
  User ||--o{ UserRoleGrant : receives
  Role ||--o{ UserRoleGrant : grants
  User ||--o{ UserOrganization : belongs
  Organization ||--o{ UserOrganization : includes
  User ||--o{ UserLoginChallenge : challenges
  User ||--o{ UserPasswordReset : resets
  User ||--o| UserTwoFactorAuthentication : enables
  User ||--o| UserTwoFactorDisableAttempt : tracks
  User ||--o{ UserTermsDocumentVersion : agrees
  TermsDocumentVersion ||--o{ UserTermsDocumentVersion : accepted
  Tenant ||--o| TenantContract : has
  Tenant ||--o| TenantCheckoutSession : reserves
  Plan ||--o{ TenantContract : priced
  TenantContract ||--o{ TenantPayment : pays
  Tenant ||--o{ TenantStripeEvent : receives
  Tenant ||--o{ TenantUsage : consumes
  Meeting ||--o{ TenantUsage : records
  Tenant ||--o{ TenantDataExport : exports
  User ||--o{ TenantDataExport : requests
  Tenant ||--o{ TenantAuditLog : logs
  User ||--o{ TenantAuditLog : acts
  Tenant ||--o{ TenantIdentityProvider : configures
  Tenant ||--o{ TenantSignOnRequest : starts
  Tenant ||--o{ Meeting : schedules
  Tenant ||--o{ MeetingFacilitator : configures
  Organization ||--o{ Meeting : scopes
  MeetingFacilitator ||--o{ Meeting : joins
  Meeting ||--o{ MeetingParticipant : includes
  Meeting ||--o{ MeetingConsentRequest : asks
  MeetingConsentRequest ||--o| MeetingConsentAnswer : receives
  Meeting ||--o| MeetingStopRequest : receives
  Meeting ||--o| MeetingRecording : stores
  Meeting ||--o| MeetingRecordingUpload : receives
  Meeting ||--o{ MeetingTranscriptLine : transcribes
  Meeting ||--o{ MeetingMinutesRevision : revises
```

## Definitions

- Tenant: a customer organization that owns its users, meetings, contract, and data.
- Organization: a unit inside a tenant that scopes users and meetings, in a tree.
- User: a person who signs in to one tenant.
- Role: a named set of permissions that a tenant assigns to users.
- UserRole: the assignment of one role to one user.
- UserRoleGrant: a role held by a user, with the organizations whose records it may view.
- UserOrganization: the membership of a user in an organization.
- Invitation: a single-use, expiring offer that adds a user to a tenant with given roles.
- Session: a signed-in browser session for one user in one tenant.
- UserLoginChallenge: a pending second-factor step that follows a password sign-in.
- UserPasswordReset: a pending password reset code for a user.
- UserTwoFactorAuthentication: a user's enabled TOTP second factor and its backup codes.
- UserTwoFactorDisableAttempt: the count of wrong codes used to disable two-factor authentication and the lock until which further attempts are refused.
- TermsDocumentVersion: one effective version of a terms document of a kind, with its Markdown body.
- UserTermsDocumentVersion: a record that a user agreed to one terms document version.
- Plan: a priced plan with included meeting minutes and a Stripe price ID.
- TenantContract: a tenant's plan, billing state, and Stripe customer and subscription.
- TenantPayment: a Stripe invoice recorded against a contract.
- TenantStripeEvent: a verified Stripe webhook event received for a tenant.
- TenantCheckoutSession: the one open Stripe Checkout Session of a tenant, reserved in the database so that a repeated checkout returns the same session.
- TenantUsage: the meeting minutes a meeting used in a tenant.
- TenantDataExport: a request to export a tenant's data, made by a user.
- TenantAuditLog: a record of a sensitive action taken by a user in a tenant.
- TenantIdentityProvider: a tenant's SAML or OpenID Connect sign-on configuration.
- TenantSignOnRequest: a pending single sign-on request started by a tenant.
- Meeting: one scheduled meeting of a tenant, with its status from invitation to deletion.
- MeetingFacilitator: a facilitator configuration of a tenant that joins meetings.
- MeetingParticipant: a person expected in a meeting.
- MeetingConsentRequest: a request asking a participant to consent to recording.
- MeetingConsentAnswer: a participant's answer to a consent request.
- MeetingStopRequest: a request to stop a meeting and delete its records.
- MeetingRecording: the stored media of a meeting, with object keys, size, thumbnail, and duration.
- MeetingTranscriptLine: one ordered caption line of a meeting transcript.
- MeetingMinutesRevision: an append-only draft or confirmed version of meeting minutes.

Standalone entities without a foreign key, so they are not in the diagram:

- UserEmailVerification: a pending sign-up email code, keyed by email address, with its hash and attempt count.
- OperatorErrorDailyCount: the number of operator-notified errors on one UTC date.

A meeting belongs to one tenant and organization. Consent answers, recordings, transcript lines, and minutes revisions remain scoped to that meeting. Facilitator configuration is tenant-scoped and selected by a scheduled meeting. MeetingStopRequest records a stop-and-delete request. MeetingStatus controls admission, consent, recording, transcript completion, refusal, recording failure, and deletion outcomes; a failed meeting keeps existing records visible, and deleting an active meeting records stoppedAndDeleted before deleting its records. MeetingRecording stores object keys, total byte size, thumbnail, and duration; MeetingTranscriptLine stores ordered captions; MeetingMinutesRevision stores append-only draft or confirmed minutes versions. Permissions are assigned to roles, not to entities directly.

MeetingRecordingUpload stores the R2 multipart upload identifier, object key, expected size, and completion state while a recording is received.
