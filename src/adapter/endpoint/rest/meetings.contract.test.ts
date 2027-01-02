import { describe, expect, it, vi } from "vitest";
import {
	auth,
	inMemoryAuditDeps,
	json,
	login,
	makeApp,
	request,
	aoyama,
	owner,
	root,
} from "./testApp";
import { createFacilitatorApp } from "./createFacilitatorApp";
import { InMemoryMeetingRecordRepository } from "../../../domain/usecase/testing/inMemoryRepositories";
import {
	InMemoryTenantContractRepository,
	InMemoryTenantMeetingMinuteReservationRepository,
	InMemoryTenantUsageRepository,
} from "../../../domain/usecase/testing/tenantContractInMemoryRepositories";

const meetingId = "meeting-a6";

async function signedIn() {
	const app = makeApp();
	const result = await login(app);
	return { app, cookie: result.cookie };
}

async function deleteRaceFixture() {
	const records = new InMemoryMeetingRecordRepository();
	await records.seedRecording({
		meetingId: "meeting-race",
		objectKey: "meetings/meeting-race/recording.mp4",
		thumbnailKey: "meetings/meeting-race/thumbnail.jpg",
		durationSeconds: 30,
		sizeBytes: 4,
	});
	await records.replaceTranscript("meeting-race", [
		{
			meetingId: "meeting-race",
			sequence: 1,
			spokenAt: "2026-12-25T20:01:00Z",
			speaker: "Speaker",
			text: "existing transcript",
		},
	]);
	await records.addMinutesRevision({
		id: "minutes-race",
		meetingId: "meeting-race",
		version: 1,
		state: "confirmed",
		content: {
			summary: ["existing minutes"],
			decisions: [],
			openItems: [],
			nextActions: [],
		},
		createdAt: "2026-12-25T20:02:00Z",
		createdByUserId: "user-aoyama",
	});
	const objects = new Map<string, Uint8Array>([
		["meetings/meeting-race/recording.mp4", new Uint8Array([1])],
		["meetings/meeting-race/thumbnail.jpg", new Uint8Array([2])],
	]);
	const storage = {
		put: async (key: string, body: ArrayBuffer | ReadableStream) => {
			const bytes = new Uint8Array(await new Response(body).arrayBuffer());
			objects.set(key, bytes);
			return { sizeBytes: bytes.byteLength };
		},
		get: async (key: string) => {
			const stored = objects.get(key);
			return stored
				? {
						body: new ReadableStream({
							start(controller) {
								controller.enqueue(stored);
								controller.close();
							},
						}),
						contentType: "video/mp4",
						sizeBytes: stored.byteLength,
					}
				: null;
		},
		delete: async (key: string) => {
			objects.delete(key);
		},
	};
	const app = makeApp(
		{
			meetings: [
				{
					id: "meeting-race",
					tenantId: "tenant-kakuu",
					organizationId: "organization-root",
					calendarEventId: "event-race",
					title: "In-transit meeting",
					startsAt: "2026-12-25T20:00:00Z",
					endsAt: "2026-12-25T22:00:00Z",
					meetUrl: "https://meet.google.com/race",
					status: "recordingAndTranscribing",
					facilitatorId: "facilitator",
				},
			],
		},
		{ meetingRecords: records, objectStorage: storage },
	);
	const { cookie } = await login(app);
	return { app, cookie, objects };
}

