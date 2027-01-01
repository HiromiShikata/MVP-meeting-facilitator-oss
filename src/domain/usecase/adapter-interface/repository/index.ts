import type { MeetingBotFailureReason } from "../../../entity/MeetingBotFailureReason";
import type { Invitation } from "../../../entity/Invitation";
import type { Organization } from "../../../entity/Organization";
import type { Role } from "../../../entity/Role";
import type { Session } from "../../../entity/Session";
import type { Tenant } from "../../../entity/Tenant";
import type { User } from "../../../entity/User";
import type { UserRoleGrant } from "../../../entity/UserRoleGrant";
export interface UserRepository {
	findByTenantAndEmail(tenantId: string, email: string): Promise<User | null>;
	findAllByEmail(email: string): Promise<User[]>;
	findById(userId: string): Promise<User | null>;
	listByTenant(tenantId: string): Promise<User[]>;
	save(user: User): Promise<void>;
}
export interface SessionRepository {
	save(session: Session): Promise<void>;
	findByTokenHash(tokenHash: string): Promise<Session | null>;
	deleteByTokenHash(tokenHash: string): Promise<void>;
	deleteOtherByUserId(userId: string, tokenHash: string): Promise<void>;
}
export interface InvitationRepository {
	save(invitation: Invitation): Promise<void>;
	findByTokenHash(tokenHash: string): Promise<Invitation | null>;
}
export interface OrganizationRepository {
	listByTenant(tenantId: string): Promise<Organization[]>;
	replaceAllByTenant(
		tenantId: string,
		organizations: Organization[],
	): Promise<void>;
}
export interface RoleRepository {
	listByTenant(tenantId: string): Promise<Role[]>;
	findById(roleId: string): Promise<Role | null>;
	save(role: Role): Promise<void>;
	delete(roleId: string): Promise<void>;
}
export interface UserRoleGrantRepository {
	listByUser(userId: string): Promise<UserRoleGrant[]>;
	replaceByUser(userId: string, grants: UserRoleGrant[]): Promise<void>;
	deleteByRole?(roleId: string): Promise<void>;
}
export interface TenantRepository {
	list(): Promise<Tenant[]>;
	findById?(tenantId: string): Promise<Tenant | null>;
	findBySlug(slug: string): Promise<Tenant | null>;
	save(tenant: Tenant): Promise<void>;
}
export interface Clock {
	nowIso(): string;
}
export type GoogleIdentity = { email: string; emailVerified: boolean };
export interface GoogleIdentityRepository {
	exchangeCode(input: {
		code: string;
		codeVerifier: string;
		clientId: string;
		clientSecret: string;
		redirectUri: string;
	}): Promise<GoogleIdentity>;
}
import type { Meeting } from "../../../entity/Meeting";
import type { MeetingParticipant } from "../../../entity/MeetingParticipant";
import type { MeetingFacilitator } from "../../../entity/MeetingFacilitator";
import type { MeetingConsentRequest } from "../../../entity/MeetingConsentRequest";
import type { MeetingConsentAnswer } from "../../../entity/MeetingConsentAnswer";
import type { MeetingStopRequest } from "../../../entity/MeetingStopRequest";
import type { MeetingRecording } from "../../../entity/MeetingRecording";
import type { MeetingRecordingUpload } from "../../../entity/MeetingRecordingUpload";
import type { MeetingTranscriptLine } from "../../../entity/MeetingTranscriptLine";
import type { MeetingMinutesRevision } from "../../../entity/MeetingMinutesRevision";
import type { MeetingStatus } from "../../../entity/MeetingStatus";
import type { MeetingCameraImageUnavailableReason } from "../../../entity/MeetingCameraImageUnavailableReason";
export interface MeetingBotCandidateRepository {
	listScheduledForBot(input: {
		startsAtOrBefore: string;
		endsAfter: string;
	}): Promise<Meeting[]>;
}
export interface MeetingRepository {
	listByTenant(tenantId: string): Promise<Meeting[]>;
	findById(id: string): Promise<Meeting | null>;
	findByCalendarEventId(
		tenantId: string,
		calendarEventId: string,
	): Promise<Meeting | null>;
	save(meeting: Meeting): Promise<void>;
	saveLiveStatus(
		meetingId: string,
		status: MeetingStatus,
	): Promise<"saved" | "leftUnchanged">;
	claimLaunch(
		id: string,
		startedAtIso: string,
	): Promise<"claimed" | "notScheduled">;
	saveFromInvitation(meeting: Meeting): Promise<"saved" | "leftUnchanged">;
	saveCameraImageUnavailableReason(
		meetingId: string,
		reason: MeetingCameraImageUnavailableReason,
	): Promise<"saved" | "notFound">;
	findCameraImageUnavailableReason(
		meetingId: string,
	): Promise<MeetingCameraImageUnavailableReason | null>;
	replaceParticipants(
		meetingId: string,
		participants: MeetingParticipant[],
	): Promise<void>;
	markFailed(
		id: string,
		reason: MeetingBotFailureReason | null,
	): Promise<"marked" | "leftUnchanged">;
	findBotFailureReason(
		meetingId: string,
	): Promise<MeetingBotFailureReason | null>;
	markStoppedAndDeleted(id: string): Promise<"marked" | "leftUnchanged">;
	listParticipants(meetingId: string): Promise<MeetingParticipant[]>;
}
export interface MeetingFacilitatorRepository {
	listByTenant(tenantId: string): Promise<MeetingFacilitator[]>;
	findById(id: string): Promise<MeetingFacilitator | null>;
	save(facilitator: MeetingFacilitator): Promise<void>;
}
export interface MeetingRecordRepository {
	saveConsents(
		meetingId: string,
		requests: MeetingConsentRequest[],
		answers: MeetingConsentAnswer[],
	): Promise<void>;
	listConsents(meetingId: string): Promise<
		Array<{
			request: MeetingConsentRequest;
			answer: MeetingConsentAnswer | null;
		}>
	>;
	saveStopRequest(
		meetingId: string,
		request: MeetingStopRequest,
	): Promise<void>;
	findStopRequest(meetingId: string): Promise<MeetingStopRequest | null>;
	saveRecordingDuration(
		meetingId: string,
		durationSeconds: number,
	): Promise<void>;
	createRecordingUploadWhileRecording(
		upload: MeetingRecordingUpload,
	): Promise<boolean>;
	findRecordingUpload(
		meetingId: string,
	): Promise<MeetingRecordingUpload | null>;
	markRecordingUploadCompleted(
		meetingId: string,
		uploadId: string,
	): Promise<void>;
	deleteRecordingUpload(meetingId: string): Promise<void>;
	saveRecordingFileWhileRecording(
		recording: MeetingRecording,
	): Promise<boolean>;
	saveRecordingThumbnailWhileRecording(
		recording: MeetingRecording,
	): Promise<boolean>;
	findRecording(meetingId: string): Promise<MeetingRecording | null>;
	deleteRecording(meetingId: string): Promise<void>;
	replaceTranscript(
		meetingId: string,
		lines: MeetingTranscriptLine[],
	): Promise<void>;
	listTranscript(meetingId: string): Promise<MeetingTranscriptLine[]>;
	addMinutesRevision(revision: MeetingMinutesRevision): Promise<void>;
	listMinutesRevisions(meetingId: string): Promise<MeetingMinutesRevision[]>;
	deleteTranscriptAndMinutes(meetingId: string): Promise<void>;
}
export interface ObjectStorage {
	put(
		key: string,
		body: ArrayBuffer | ReadableStream,
		contentType: string,
	): Promise<{ sizeBytes: number }>;
	get(
		key: string,
		range: { offset: number; length: number | null } | null,
	): Promise<{
		body: ReadableStream;
		contentType: string;
		sizeBytes: number;
	} | null>;
	delete(key: string): Promise<void>;
	createMultipartUpload(
		key: string,
		contentType: string,
	): Promise<{ uploadId: string }>;
	uploadPart(
		key: string,
		uploadId: string,
		partNumber: number,
		body: ArrayBuffer,
	): Promise<{ etag: string } | null>;
	completeMultipartUpload(
		key: string,
		uploadId: string,
		parts: { partNumber: number; etag: string }[],
	): Promise<{ sizeBytes: number } | null>;
	abortMultipartUpload(key: string, uploadId: string): Promise<void>;
}
export interface MinutesDraftGenerator {
	generate(input: {
		meetingTitle: string;
		lines: MeetingTranscriptLine[];
	}): Promise<MeetingMinutesRevision["content"]>;
}
export interface VoiceSessionRelay {
	create(input: {
		offerSdp: string;
		voice: string;
		instructions: string;
	}): Promise<{ answerSdp: string }>;
}
