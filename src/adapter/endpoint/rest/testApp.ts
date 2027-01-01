import type { MeetingBotFailureReason } from "../../../domain/entity/MeetingBotFailureReason";
import type { MeetingCameraImageUnavailableReason } from "../../../domain/entity/MeetingCameraImageUnavailableReason";
import { createFacilitatorApp } from "./createFacilitatorApp";
import type { FacilitatorExtraDeps } from "./featureDeps";
import {
	FixedClock,
	InMemoryInvitationRepository,
	InMemoryOrganizationRepository,
	InMemoryRoleRepository,
	InMemorySessionRepository,
	InMemoryTenantRepository,
	InMemoryUserRepository,
	InMemoryUserRoleGrantRepository,
	InMemoryUserLoginChallengeRepository,
	InMemoryUserTwoFactorAuthenticationRepository,
} from "../../../domain/usecase/testing/inMemoryRepositories";
import type { PermissionKey } from "../../../domain/entity/Permission";
import {
	InMemoryObjectStorage,
	InMemoryTenantAuditLogRepository,
	InMemoryTenantData,
	InMemoryTenantDataExportRepository,
} from "../../../domain/usecase/testDoubles";
import type { MeetingRecording } from "../../../domain/entity/MeetingRecording";
import type { MeetingRecordingUpload } from "../../../domain/entity/MeetingRecordingUpload";
import type {
	MeetingRecordRepository,
	ObjectStorage,
} from "../../../domain/usecase/adapter-interface/repository";

type Permission = PermissionKey;
export type ContractTenant = {
	id: string;
	slug: string;
	companyName: string;
	retentionDays: number | null;
	status: "active" | "stopped";
};
export type ContractOrganization = {
	id: string;
	tenantId: string;
	name: string;
	parentId: string | null;
};
export type ContractRole = {
	id: string;
	tenantId: string;
	name: string;
	permissions: Permission[];
	fixed: "owner" | "superAdmin" | null;
};
export type ContractUser = {
	id: string;
	tenantId: string;
	name: string;
	email: string;
	organizationIds: string[];
	status: "invited" | "active" | "suspended";
	passwordHash?: string;
};
export type ContractGrant = {
	userId: string;
	roleId: string;
	organizations: { organizationId: string; includeChildren: boolean }[];
};
export type ContractInvitation = {
	tokenHash: string;
	tenantId: string;
	email: string;
	roleIds: string[];
	expiresAtIso: string;
	acceptedAtIso: string | null;
};

export type ContractMeeting = {
	id: string;
	tenantId: string;
	organizationId: string;
	calendarEventId: string;
	title: string;
	startsAt: string;
	endsAt: string;
	meetUrl: string;
	status: string;
	facilitatorId: string | null;
	startedAtIso?: string | null;
};