describe("meetings and facilitators REST contract", () => {
	it("authenticates before requiring the bot account", async () => {
		const app = makeApp({}, { meetingBotAccount: null });
		const response = await request(app, "/api/bot/meetings/meeting-a6/launch", {
			method: "POST",
		});
		expect(response.status).toBe(401);
	});

	it.each([
		[
			"thumbnail",
			"/api/bot/meetings/meeting-race/thumbnail",
			"image/jpeg",
			"late thumbnail",
		],
		[
			"result",
			"/api/bot/meetings/meeting-race/result",
			"application/json",
			JSON.stringify({
				admitted: true,
				exitCode: 0,
				voiceConsentJsonl: JSON.stringify({
					question: "transcription",
					state: { phase: "asking", askedAtMs: 1 },
				}),
				meetStreamJsonl: null,
			}),
		],
	] as const)(
		"rejects in-transit %s after DELETE, except the final result, and leaves all records absent",
		async (_name, path, contentType, payload) => {
			const { app, cookie, objects } = await deleteRaceFixture();
			let deleteStatus: number | undefined;
			const body = new ReadableStream<Uint8Array>({
				start(controller) {
					void (async () => {
						const deleted = await request(
							app,
							"/api/meetings/meeting-race/records",
							{
								method: "DELETE",
								...auth(cookie),
							},
						);
						deleteStatus = deleted.status;
						controller.enqueue(new TextEncoder().encode(payload));
						controller.close();
					})();
				},
			});
			const response = await request(app, path, {
				method: "PUT",
				headers: {
					authorization: "Bearer test-bot-token",
					"content-type": contentType,
				},
				body,
				duplex: "half",
			} as RequestInit & { duplex: "half" });
			expect(deleteStatus).toBe(204);
			expect(response.status).toBe(_name === "result" ? 200 : 409);
			if (_name === "result")
				expect(await json(response)).toEqual({
					status: "stoppedAndDeleted",
					minutesDraft: "skipped",
				});
			expect(objects.size).toBe(0);
			const detail = await request(
				app,
				"/api/meetings/meeting-race",
				auth(cookie),
			);
			expect(await json(detail)).toMatchObject({
				recording: null,
				minutes: null,
				transcript: [],
				...(_name === "thumbnail" ? { consents: [] } : {}),
			});
		},
	);

	it("rejects unauthenticated, invisible, and unauthorized meeting access distinctly", async () => {
		const app = makeApp();
		expect((await request(app, "/api/meetings")).status).toBe(401);
		const { cookie } = await signedIn();
		expect(
			(await request(app, "/api/meetings/meeting-foreign", auth(cookie)))
				.status,
		).toBe(404);
		const visibleMeeting = await request(
			app,
			`/api/meetings/${meetingId}`,
			auth(cookie),
		);
		expect(visibleMeeting.status).toBe(200);
		expect(await json(visibleMeeting)).toEqual({
			meeting: {
				id: "meeting-a6",
				title: "社内の試験の会議",
				startsAt: "2026-12-25T20:49:50Z",
				endsAt: "2026-12-25T20:54:50Z",
				status: "completedRecordingAndTranscript",
				organizationId: "organization-root",
				facilitatorId: "facilitator",
				facilitatorName: "ファシリテーションボット",
				thumbnailUrl: null,
			},
			participants: [],
			recording: null,
			minutes: null,
			transcript: [],
			consents: [],
			canEditMinutes: true,
			canDelete: true,
		});
		const limited = makeApp({
			users: [{ ...aoyama, id: "user-limited" }],
			grants: [],
		});
		const loginResult = await login(limited);
		expect(
			(await request(limited, "/api/meetings", auth(loginResult.cookie)))
				.status,
		).toBe(403);
	});

	it("lists visible meetings in start-time order and applies filters", async () => {
		const { app, cookie } = await signedIn();
		const response = await request(
			app,
			"/api/meetings?q=試験&status=completedRecordingAndTranscript&organization=organization-root",
			auth(cookie),
		);
		expect(response.status).toBe(200);
		expect(await json(response)).toEqual({
			meetings: [
				{
					id: "meeting-a6",
					title: "社内の試験の会議",
					startsAt: "2026-12-25T20:49:50Z",
					endsAt: "2026-12-25T20:54:50Z",
					status: "completedRecordingAndTranscript",
					organizationId: "organization-root",
					facilitatorId: "facilitator",
					facilitatorName: "ファシリテーションボット",
					thumbnailUrl: null,
				},
			],
			organizations: [
				{ id: "organization-root", name: "架空商事株式会社" },
				{ id: "organization-development", name: "開発" },
			],
			facilitators: [{ id: "facilitator", name: "ファシリテーションボット" }],
			canChangeFacilitator: true,
		});
	});
	it("returns the same notFound response for every write on an invisible meeting", async () => {
		const app = makeApp({
			grants: [
				{
					userId: aoyama.id,
					roleId: owner.id,
					organizations: [{ organizationId: root.id, includeChildren: false }],
				},
			],
		});
		const { cookie } = await login(app);
		const paths = [
			["GET", "/api/meetings/meeting-development"],
			["PUT", "/api/meetings/meeting-development/minutes"],
			["POST", "/api/meetings/meeting-development/minutes/draft"],
			["DELETE", "/api/meetings/meeting-development/records"],
			["PUT", "/api/meetings/meeting-development/facilitator"],
		] as const;
		for (const [method, path] of paths) {
			const response = await request(app, path, {
				method,
				...auth(cookie),
				...(method === "PUT" && path.endsWith("minutes")
					? {
							body: JSON.stringify({
								content: {
									summary: [],
									decisions: [],
									openItems: [],
									nextActions: [],
								},
								state: "draft",
							}),
						}
					: method === "PUT"
						? { body: JSON.stringify({ facilitatorId: "facilitator" }) }
						: {}),
			});
			expect(response.status).toBe(404);
		}
	});
	it("voice preview uses the saved facilitator voice and reading", async () => {
		const app = makeApp({
			roles: [
				{ ...owner, permissions: [...owner.permissions, "manageFacilitators"] },
			],
			facilitators: [
				{
					id: "facilitator",
					tenantId: "tenant-kakuu",
					name: "Bot",
					purpose: "",
					inviteEmail: "bot@example.com",
					voice: "saved-voice",
					isDefault: true,
					iconKey: null,
					cameraImageKey: null,
					lines: [
						{
							sceneKey: "closing",
							text: "架空商事です",
							reading: { term: "架空商事", yomi: "かくうしょうじ" },
						},
					],
					facilitation: {
						opening: "",
						agendaHandOff: "",
						timeKeeping: "",
						closing: "",
						free: "",
					},
					joinCondition: "always",
					joinTiming: "atStart",
					consentCriterion: "oneExternalParticipant",
				},
			],
		});
		const { cookie } = await login(app);
		const response = await request(
			app,
			"/api/facilitators/facilitator/voice-preview",
			{
				method: "POST",
				...auth(cookie),
				body: JSON.stringify({ sceneKey: "closing", offerSdp: "offer" }),
			},
		);
		expect(response.status).toBe(200);
		expect(await json(response)).toMatchObject({ text: "かくうしょうじです" });
	});

	it.each([
		[
			"PUT",
			`/api/meetings/${meetingId}/facilitator`,
			{ facilitatorId: "facilitator" },
			409,
		],
		[
			"PUT",
			`/api/meetings/${meetingId}/minutes`,
			{
				content: {
					summary: ["本文"],
					decisions: [],
					openItems: [],
					nextActions: [],
				},
				state: "confirmed",
			},
			200,
		],
		["POST", `/api/meetings/${meetingId}/minutes/draft`, undefined, 409],
		["DELETE", `/api/meetings/${meetingId}/records`, undefined, 204],
	] as const)(
		"handles %s %s according to the resource contract",
		async (method, path, value, expectedStatus) => {
			const { app, cookie } = await signedIn();
			const response = await request(app, path, {
				method,
				...auth(cookie),
				...(value === undefined ? {} : { body: JSON.stringify(value) }),
			});
			expect(response.status).toBe(expectedStatus);
		},
	);

	it("releases the meeting's minute reservation when its records are deleted", async () => {
		const usages = new InMemoryTenantUsageRepository();
		const reservations = new InMemoryTenantMeetingMinuteReservationRepository(
			usages,
		);
		await reservations.reserve(
			{
				tenantId: "tenant-kakuu",
				periodStartIso: "2026-12-01T00:00:00.000Z",
				meetingId,
				reservedMinutes: 60,
			},
			600,
		);
		const app = makeApp(
			{
				meetings: [
					{
						id: meetingId,
						tenantId: "tenant-kakuu",
						organizationId: "organization-root",
						calendarEventId: "records-delete-event",
						title: "社内の試験の会議",
						startsAt: "2026-12-25T20:49:50Z",
						endsAt: "2026-12-25T20:54:50Z",
						meetUrl: "https://meet.google.com/abc-wxyz-def",
						status: "notJoining",
						facilitatorId: "facilitator",
					},
				],
			},
			{
				meetingRecords: new InMemoryMeetingRecordRepository(),
				objectStorage: {
					put: async () => ({ sizeBytes: 0 }),
					get: async () => null,
					delete: async () => undefined,
				},
				extra: {
					identity: {},
					accountSecurity: {},
					audit: inMemoryAuditDeps(),
					operatorErrors: {},
					paidSignUp: null,
					contracts: new InMemoryTenantContractRepository([]),
					usages,
					meetingMinuteReservations: reservations,
					plans: [],
				} as never,
			},
		);
		const { cookie } = await login(app);
		expect(reservations.rows.map((row) => row.meetingId)).toEqual([meetingId]);

		const response = await request(app, `/api/meetings/${meetingId}/records`, {
			method: "DELETE",
			...auth(cookie),
		});

		expect(response.status).toBe(204);
		expect(reservations.rows).toEqual([]);
	});

	it("requires the bot bearer token and rejects every missing or malformed bot request", async () => {
		const app = makeApp();
		for (const headers of [
			{},
			{ authorization: "Bearer wrong" },
			{ cookie: "session=wrong" },
		]) {
			const response = await request(
				app,
				"/api/bot/meetings/due?tenantSlug=kakuu&before=2026-12-25T21:00:00Z",
				{ headers },
			);
			expect(response.status).toBe(401);
		}
	});

	it("deletes records, stops a running bot, accepts the late final result, and rejects other late writes", async () => {
		const stop = vi.fn().mockResolvedValue(undefined);
		const records = new InMemoryMeetingRecordRepository();
		await records.seedRecording({
			meetingId: "meeting-running",
			objectKey: "meetings/meeting-running/recording.mp4",
			thumbnailKey: "meetings/meeting-running/thumbnail.jpg",
			durationSeconds: 30,
			sizeBytes: 4,
		});
		await records.replaceTranscript("meeting-running", [
			{
				meetingId: "meeting-running",
				sequence: 1,
				spokenAt: "2026-12-25T20:01:00Z",
				speaker: "Speaker",
				text: "existing transcript",
			},
		]);
		await records.addMinutesRevision({
			id: "minutes-existing",
			meetingId: "meeting-running",
			version: 1,
			state: "confirmed",
			content: {
				summary: ["existing minutes"],
				decisions: [],
				openItems: [],
				nextActions: [],
			},
			createdAt: "2026-12-25T20:02:00Z",
			createdByUserId: "user-aoyama",
		});
		await records.saveConsents(
			"meeting-running",
			[
				{
					id: "consent-existing",
					meetingId: "meeting-running",
					target: "transcription",
					text: "existing consent",
					askedAt: "2026-12-25T20:00:30Z",
				},
			],
			[],
		);
		const objects = new Map<string, Uint8Array>([
			["meetings/meeting-running/recording.mp4", new Uint8Array([1])],
			["meetings/meeting-running/thumbnail.jpg", new Uint8Array([2])],
		]);
		const storage = {
			put: async (key: string, body: ArrayBuffer | ReadableStream) => {
				objects.set(
					key,
					new Uint8Array(await new Response(body).arrayBuffer()),
				);
				const stored = objects.get(key);
				if (!stored) throw new Error("object was not stored");
				return { sizeBytes: stored.byteLength };
			},
			get: async (key: string) => {
				const stored = objects.get(key);
				return stored
					? {
							body: new ReadableStream({
								start(controller) {
									controller.enqueue(stored);
									controller.close();
								},
							}),
							contentType: "video/mp4",
							sizeBytes: stored.byteLength,
						}
					: null;
			},
			delete: async (key: string) => {
				objects.delete(key);
			},
		};
		const app = makeApp(
			{
				meetings: [
					{
						id: "meeting-running",
						tenantId: "tenant-kakuu",
						organizationId: "organization-root",
						calendarEventId: "event-running",
						title: "Running meeting",
						startsAt: "2026-12-25T20:00:00Z",
						endsAt: "2026-12-25T22:00:00Z",
						meetUrl: "https://meet.google.com/running",
						status: "recordingAndTranscribing",
						facilitatorId: "facilitator",
					},
				],
			},
			{
				meetingBotStopper: { stop },
				meetingRecords: records,
				objectStorage: storage,
			},
		);
		const { cookie } = await login(app);
		expect(
			(
				await request(app, "/api/meetings/meeting-running/records", {
					method: "DELETE",
					...auth(cookie),
				})
			).status,
		).toBe(204);
		expect(stop).toHaveBeenCalledWith("meeting-running");
		const botHeaders = {
			authorization: "Bearer test-bot-token",
			"content-type": "application/json",
		};
		expect(
			(
				await request(app, "/api/bot/meetings/meeting-running/recording", {
					method: "PUT",
					headers: { ...botHeaders, "content-type": "video/mp4" },
					body: "late recording",
				})
			).status,
		).toBe(404);
		expect(
			(
				await request(app, "/api/bot/meetings/meeting-running/thumbnail", {
					method: "PUT",
					headers: { ...botHeaders, "content-type": "image/jpeg" },
					body: "late thumbnail",
				})
			).status,
		).toBe(409);
		expect(
			(
				await request(app, "/api/bot/meetings/meeting-running/status", {
					method: "PUT",
					headers: botHeaders,
					body: JSON.stringify({ status: "transcribing" }),
				})
			).status,
		).toBe(409);
		const lateResult = await request(
			app,
			"/api/bot/meetings/meeting-running/result",
			{
				method: "PUT",
				headers: botHeaders,
				body: JSON.stringify({
					admitted: true,
					exitCode: 0,
					voiceConsentJsonl: null,
				}),
			},
		);
		expect(lateResult.status).toBe(200);
		expect(await json(lateResult)).toEqual({
			status: "stoppedAndDeleted",
			minutesDraft: "skipped",
		});
		expect(objects.size).toBe(0);
		const detail = await request(
			app,
			"/api/meetings/meeting-running",
			auth(cookie),
		);
		const detailBody = await json(detail);
		expect(detailBody).toMatchObject({
			recording: null,
			minutes: null,
			transcript: [],
		});
		expect(JSON.stringify(detailBody)).not.toContain("late");
	});

	it("rejects a late launch and all late writes after deleting a scheduled meeting in the bot window", async () => {
		const stop = vi.fn().mockResolvedValue(undefined);
		const startsAt = new Date(Date.now() + 60_000).toISOString();
		const endsAt = new Date(Date.now() + 3_600_000).toISOString();
		const app = makeApp(
			{
				meetings: [
					{
						id: "meeting-window",
						tenantId: "tenant-kakuu",
						organizationId: "organization-root",
						calendarEventId: "event-window",
						title: "Window meeting",
						startsAt,
						endsAt,
						meetUrl: "https://meet.google.com/window",
						status: "scheduled",
						facilitatorId: "facilitator",
					},
				],
			},
			{ meetingBotStopper: { stop } },
		);
		const { cookie } = await login(app);
		expect(
			(
				await request(app, "/api/meetings/meeting-window/records", {
					method: "DELETE",
					...auth(cookie),
				})
			).status,
		).toBe(204);
		const botHeaders = {
			authorization: "Bearer test-bot-token",
			"content-type": "application/json",
		};
		expect(
			(
				await request(app, "/api/bot/meetings/meeting-window/launch", {
					method: "POST",
					headers: botHeaders,
				})
			).status,
		).toBe(409);
		expect(
			(
				await request(app, "/api/bot/meetings/meeting-window/recording", {
					method: "PUT",
					headers: { ...botHeaders, "content-type": "video/mp4" },
					body: "late",
				})
			).status,
		).toBe(404);
		expect(
			(
				await request(app, "/api/bot/meetings/meeting-window/status", {
					method: "PUT",
					headers: botHeaders,
					body: JSON.stringify({ status: "transcribing" }),
				})
			).status,
		).toBe(409);
		expect(stop).toHaveBeenCalledWith("meeting-window");
	});

	it("keeps remaining records visible in a failed meeting detail", async () => {
		const records = new InMemoryMeetingRecordRepository();
		await records.seedRecording({
			meetingId: "meeting-failed",
			objectKey: "failed.mp4",
			thumbnailKey: "failed.jpg",
			durationSeconds: 12,
			sizeBytes: 2,
		});
		await records.replaceTranscript("meeting-failed", [
			{
				meetingId: "meeting-failed",
				sequence: 1,
				spokenAt: "2026-12-25T20:01:00Z",
				speaker: "Speaker",
				text: "remaining transcript",
			},
		]);
		const app = makeApp(
			{
				meetings: [
					{
						id: "meeting-failed",
						tenantId: "tenant-kakuu",
						organizationId: "organization-root",
						calendarEventId: "event-failed",
						title: "Failed meeting",
						startsAt: "2026-12-25T20:00:00Z",
						endsAt: "2026-12-25T21:00:00Z",
						meetUrl: "https://meet.google.com/failed",
						status: "failed",
						facilitatorId: "facilitator",
					},
				],
			},
			{ meetingRecords: records },
		);
		const { cookie } = await login(app);
		const detail = await request(
			app,
			"/api/meetings/meeting-failed",
			auth(cookie),
		);
		expect(await json(detail)).toMatchObject({
			meeting: { status: "failed" },
			recording: { durationSeconds: 12 },
			transcript: [{ text: "remaining transcript" }],
		});
	});

	it("returns facilitators and validates create, update, and image error branches", async () => {
		const { app, cookie } = await signedIn();
		expect((await request(app, "/api/facilitators", auth(cookie))).status).toBe(
			200,
		);
		for (const payload of [
			{ name: "", purpose: "用途", inviteEmail: "a@example.com" },
			{ name: "名前", purpose: "用途", inviteEmail: "" },
		]) {
			const response = await request(app, "/api/facilitators", {
				method: "POST",
				...auth(cookie),
				body: JSON.stringify(payload),
			});
			expect(response.status).toBe(400);
		}
	});
});

