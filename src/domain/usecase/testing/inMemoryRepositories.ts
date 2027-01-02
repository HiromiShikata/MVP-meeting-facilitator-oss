import type { MeetingBotFailureReason } from "../../entity/MeetingBotFailureReason";
import {
	assertOneAccountPerTenant,
	normalizeEmailAddress,
} from "../../entity/EmailAddress";
import type { MeetingCameraImageUnavailableReason } from "../../entity/MeetingCameraImageUnavailableReason";
import type { Invitation } from "../../entity/Invitation";
import type { Organization } from "../../entity/Organization";
import type { Role } from "../../entity/Role";
import type { Session } from "../../entity/Session";
import type { Tenant } from "../../entity/Tenant";
import type { User } from "../../entity/User";
import type { UserRoleGrant } from "../../entity/UserRoleGrant";
import type { UserSessionRevocationRepository } from "../adapter-interface/repository/UserSessionRevocationRepository";
import type { UserPasswordReset } from "../../entity/UserPasswordReset";
import type { UserTwoFactorAuthentication } from "../../entity/UserTwoFactorAuthentication";
import type { UserLoginChallenge } from "../../entity/UserLoginChallenge";
import type { UserTwoFactorDisableAttempt } from "../../entity/UserTwoFactorDisableAttempt";
import type { UserTwoFactorDisableAttemptRepository } from "../adapter-interface/repository/UserTwoFactorDisableAttemptRepository";
import type { UserPasswordResetRepository } from "../adapter-interface/repository/UserPasswordResetRepository";
import type { UserTwoFactorAuthenticationRepository } from "../adapter-interface/repository/UserTwoFactorAuthenticationRepository";
import type { UserLoginChallengeRepository } from "../adapter-interface/repository/UserLoginChallengeRepository";
import type { MeetingRecordingUpload } from "../../entity/MeetingRecordingUpload";
import type {
	InvitationRepository,
	OrganizationRepository,
	RoleRepository,
	SessionRepository,
	TenantRepository,
	UserRepository,
	UserRoleGrantRepository,
} from "../adapter-interface/repository";

export class InMemoryUserRepository implements UserRepository {
	readonly rows = new Map<string, User>();
	constructor(users: User[] = []) {
		for (const user of users) this.rows.set(user.id, user);
	}
	async findByTenantAndEmail(tenantId: string, email: string) {
		const users = [...this.rows.values()].filter(
			(user) =>
				user.tenantId === tenantId &&
				normalizeEmailAddress(user.email) === normalizeEmailAddress(email),
		);
		assertOneAccountPerTenant(users);
		return users[0] ?? null;
	}
	async findAllByEmail(email: string) {
		const users = [...this.rows.values()].filter(
			(user) =>
				normalizeEmailAddress(user.email) === normalizeEmailAddress(email),
		);
		assertOneAccountPerTenant(users);
		return users;
	}
	async findById(userId: string) {
		return this.rows.get(userId) ?? null;
	}
	async listByTenant(tenantId: string) {
		return [...this.rows.values()].filter((user) => user.tenantId === tenantId);
	}
	async save(user: User) {
		this.rows.set(user.id, user);
	}
}

export class InMemorySessionRepository
	implements SessionRepository, UserSessionRevocationRepository
{
	private static readonly sharedRows = new Map<string, Session>();
	readonly rows = InMemorySessionRepository.sharedRows;
	async save(session: Session) {
		this.rows.set(session.tokenHash, session);
	}
	async findByTokenHash(tokenHash: string) {
		return this.rows.get(tokenHash) ?? null;
	}
	async deleteByTokenHash(tokenHash: string) {
		this.rows.delete(tokenHash);
	}
	async deleteOtherByUserId(userId: string, tokenHash: string) {
		for (const [key, session] of this.rows)
			if (session.userId === userId && key !== tokenHash) this.rows.delete(key);
	}
	async deleteAllByUserId(userId: string) {
		for (const [key, session] of this.rows)
			if (session.userId === userId) this.rows.delete(key);
	}
}