class ContractMeetingRepository {
	readonly rows = new Map<string, ContractMeeting>();
	constructor(meetings: ContractMeeting[]) {
		for (const meeting of meetings) this.rows.set(meeting.id, meeting);
	}
	async listByTenant(tenantId: string) {
		return [...this.rows.values()].filter(
			(meeting) => meeting.tenantId === tenantId,
		);
	}
	async findById(id: string) {
		const meeting = this.rows.get(id);
		return meeting ? { ...meeting } : null;
	}
	async findByCalendarEventId(tenantId: string, calendarEventId: string) {
		return (
			[...this.rows.values()].find(
				(meeting) =>
					meeting.tenantId === tenantId &&
					meeting.calendarEventId === calendarEventId,
			) ?? null
		);
	}
	async save(meeting: ContractMeeting) {
		this.rows.set(meeting.id, meeting);
	}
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
	async saveLiveStatus(meetingId: string, status: string) {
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
	async saveFromInvitation(meeting: ContractMeeting) {
		this.rows.set(meeting.id, meeting);
		return "saved";
	}
	async findBotFailureReason(id: string) {
		const meeting = this.rows.get(id) as
			| (ContractMeeting & { botFailureReason?: MeetingBotFailureReason })
			| undefined;
		return meeting?.botFailureReason ?? null;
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
		(
			meeting as ContractMeeting & {
				botFailureReason?: MeetingBotFailureReason | null;
			}
		).botFailureReason = reason;
		return "marked" as const;
	}
	async markStoppedAndDeleted(id: string) {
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
		meeting.status = "stoppedAndDeleted";
		return "marked" as const;
	}
	async replaceParticipants() {}
	async listParticipants() {
		return [];
	}
}

class ContractFacilitatorRepository {
	readonly rows = new Map<string, Record<string, unknown>>();
	constructor(facilitators: Record<string, unknown>[]) {
		for (const facilitator of facilitators)
			this.rows.set(String(facilitator.id), facilitator);
	}
	async listByTenant(tenantId: string) {
		return [...this.rows.values()].filter(
			(facilitator) => facilitator.tenantId === tenantId,
		);
	}
	async findById(id: string) {
		return this.rows.get(id) ?? null;
	}
	async save(facilitator: Record<string, unknown>) {
		this.rows.set(String(facilitator.id), facilitator);
	}
}

class ContractMeetingRecordRepository {
	constructor(
		private readonly meetingStatus: (meetingId: string) => string | null = () =>
			null,
	) {}
	readonly consents = new Map<string, unknown>();
	readonly stops = new Map<string, unknown>();
	readonly recordings = new Map<string, unknown>();
	readonly recordingUploads = new Map<string, MeetingRecordingUpload>();
	readonly transcripts = new Map<string, unknown[]>();
	readonly minutes = new Map<string, unknown[]>();
	async saveConsents(
		meetingId: string,
		requests: unknown[],
		answers: unknown[],
	) {
		this.consents.set(meetingId, { requests, answers });
	}
	async listConsents(meetingId: string) {
		return this.consents.get(meetingId) ?? [];
	}
	async saveStopRequest(meetingId: string, request: unknown) {
		this.stops.set(meetingId, request);
	}
	async findStopRequest(meetingId: string) {
		return this.stops.get(meetingId) ?? null;
	}
	async seedRecording(recording: MeetingRecording) {
		this.recordings.set(
			String((recording as { meetingId: string }).meetingId),
			recording,
		);
	}
	async saveRecordingDuration(meetingId: string, durationSeconds: number) {
		const recording = this.recordings.get(meetingId) as
			| MeetingRecording
			| undefined;
		if (recording)
			this.recordings.set(meetingId, { ...recording, durationSeconds });
	}
	async findRecording(meetingId: string) {
		return this.recordings.get(meetingId) ?? null;
	}
	async deleteRecording(meetingId: string) {
		this.recordings.delete(meetingId);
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
		const existing = this.recordings.get(recording.meetingId) as
			| MeetingRecording
			| undefined;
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
		const existing = this.recordings.get(recording.meetingId) as
			| MeetingRecording
			| undefined;
		this.recordings.set(recording.meetingId, {
			...recording,
			objectKey: existing?.objectKey ?? recording.objectKey,
			sizeBytes: existing?.sizeBytes ?? recording.sizeBytes,
		});
		return true;
	}
	async replaceTranscript(meetingId: string, lines: unknown[]) {
		this.transcripts.set(meetingId, lines);
	}
	async listTranscript(meetingId: string) {
		return this.transcripts.get(meetingId) ?? [];
	}
	async addMinutesRevision(revision: unknown) {
		const meetingId = String((revision as { meetingId: string }).meetingId);
		this.minutes.set(meetingId, [
			...(this.minutes.get(meetingId) ?? []),
			revision,
		]);
	}
	async listMinutesRevisions(meetingId: string) {
		return this.minutes.get(meetingId) ?? [];
	}
	async deleteTranscriptAndMinutes(meetingId: string) {
		this.transcripts.delete(meetingId);
		this.minutes.delete(meetingId);
	}
}

export const password =
	process.env.TEST_PASSWORD ?? `test-${crypto.randomUUID()}`;
export const tenant: ContractTenant = {
	id: "tenant-kakuu",
	slug: "kakuu",
	companyName: "架空商事株式会社",
	retentionDays: null,
	status: "active",
};
export const defaultTenantId = tenant.id;
export const otherTenant: ContractTenant = {
	id: "tenant-other",
	slug: "other",
	companyName: "架空商事株式会社",
	retentionDays: null,
	status: "active",
};
export const root: ContractOrganization = {
	id: "organization-root",
	tenantId: tenant.id,
	name: "架空商事株式会社",
	parentId: null,
};
export const development: ContractOrganization = {
	id: "organization-development",
	tenantId: tenant.id,
	name: "開発",
	parentId: root.id,
};
export const owner: ContractRole = {
	id: "role-owner",
	tenantId: tenant.id,
	name: "Owner",
	fixed: "owner",
	permissions: [
		"inviteAndManageUsers",
		"manageOrganizations",
		"manageRoles",
		"manageTenantSettings",
	],
};
export const superAdmin: ContractRole = {
	id: "role-super-admin",
	tenantId: tenant.id,
	name: "SuperAdmin",
	fixed: "superAdmin",
	permissions: [
		"inviteAndManageUsers",
		"manageOrganizations",
		"manageRoles",
		"manageTenantSettings",
	],
};
export const aoyama: ContractUser = {
	id: "user-aoyama",
	tenantId: tenant.id,
	name: "青山花子",
	email: "aoyama.hanako@platform.example",
	organizationIds: [root.id],
	status: "active",
};
export const shiraishi: ContractUser = {
	id: "user-shiraishi",
	tenantId: tenant.id,
	name: "白石美咲",
	email: "shiraishi.misaki@kakuu.example",
	organizationIds: [development.id],
	status: "active",
};

function asUser(user: ContractUser) {
	return {
		...user,
		organizationId: user.organizationIds[0] ?? null,
		passwordHash: user.passwordHash ?? `password:${password}`,
	};
}
function asRole(role: ContractRole) {
	return role;
}
function asGrant(grant: ContractGrant) {
	const first = grant.organizations[0];
	return {
		userId: grant.userId,
		roleId: grant.roleId,
		viewableOrganizationIds: grant.organizations.map(
			(item) => item.organizationId,
		),
		includeChildren: first?.includeChildren ?? false,
	};
}
export function makeApp(
	overrides: {
		users?: ContractUser[];
		tenants?: ContractTenant[];
		roles?: ContractRole[];
		grants?: ContractGrant[];
		organizations?: ContractOrganization[];
		invitations?: ContractInvitation[];
		meetings?: ContractMeeting[];
		facilitators?: Record<string, unknown>[];
	} = {},
	options: {
		perRequest?: boolean;
		botApiToken?: string | null;
		extra?: FacilitatorExtraDeps;
		googleOAuth?: {
			clientId: string;
			clientSecret: string;
			identityRepository: Record<string, unknown>;
		};
		meetingBotStopper?: { stop(meetingId: string): Promise<void> };
		meetingRecords?: MeetingRecordRepository;
		objectStorage?: ObjectStorage;
		meetingBotAddress?: string | null;
		meetingBotAccount?: string | null;
	} = {},
) {
	const users = (overrides.users ?? [aoyama]).map(asUser) as never;
	const roles = (overrides.roles ?? [owner]).map(asRole) as never;
	const organizations = (overrides.organizations ?? [root, development]).map(
		(item) => item,
	) as never;
	const tenants = (overrides.tenants ?? [tenant]).map((item) => ({
		...item,
	})) as never;
	const grants = (
		overrides.grants ?? [
			{
				userId: aoyama.id,
				roleId: owner.id,
				organizations: [{ organizationId: root.id, includeChildren: true }],
			},
		]
	).map(asGrant) as never;
	const invitations = (overrides.invitations ?? []) as never;
	const meetings =
		overrides.meetings ??
		([
			{
				id: "meeting-a6",
				tenantId: tenant.id,
				organizationId: root.id,
				calendarEventId: "examplecalendarevent000001",
				title: "社内の試験の会議",
				startsAt: "2026-12-25T20:49:50Z",
				endsAt: "2026-12-25T20:54:50Z",
				meetUrl: "https://meet.google.com/abc-wxyz-def",
				status: "completedRecordingAndTranscript",
				facilitatorId: "facilitator",
			},
			{
				id: "meeting-development",
				tenantId: tenant.id,
				organizationId: development.id,
				calendarEventId: "event-development",
				title: "開発の会議",
				startsAt: "2026-12-25T21:00:00Z",
				endsAt: "2026-12-25T22:00:00Z",
				meetUrl: "https://meet.google.com/dev-test",
				status: "scheduled",
				facilitatorId: null,
			},
			{
				id: "meeting-foreign",
				tenantId: otherTenant.id,
				organizationId: "organization-foreign",
				calendarEventId: "event-foreign",
				title: "別テナントの会議",
				startsAt: "2026-12-25T22:00:00Z",
				endsAt: "2026-12-25T23:00:00Z",
				meetUrl: "https://meet.google.com/foreign-test",
				status: "scheduled",
				facilitatorId: null,
			},
		] as ContractMeeting[]);
	const facilitators = overrides.facilitators ?? [
		{
			id: "facilitator",
			tenantId: tenant.id,
			name: "ファシリテーションボット",
			purpose: "進行と議事録",
			inviteEmail: "sales@facilitator.kakuu.example",
			voice: "marin",
			isDefault: true,
			iconKey: null,
			cameraImageKey: null,
			lines: [],
			facilitation: {
				opening: "開始",
				agendaHandOff: "議題",
				timeKeeping: "残り時間",
				closing: "終了",
				free: "",
			},
			joinCondition: "always",
			joinTiming: "atStart",
			consentCriterion: "oneExternalParticipant",
		},
	];
	const meetingRepository = new ContractMeetingRepository(meetings);
	const facilitatorRepository = new ContractFacilitatorRepository(facilitators);
	const meetingRecordRepository =
		options.meetingRecords ??
		new ContractMeetingRecordRepository(
			(id) => meetingRepository.rows.get(id)?.status ?? null,
		);
	const defaultObjectStorage: ObjectStorage & {
		objects: Map<string, Uint8Array>;
		uploads: Map<string, { key: string; parts: Map<number, Uint8Array> }>;
		createMultipartUpload(key: string): Promise<{ uploadId: string }>;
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
	} = {
		objects: new Map<string, Uint8Array>(),
		uploads: new Map(),
		async put(key: string, body: ArrayBuffer | ReadableStream) {
			const bytes =
				body instanceof ArrayBuffer
					? new Uint8Array(body)
					: new Uint8Array(await new Response(body).arrayBuffer());
			this.objects.set(key, bytes);
			return { sizeBytes: bytes.byteLength };
		},
		async get(key: string) {
			const bytes = this.objects.get(key);
			return bytes
				? {
						body: new ReadableStream({
							start(controller) {
								controller.enqueue(bytes);
								controller.close();
							},
						}),
						contentType: "video/mp4",
						sizeBytes: bytes.byteLength,
					}
				: null;
		},
		async delete(key: string) {
			this.objects.delete(key);
		},
		async createMultipartUpload(key: string) {
			const uploadId = crypto.randomUUID();
			this.uploads.set(uploadId, { key, parts: new Map() });
			return { uploadId };
		},
		async uploadPart(
			key: string,
			uploadId: string,
			partNumber: number,
			body: ArrayBuffer,
		) {
			const upload = this.uploads.get(uploadId);
			if (!upload || upload.key !== key) return null;
			if (partNumber < 1) return null;
			const bytes = new Uint8Array(body);
			upload.parts.set(partNumber, bytes);
			return { etag: `etag-${partNumber}-${bytes.byteLength}` };
		},
		async completeMultipartUpload(
			key: string,
			uploadId: string,
			parts: { partNumber: number; etag: string }[],
		) {
			const upload = this.uploads.get(uploadId);
			if (!upload || upload.key !== key) return null;
			const first = upload.parts.get(parts[0]?.partNumber ?? 0);
			if (
				!first ||
				parts.some((part, index) => {
					const bytes = upload.parts.get(part.partNumber);
					return (
						!bytes ||
						part.etag !== `etag-${part.partNumber}-${bytes.byteLength}` ||
						(index < parts.length - 1 &&
							bytes.byteLength !== first.byteLength) ||
						(index === parts.length - 1 && bytes.byteLength > first.byteLength)
					);
				})
			)
				throw new Error("invalid multipart parts");
			const sizeBytes = parts.reduce(
				(size, part) =>
					size + (upload.parts.get(part.partNumber)?.byteLength ?? 0),
				0,
			);
			const bytes = new Uint8Array(sizeBytes);
			let offset = 0;
			for (const part of parts) {
				const value = upload.parts.get(part.partNumber) ?? new Uint8Array();
				bytes.set(value, offset);
				offset += value.byteLength;
			}
			this.objects.set(key, bytes);
			this.uploads.delete(uploadId);
			return { sizeBytes };
		},
		async abortMultipartUpload(_key: string, uploadId: string) {
			this.uploads.delete(uploadId);
		},
	};
	const objectStorage: ObjectStorage =
		options.objectStorage ?? defaultObjectStorage;
	const repositories = {
		users: new InMemoryUserRepository(users),
		sessions: new InMemorySessionRepository(),
		invitations: new InMemoryInvitationRepository(invitations),
		organizations: new InMemoryOrganizationRepository(organizations),
		roles: new InMemoryRoleRepository(roles),
		grants: new InMemoryUserRoleGrantRepository(grants),
		tenants: new InMemoryTenantRepository(tenants),
	};
	const loginChallenge = {
		twoFactors: new InMemoryUserTwoFactorAuthenticationRepository(),
		challenges: new InMemoryUserLoginChallengeRepository(),
		clock: new FixedClock("2026-12-25T00:00:00.000Z"),
		newLoginChallengeToken: () => `challenge-${crypto.randomUUID()}`,
		hashToken: async (value: string) => `token:${value}`,
	};
	const build = () => {
		const dependencies = {
			...repositories,
			loginChallenge,
			clock: new FixedClock("2026-12-25T00:00:00.000Z"),
			newSessionToken: () => `session-${crypto.randomUUID()}`,
			newInvitationToken: () => `invitation-${crypto.randomUUID()}`,
			hashToken: async (value: string) => `token:${value}`,
			hashPassword: async (value: string) => `password:${value}`,
			verifyPassword: async (value: string, hashed: string) =>
				hashed === `password:${value}`,
			meetings: meetingRepository,
			facilitators: facilitatorRepository,
			meetingRecords: meetingRecordRepository,
			objectStorage,
			meetingBotStopper: options.meetingBotStopper ?? {
				stop: async () => undefined,
			},
			minutesDraftGenerator: {
				generate: async () => ({
					summary: [],
					decisions: [],
					openItems: [],
					nextActions: [],
				}),
			},
			voiceSessions: { create: async () => ({ answerSdp: "answer-sdp" }) },
			botApiToken:
				options.botApiToken === undefined
					? "test-bot-token"
					: options.botApiToken,
			meetingBotAddress:
				options.meetingBotAddress === undefined
					? "meeting@kakuu.example"
					: (options.meetingBotAddress ?? undefined),
			meetingBotAccount:
				options.meetingBotAccount === undefined
					? "kakuu-bot"
					: (options.meetingBotAccount ?? undefined),
			googleOAuth: options.googleOAuth,
		};
		return createFacilitatorApp(dependencies as never, options.extra);
	};
	if (!options.perRequest) return build();
	return {
		request: (path: string, init?: RequestInit) => build().request(path, init),
	} as unknown as ReturnType<typeof build>;
}
export async function json(response: Response) {
	return response.json();
}
export async function request(
	app: ReturnType<typeof makeApp>,
	path: string,
	init: RequestInit = {},
) {
	return app.request(path, init);
}
export async function login(
	app: ReturnType<typeof makeApp>,
	email = aoyama.email,
	suppliedPassword = password,
) {
	const response = await request(app, "/api/login", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ email, password: suppliedPassword }),
	});
	return {
		response,
		cookie: response.headers.get("set-cookie")?.split(";")[0] ?? "",
	};
}
export function auth(cookie: string): RequestInit {
	return { headers: { cookie, "content-type": "application/json" } };
}
export function body(value: unknown): RequestInit {
	return {
		headers: { "content-type": "application/json" },
		body: JSON.stringify(value),
	};
}
export function authenticatedBody(cookie: string, value: unknown): RequestInit {
	return {
		...body(value),
		headers: {
			...(auth(cookie).headers as Record<string, string>),
			...(body(value).headers as Record<string, string>),
		},
	};
}

export function inMemoryAuditDeps(): FacilitatorExtraDeps["audit"] {
	let counter = 0;
	return {
		auditLogs: new InMemoryTenantAuditLogRepository(),
		dataExports: new InMemoryTenantDataExportRepository(),
		tenantData: new InMemoryTenantData({}),
		objectStorage: new InMemoryObjectStorage(),
		newId: () => `audit-${++counter}`,
	};
}