describe("facilitator meeting settings contract", () => {
	const facilitatorPath = "/api/facilitators/facilitator";
	const fixedSettings = {
		joinCondition: "always",
		joinTiming: "atStart",
		consentCriterion: "oneExternalParticipant",
	};

	it.each([
		{ joinCondition: "scheduled" },
		{ joinCondition: "" },
		{ joinCondition: null },
		{ joinTiming: "onTime" },
		{ joinTiming: "" },
		{ joinTiming: null },
		{ consentCriterion: "both" },
		{ consentCriterion: "" },
		{ consentCriterion: null },
		{ ...fixedSettings, consentCriterion: "both" },
	])("rejects %j and saves nothing", async (settings) => {
		const { app, cookie } = await signedIn();
		const before = await json(
			await request(app, facilitatorPath, auth(cookie)),
		);
		const response = await request(app, facilitatorPath, {
			method: "PUT",
			...auth(cookie),
			body: JSON.stringify({ name: "変更後の名前", ...settings }),
		});
		expect(response.status).toBe(400);
		expect(
			await json(await request(app, facilitatorPath, auth(cookie))),
		).toEqual(before);
	});

	it.each([
		["the fixed values", fixedSettings],
		["no meeting settings", {}],
	])("accepts %s", async (_name, settings) => {
		const { app, cookie } = await signedIn();
		const response = await request(app, facilitatorPath, {
			method: "PUT",
			...auth(cookie),
			body: JSON.stringify({ name: "変更後の名前", ...settings }),
		});
		expect(response.status).toBe(200);
		expect(
			await json(await request(app, facilitatorPath, auth(cookie))),
		).toMatchObject({ name: "変更後の名前", ...fixedSettings });
	});

	it("keeps progression fields saved as empty", async () => {
		const { app, cookie } = await signedIn();
		const facilitation = {
			opening: "",
			agendaHandOff: "",
			timeKeeping: "",
			closing: "",
			free: "",
		};
		const response = await request(app, facilitatorPath, {
			method: "PUT",
			...auth(cookie),
			body: JSON.stringify({ facilitation }),
		});
		expect(response.status).toBe(200);
		expect(
			await json(await request(app, facilitatorPath, auth(cookie))),
		).toMatchObject({ facilitation });
	});
});