export class InMemoryInvitationRepository implements InvitationRepository {
	readonly rows = new Map<string, Invitation>();
	constructor(invitations: Invitation[] = []) {
		for (const invitation of invitations)
			this.rows.set(invitation.tokenHash, invitation);
	}
	async save(invitation: Invitation) {
		this.rows.set(invitation.tokenHash, invitation);
	}
	async findByTokenHash(tokenHash: string) {
		return this.rows.get(tokenHash) ?? null;
	}
}

export class InMemoryOrganizationRepository implements OrganizationRepository {
	readonly rows = new Map<string, Organization>();
	constructor(organizations: Organization[] = []) {
		for (const organization of organizations)
			this.rows.set(organization.id, organization);
	}
	async listByTenant(tenantId: string) {
		return [...this.rows.values()].filter(
			(organization) => organization.tenantId === tenantId,
		);
	}
	async replaceAllByTenant(tenantId: string, organizations: Organization[]) {
		for (const [id, organization] of this.rows)
			if (organization.tenantId === tenantId) this.rows.delete(id);
		for (const organization of organizations)
			this.rows.set(organization.id, organization);
	}
}

export class InMemoryRoleRepository implements RoleRepository {
	readonly rows = new Map<string, Role>();
	constructor(roles: Role[] = []) {
		for (const role of roles) this.rows.set(role.id, role);
	}
	async listByTenant(tenantId: string) {
		return [...this.rows.values()].filter((role) => role.tenantId === tenantId);
	}
	async findById(roleId: string) {
		return this.rows.get(roleId) ?? null;
	}
	async save(role: Role) {
		this.rows.set(role.id, role);
	}
	async delete(roleId: string) {
		this.rows.delete(roleId);
	}
}

export class InMemoryUserRoleGrantRepository
	implements UserRoleGrantRepository
{
	readonly rows: UserRoleGrant[];
	constructor(grants: UserRoleGrant[] = []) {
		this.rows = [...grants];
	}
	async listByUser(userId: string) {
		return this.rows.filter((grant) => grant.userId === userId);
	}
	async replaceByUser(userId: string, grants: UserRoleGrant[]) {
		for (let index = this.rows.length - 1; index >= 0; index -= 1)
			if (this.rows[index].userId === userId) this.rows.splice(index, 1);
		this.rows.push(...grants);
	}
	async deleteByRole(roleId: string) {
		for (let index = this.rows.length - 1; index >= 0; index -= 1)
			if (this.rows[index].roleId === roleId) this.rows.splice(index, 1);
	}
}

export class InMemoryTenantRepository implements TenantRepository {
	readonly rows = new Map<string, Tenant>();
	constructor(tenants: Tenant[] = []) {
		for (const tenant of tenants) this.rows.set(tenant.id, tenant);
	}
	async list() {
		return [...this.rows.values()];
	}
	async findBySlug(slug: string) {
		return (
			[...this.rows.values()].find((tenant) => tenant.slug === slug) ?? null
		);
	}
	async save(tenant: Tenant) {
		this.rows.set(tenant.id, tenant);
	}
}

export class FixedClock {
	constructor(private readonly value: string) {}
	nowIso() {
		return this.value;
	}
}

export const byToken = (token: string) => async (value: string) =>
	`hash:${value}` === token ? token : `hash:${value}`;

import type { Meeting } from "../../entity/Meeting";
import type { MeetingParticipant } from "../../entity/MeetingParticipant";
import type { MeetingFacilitator } from "../../entity/MeetingFacilitator";
import type {
	MeetingRecordRepository,
	MeetingRepository,
	MeetingFacilitatorRepository,
} from "../adapter-interface/repository";
import type { MeetingConsentRequest } from "../../entity/MeetingConsentRequest";
import type { MeetingConsentAnswer } from "../../entity/MeetingConsentAnswer";
import type { MeetingStopRequest } from "../../entity/MeetingStopRequest";
import type { MeetingRecording } from "../../entity/MeetingRecording";
import type { MeetingTranscriptLine } from "../../entity/MeetingTranscriptLine";
import type { MeetingMinutesRevision } from "../../entity/MeetingMinutesRevision";
import type { MeetingStatus } from "../../entity/MeetingStatus";
export class InMemoryMeetingRepository implements MeetingRepository {
	readonly rows = new Map<string, Meeting>();
	readonly participants = new Map<string, MeetingParticipant[]>();
	readonly cameraImageUnavailableReasons = new Map<
		string,
		MeetingCameraImageUnavailableReason
	>();
	async saveCameraImageUnavailableReason(
		meetingId: string,
		reason: MeetingCameraImageUnavailableReason,
	) {
		if (!this.rows.has(meetingId)) return "notFound" as const;
		this.cameraImageUnavailableReasons.set(meetingId, reason);
		return "saved" as const;
	}
	async findCameraImageUnavailableReason(meetingId: string) {
		return this.cameraImageUnavailableReasons.get(meetingId) ?? null;
	}
	constructor(meetings: Meeting[] = []) {
		for (const m of meetings) this.rows.set(m.id, m);
	}
	async listByTenant(t: string) {
		return [...this.rows.values()].filter((m) => m.tenantId === t);
	}
	async findById(id: string) {
		return this.rows.get(id) ?? null;
	}
	async findByCalendarEventId(t: string, e: string) {
		return (
			[...this.rows.values()].find(
				(m) => m.tenantId === t && m.calendarEventId === e,
			) ?? null
		);
	}
	async save(m: Meeting) {
		this.rows.set(m.id, m);
	}
	async saveLiveStatus(meetingId: string, status: MeetingStatus) {
		const meeting = this.rows.get(meetingId);
		if (
			!meeting ||
			(![
				"waitingAdmission",
				"askingConsent",
				"recordingAndTranscribing",
				"transcribing",
			].includes(meeting.status) &&
				meeting.status !== status)
		)
			return "leftUnchanged" as const;
		meeting.status = status;
		return "saved" as const;
	}
	async claimLaunch(id: string, startedAtIso: string) {
		const meeting = this.rows.get(id);
		if (meeting?.status !== "scheduled") return "notScheduled" as const;
		meeting.status = "waitingAdmission";
		meeting.startedAtIso ??= startedAtIso;
		return "claimed" as const;
	}
	async saveFromInvitation(meeting: Meeting) {
		const existing = this.rows.get(meeting.id);
		if (existing && !["scheduled", "notJoining"].includes(existing.status))
			return "leftUnchanged" as const;
		this.rows.set(meeting.id, meeting);
		return "saved" as const;
	}
	async replaceParticipants(id: string, p: MeetingParticipant[]) {
		this.participants.set(id, p);
	}
	async listParticipants(id: string) {
		return this.participants.get(id) ?? [];
	}
	async markFailed(id: string, reason: MeetingBotFailureReason | null) {
		const meeting = this.rows.get(id);
		if (
			!meeting ||
			![
				"scheduled",
				"waitingAdmission",
				"askingConsent",
				"recordingAndTranscribing",
				"transcribing",
			].includes(meeting.status)
		)
			return "leftUnchanged" as const;
		meeting.status = "failed";
		this.botFailureReasons.set(id, reason);
		return "marked" as const;
	}
	readonly botFailureReasons = new Map<
		string,
		MeetingBotFailureReason | null
	>();
	async findBotFailureReason(meetingId: string) {
		return this.botFailureReasons.get(meetingId) ?? null;
	}
	async markStoppedAndDeleted(id: string) {
		return this.mark(id, "stoppedAndDeleted");
	}
	private async mark(id: string, status: Meeting["status"]) {
		const meeting = this.rows.get(id);
		if (
			!meeting ||
			![
				"scheduled",
				"waitingAdmission",
				"askingConsent",
				"recordingAndTranscribing",
				"transcribing",
			].includes(meeting.status)
		)
			return "leftUnchanged" as const;
		meeting.status = status;
		return "marked" as const;
	}
}
export class InMemoryMeetingFacilitatorRepository
	implements MeetingFacilitatorRepository
{
	readonly rows = new Map<string, MeetingFacilitator>();
	constructor(rows: MeetingFacilitator[] = []) {
		for (const r of rows) this.rows.set(r.id, r);
	}
	async listByTenant(t: string) {
		return [...this.rows.values()].filter((r) => r.tenantId === t);
	}
	async findById(id: string) {
		return this.rows.get(id) ?? null;
	}
	async save(r: MeetingFacilitator) {
		this.rows.set(r.id, r);
	}
}
export class InMemoryMeetingRecordRepository
	implements MeetingRecordRepository
{
	constructor(
		private readonly meetingStatus: (meetingId: string) => string | null = () =>
			"recordingAndTranscribing",
	) {}
	readonly consents = new Map<
		string,
		Array<{
			request: MeetingConsentRequest;
			answer: MeetingConsentAnswer | null;
		}>
	>();
	readonly stops = new Map<string, MeetingStopRequest>();
	readonly recordings = new Map<string, MeetingRecording>();
	readonly recordingUploads = new Map<string, MeetingRecordingUpload>();
	readonly transcripts = new Map<string, MeetingTranscriptLine[]>();
	readonly minutes = new Map<string, MeetingMinutesRevision[]>();
	async saveConsents(
		id: string,
		requests: MeetingConsentRequest[],
		answers: MeetingConsentAnswer[],
	) {
		this.consents.set(
			id,
			requests.map((r) => ({
				request: r,
				answer: answers.find((a) => a.requestId === r.id) ?? null,
			})),
		);
	}
	async listConsents(id: string) {
		return this.consents.get(id) ?? [];
	}
	async saveStopRequest(id: string, r: MeetingStopRequest) {
		this.stops.set(id, r);
	}
	async findStopRequest(id: string) {
		return this.stops.get(id) ?? null;
	}
	async seedRecording(r: MeetingRecording) {
		this.recordings.set(r.meetingId, r);
	}
	async saveRecordingDuration(meetingId: string, durationSeconds: number) {
		const recording = this.recordings.get(meetingId);
		if (recording)
			this.recordings.set(meetingId, { ...recording, durationSeconds });
	}
	async findRecording(id: string) {
		return this.recordings.get(id) ?? null;
	}
	async deleteRecording(id: string) {
		this.recordings.delete(id);
	}
	async createRecordingUploadWhileRecording(upload: MeetingRecordingUpload) {
		if (this.meetingStatus(upload.meetingId) !== "recordingAndTranscribing")
			return false;
		this.recordingUploads.set(upload.meetingId, upload);
		return true;
	}
	async findRecordingUpload(
		meetingId: string,
	): Promise<MeetingRecordingUpload | null> {
		return this.recordingUploads.get(meetingId) ?? null;
	}
	async markRecordingUploadCompleted(meetingId: string, uploadId: string) {
		const upload = this.recordingUploads.get(meetingId) as
			| { uploadId: string; completed: boolean }
			| undefined;
		if (upload?.uploadId === uploadId) upload.completed = true;
	}
	async deleteRecordingUpload(meetingId: string) {
		this.recordingUploads.delete(meetingId);
	}
	async saveRecordingFileWhileRecording(recording: MeetingRecording) {
		if (this.meetingStatus(recording.meetingId) !== "recordingAndTranscribing")
			return false;
		const existing = this.recordings.get(recording.meetingId);
		this.recordings.set(recording.meetingId, {
			...recording,
			thumbnailKey: existing?.thumbnailKey ?? recording.thumbnailKey,
			durationSeconds: existing?.durationSeconds ?? recording.durationSeconds,
		});
		return true;
	}
	async saveRecordingThumbnailWhileRecording(recording: MeetingRecording) {
		if (this.meetingStatus(recording.meetingId) !== "recordingAndTranscribing")
			return false;
		const existing = this.recordings.get(recording.meetingId);
		this.recordings.set(recording.meetingId, {
			...recording,
			objectKey: existing?.objectKey ?? recording.objectKey,
			sizeBytes: existing?.sizeBytes ?? recording.sizeBytes,
		});
		return true;
	}
	async replaceTranscript(id: string, l: MeetingTranscriptLine[]) {
		this.transcripts.set(id, l);
	}
	async listTranscript(id: string) {
		return this.transcripts.get(id) ?? [];
	}
	async addMinutesRevision(r: MeetingMinutesRevision) {
		this.minutes.set(r.meetingId, [
			...(this.minutes.get(r.meetingId) ?? []),
			r,
		]);
	}
	async listMinutesRevisions(id: string) {
		return this.minutes.get(id) ?? [];
	}
	async deleteTranscriptAndMinutes(id: string) {
		this.transcripts.delete(id);
		this.minutes.delete(id);
	}
}