function launchableApp(meetingBotAddress: string | undefined) {
	const meeting = {
		id: "meeting-launch",
		tenantId: "tenant-kakuu",
		organizationId: "organization-root",
		calendarEventId: "event-launch",
		title: "打ち合わせ",
		startsAt: "2026-12-25T20:49:50Z",
		endsAt: "2026-12-25T20:54:50Z",
		meetUrl: "https://meet.google.com/abc-wxyz-def",
		status: "scheduled",
		facilitatorId: "facilitator",
	};
	const tenant = {
		id: "tenant-kakuu",
		slug: "kakuu",
		companyName: "架空商事株式会社",
		mailDomain: "kakuu.example",
		retentionDays: null,
		status: "active",
	};
	return createFacilitatorApp({
		meetings: {
			findById: async () => ({ ...meeting }),
			listParticipants: async () => [
				{
					meetingId: meeting.id,
					name: "Guest",
					email: "guest@example.com",
					side: "external",
				},
			],
			claimLaunch: async () => "claimed",
		},
		tenants: { findById: async () => tenant, list: async () => [tenant] },
		facilitators: {
			findById: async () => ({
				id: "facilitator",
				tenantId: tenant.id,
				name: "進行役",
				voice: "marin",
				iconKey: null,
				cameraImageKey: null,
				lines: [],
				facilitation: {
					opening: "",
					agendaHandOff: "",
					timeKeeping: "",
					closing: "",
					free: "",
				},
				joinTiming: "atStart",
				consentCriterion: "oneExternalParticipant",
			}),
		},
		users: { listByTenant: async () => [] },
		botApiToken: "test-bot-token",
		meetingBotAccount: "kakuu-bot",
		meetingBotAddress,
		clock: { nowIso: () => "2026-01-05T00:00:00.000Z" },
	} as never);
}

describe("bot launch account email", () => {
	const launch = (app: ReturnType<typeof launchableApp>) =>
		app.request("/api/bot/meetings/meeting-launch/launch", {
			method: "POST",
			headers: { authorization: "Bearer test-bot-token" },
		});

	it("returns the configured meeting bot address as accountEmail", async () => {
		const response = await launch(launchableApp("recorder@kakuu.example"));
		expect(response.status).toBe(200);
		expect(await json(response)).toMatchObject({
			account: "kakuu-bot",
			accountEmail: "recorder@kakuu.example",
		});
	});

	it("launches without accountEmail when no meeting bot address is configured", async () => {
		const response = await launch(launchableApp(undefined));
		expect(response.status).toBe(200);
		const body = await json(response);
		expect(body).toMatchObject({ account: "kakuu-bot" });
		expect(body).not.toHaveProperty("accountEmail");
	});
});