export class InMemoryUserPasswordResetRepository
	implements UserPasswordResetRepository
{
	readonly rows = new Map<string, UserPasswordReset>();
	async save(reset: UserPasswordReset) {
		this.rows.set(reset.userId, reset);
	}
	async findByUserId(userId: string) {
		return this.rows.get(userId) ?? null;
	}
	async markUsed(userId: string, usedAtIso: string) {
		const row = this.rows.get(userId);
		if (!row || row.usedAtIso !== null) return false;
		this.rows.set(userId, { ...row, usedAtIso });
		return true;
	}
	async recordFailedAttempt(userId: string, maxFailedAttempts: number) {
		const row = this.rows.get(userId);
		if (
			!row ||
			row.usedAtIso !== null ||
			row.failedAttempts >= maxFailedAttempts
		)
			return null;
		const failedAttempts = row.failedAttempts + 1;
		this.rows.set(userId, { ...row, failedAttempts });
		return failedAttempts;
	}
}

export class InMemoryUserTwoFactorAuthenticationRepository
	implements UserTwoFactorAuthenticationRepository
{
	readonly rows = new Map<string, UserTwoFactorAuthentication>();
	constructor(rows: UserTwoFactorAuthentication[] = []) {
		for (const row of rows) this.rows.set(row.userId, row);
	}
	async save(row: UserTwoFactorAuthentication) {
		this.rows.set(row.userId, row);
	}
	async findByUserId(userId: string) {
		return this.rows.get(userId) ?? null;
	}
	async replaceIfUnchanged(
		expected: UserTwoFactorAuthentication,
		next: UserTwoFactorAuthentication,
	) {
		const row = this.rows.get(expected.userId);
		if (
			!row ||
			row.lastUsedTimeStep !== expected.lastUsedTimeStep ||
			JSON.stringify(row.backupCodeHashes) !==
				JSON.stringify(expected.backupCodeHashes)
		)
			return false;
		this.rows.set(expected.userId, next);
		return true;
	}
	async deleteByUserId(userId: string) {
		this.rows.delete(userId);
	}
}

export class InMemoryUserLoginChallengeRepository
	implements UserLoginChallengeRepository
{
	readonly rows = new Map<string, UserLoginChallenge>();
	async save(challenge: UserLoginChallenge) {
		this.rows.set(challenge.tokenHash, challenge);
	}
	async findByTokenHash(tokenHash: string) {
		return this.rows.get(tokenHash) ?? null;
	}
	async markUsed(tokenHash: string, usedAtIso: string) {
		const row = this.rows.get(tokenHash);
		if (!row || row.usedAtIso !== null) return false;
		this.rows.set(tokenHash, { ...row, usedAtIso });
		return true;
	}
	async recordFailedAttempt(tokenHash: string, maxFailedAttempts: number) {
		const row = this.rows.get(tokenHash);
		if (
			!row ||
			row.usedAtIso !== null ||
			row.failedAttempts >= maxFailedAttempts
		)
			return null;
		const failedAttempts = row.failedAttempts + 1;
		this.rows.set(tokenHash, { ...row, failedAttempts });
		return failedAttempts;
	}
}

export class InMemoryUserTwoFactorDisableAttemptRepository
	implements UserTwoFactorDisableAttemptRepository
{
	private readonly attempts = new Map<string, UserTwoFactorDisableAttempt>();

	async findByUserId(
		userId: string,
	): Promise<UserTwoFactorDisableAttempt | null> {
		return this.attempts.get(userId) ?? null;
	}

	async save(attempt: UserTwoFactorDisableAttempt): Promise<void> {
		this.attempts.set(attempt.userId, attempt);
	}

	async deleteByUserId(userId: string): Promise<void> {
		this.attempts.delete(userId);
	}
}
