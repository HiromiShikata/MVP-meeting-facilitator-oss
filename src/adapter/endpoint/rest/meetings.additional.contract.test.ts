import { describe, expect, it } from "vitest";
import {
	auth,
	json,
	login,
	makeApp,
	request,
	tenant,
	aoyama,
	root,
} from "./testApp";
import type { ContractRole } from "./testApp";
import type { ObjectStorage } from "../../../domain/usecase/adapter-interface/repository";
import { InMemoryMeetingRecordRepository } from "../../../domain/usecase/testing/inMemoryRepositories";

const botHeaders = (token: string): RequestInit => ({
	headers: {
		authorization: `Bearer ${token}`,
		"content-type": "application/json",
	},
});

function statusMeeting(id: string, status: string) {
	return {
		id,
		tenantId: "tenant-kakuu",
		organizationId: "organization-root",
		calendarEventId: `${id}-event`,
		title: "Status contract meeting",
		startsAt: "2026-12-25T20:49:50Z",
		endsAt: "2026-12-25T20:54:50Z",
		meetUrl: "https://meet.google.com/abc-wxyz-def",
		status,
		facilitatorId: "facilitator",
	};
}

describe("meeting bot error and media contract", () => {
	it.each([
		"askingConsent",
		"recordingAndTranscribing",
		"transcribing",
		"refused",
		"stoppedAndDeleted",
	] as const)("accepts the bot status %s", async (status) => {
		const id = `meeting-status-${status}`;
		const app = makeApp({ meetings: [statusMeeting(id, "askingConsent")] });
		const response = await request(app, `/api/bot/meetings/${id}/status`, {
			method: "PUT",
			...botHeaders("test-bot-token"),
			body: JSON.stringify({ status }),
		});
		expect(response.status).toBe(200);
		expect(await json(response)).toEqual({ status });
	});

	it.each([
		["refused", "refused", 200],
		["stoppedAndDeleted", "stoppedAndDeleted", 200],
		["refused", "transcribing", 409],
		["stoppedAndDeleted", "recordingAndTranscribing", 409],
	] as const)(
		"keeps terminal status %s when asked to set %s",
		async (current, requested, expected) => {
			const id = `meeting-terminal-${current}-${requested}`;
			const app = makeApp({ meetings: [statusMeeting(id, current)] });
			const response = await request(app, `/api/bot/meetings/${id}/status`, {
				method: "PUT",
				...botHeaders("test-bot-token"),
				body: JSON.stringify({ status: requested }),
			});
			expect(response.status).toBe(expected);
			if (expected === 200)
				expect(await json(response)).toEqual({ status: current });
		},
	);

	it.each(["refused", "stoppedAndDeleted"] as const)(
		"accepts a final result without changing %s",
		async (status) => {
			const id = `meeting-final-${status}`;
			const records = new InMemoryMeetingRecordRepository();
			await records.seedRecording({
				meetingId: id,
				objectKey: `meetings/${id}/recording.mp4`,
				thumbnailKey: `meetings/${id}/thumbnail.jpg`,
				durationSeconds: 30,
				sizeBytes: 3,
			});
			records.transcripts.set(id, [
				{
					meetingId: id,
					sequence: 1,
					spokenAt: "2026-12-25T20:50:00Z",
					speaker: "External",
					text: "discard",
				},
			]);
			const app = makeApp(
				{ meetings: [statusMeeting(id, status)] },
				{ meetingRecords: records },
			);
			const consentRows = [
				{
					question: "recording-and-transcription",
					phase: "asking",
					participant: null,
				},
				{
					question: "recording-and-transcription",
					phase: status === "stoppedAndDeleted" ? "stop" : "refused",
					participant: "external",
				},
				{ question: "transcription", phase: "asking", participant: null },
				{
					question: "transcription",
					phase: "refused",
					participant: "external",
				},
			];
			const response = await request(app, `/api/bot/meetings/${id}/result`, {
				method: "PUT",
				...botHeaders("test-bot-token"),
				body: JSON.stringify({
					exitCode: 0,
					admitted: true,
					voiceConsentJsonl: consentRows
						.map((row) =>
							JSON.stringify({
								question: row.question,
								state: { phase: row.phase },
								participant: row.participant,
							}),
						)
						.join("\n"),
					meetStreamJsonl: JSON.stringify({
						timestamp: "2026-12-25T20:50:00Z",
						speaker: "External",
						text: "discard",
					}),
				}),
			});
			expect(response.status).toBe(200);
			expect(await json(response)).toEqual({ status, minutesDraft: "skipped" });
			expect(records.consents.get(id)).toHaveLength(2);
			expect(await records.findRecording(id)).toBeNull();
			expect(await records.listTranscript(id)).toEqual([]);
			if (status === "stoppedAndDeleted")
				expect(await records.findStopRequest(id)).not.toBeNull();
		},
	);

	it("keeps a stop status when it changes during result processing", async () => {
		let app: ReturnType<typeof makeApp>;
		const records = new (class extends InMemoryMeetingRecordRepository {
			async saveConsents(
				...args: Parameters<InMemoryMeetingRecordRepository["saveConsents"]>
			) {
				await super.saveConsents(...args);
				await request(app, "/api/bot/meetings/meeting-result-race/status", {
					method: "PUT",
					...botHeaders("test-bot-token"),
					body: JSON.stringify({ status: "stoppedAndDeleted" }),
				});
			}
		})();
		app = makeApp(
			{
				meetings: [
					statusMeeting("meeting-result-race", "recordingAndTranscribing"),
				],
			},
			{ meetingRecords: records },
		);
		const response = await request(
			app,
			"/api/bot/meetings/meeting-result-race/result",
			{
				method: "PUT",
				...botHeaders("test-bot-token"),
				body: JSON.stringify({
					exitCode: 0,
					admitted: true,
					voiceConsentJsonl: [
						JSON.stringify({
							question: "recording-and-transcription",
							state: { phase: "asking" },
							participant: null,
						}),
						JSON.stringify({
							question: "recording-and-transcription",
							state: { phase: "granted" },
							participant: "external",
							speakerName: "External",
						}),
					].join("\n"),
					meetStreamJsonl: JSON.stringify({
						timestamp: "2026-12-25T20:50:00Z",
						speaker: "External",
						text: "discard",
					}),
				}),
			},
		);
		expect(response.status).toBe(200);
		expect(await json(response)).toEqual({
			status: "stoppedAndDeleted",
			minutesDraft: "skipped",
		});
	});
	it("keeps a failed status when it changes during result processing", async () => {
		const meeting = statusMeeting(
			"meeting-failed-race",
			"recordingAndTranscribing",
		);
		const records = new (class extends InMemoryMeetingRecordRepository {
			async saveConsents(
				...args: Parameters<InMemoryMeetingRecordRepository["saveConsents"]>
			) {
				await super.saveConsents(...args);
				meeting.status = "failed";
			}
		})();
		const app = makeApp({ meetings: [meeting] }, { meetingRecords: records });
		const response = await request(
			app,
			"/api/bot/meetings/meeting-failed-race/result",
			{
				method: "PUT",
				...botHeaders("test-bot-token"),
				body: JSON.stringify({
					exitCode: 0,
					admitted: true,
					voiceConsentJsonl: [
						JSON.stringify({
							question: "recording-and-transcription",
							state: { phase: "asking" },
							participant: null,
						}),
						JSON.stringify({
							question: "recording-and-transcription",
							state: { phase: "granted" },
							participant: "external",
						}),
					].join("\n"),
					meetStreamJsonl: JSON.stringify({
						timestamp: "2026-12-25T20:50:00Z",
						speaker: "External",
						text: "discard",
					}),
				}),
			},
		);
		expect(response.status).toBe(200);
		expect(await json(response)).toEqual({
			status: "failed",
			minutesDraft: "skipped",
		});
		expect(await records.listMinutesRevisions(meeting.id)).toEqual([]);
	});
	it("rejects every bot route for a stopped tenant", async () => {
		const app = makeApp({ tenants: [{ ...tenant, status: "stopped" }] });
		for (const path of [
			"/api/bot/meetings/due?tenantSlug=kakuu&before=2026-12-25T21:00:00Z",
			"/api/bot/meetings/meeting-a6/launch",
		]) {
			const response = await request(app, path, {
				method: path.endsWith("/launch") ? "POST" : "GET",
				headers: { authorization: "Bearer test-bot-token" },
			});
			expect(response.status).toBe(403);
		}
	});
	it("escapes spreadsheet formulas in organization CSV export", async () => {
		const app = makeApp({
			organizations: [
				{
					id: "organization-root",
					tenantId: tenant.id,
					name: '=IMPORTXML("https://evil","//x")',
					parentId: null,
				},
			],
		});
		const { cookie } = await login(app);
		const response = await request(app, "/api/organizations/csv", auth(cookie));
		expect((await response.text()).split("\n")[1]).toMatch(/^'=IMPORTXML/);
	});
	it.each(["icon", "camera"])(
		"refuses a WebP facilitator %s image and accepts PNG",
		async (kind) => {
			const app = makeApp({
				roles: [
					{
						id: "role-owner",
						tenantId: tenant.id,
						name: "Owner",
						fixed: "owner",
						permissions: ["manageFacilitators"],
					},
				],
			});
			const { cookie } = await login(app);
			const webp = await request(
				app,
				`/api/facilitators/facilitator/images/${kind}`,
				{
					method: "PUT",
					headers: { cookie, "content-type": "image/webp" },
					body: new Uint8Array([1, 2, 3]),
				},
			);
			expect(webp.status).toBe(400);
			const png = await request(
				app,
				`/api/facilitators/facilitator/images/${kind}`,
				{
					method: "PUT",
					headers: { cookie, "content-type": "image/png" },
					body: new Uint8Array([1, 2, 3]),
				},
			);
			expect(png.status).toBe(200);
		},
	);
	it("serves uploaded facilitator images with nosniff", async () => {
		const app = makeApp({
			roles: [
				{
					id: "role-owner",
					tenantId: tenant.id,
					name: "Owner",
					fixed: "owner",
					permissions: ["manageFacilitators"],
				},
			],
		});
		const { cookie } = await login(app);
		const upload = await request(
			app,
			"/api/facilitators/facilitator/images/icon",
			{
				method: "PUT",
				headers: { cookie, "content-type": "image/png" },
				body: new Uint8Array([1, 2, 3]),
			},
		);
		expect(upload.status).toBe(200);
		const image = await request(
			app,
			"/api/facilitators/facilitator/images/icon",
			auth(cookie),
		);
		expect(image.headers.get("x-content-type-options")).toBe("nosniff");
	});
	it.each([
		{ contentType: "image/png", status: 200 },
		{ contentType: "image/jpeg", status: 200 },
		{ contentType: "image/webp", status: 400 },
	])(
		"accepts only PNG and JPEG as the camera picture: $contentType -> $status",
		async ({ contentType, status }) => {
			const app = makeApp({
				roles: [
					{
						id: "role-owner",
						tenantId: tenant.id,
						name: "Owner",
						fixed: "owner",
						permissions: ["manageFacilitators"],
					},
				],
			});
			const { cookie } = await login(app);
			const upload = await request(
				app,
				"/api/facilitators/facilitator/images/camera",
				{
					method: "PUT",
					headers: { cookie, "content-type": contentType },
					body: new Uint8Array([1, 2, 3]),
				},
			);
			expect(upload.status).toBe(status);
		},
	);
	it("refuses launch when no external speaker can be identified", async () => {
		const app = makeApp({
			meetings: [
				{
					id: "meeting-no-external",
					tenantId: "tenant-kakuu",
					organizationId: "organization-root",
					calendarEventId: "no-external-event",
					title: "社内会議",
					startsAt: "2026-12-25T20:49:50Z",
					endsAt: "2026-12-25T20:54:50Z",
					meetUrl: "https://meet.google.com/abc-wxyz-def",
					status: "scheduled",
					facilitatorId: "facilitator",
				},
			],
		});
		const response = await request(
			app,
			"/api/bot/meetings/meeting-no-external/launch",
			{
				method: "POST",
				headers: { authorization: "Bearer test-bot-token" },
			},
		);
		expect(response.status).toBe(409);
		expect(await json(response)).toMatchObject({
			error: "external_speaker_unknown",
		});
	});
	it.each([
		["internal", "青山花子"],
		["unknown", null],
	] as const)(
		"rejects recording and transcript consent from %s speakers",
		async (participant, speakerName) => {
			const app = makeApp({
				meetings: [
					{
						id: `meeting-${participant}`,
						tenantId: "tenant-kakuu",
						organizationId: "organization-root",
						calendarEventId: `${participant}-event`,
						title: "架空商事株式会社の会議",
						startsAt: "2026-12-25T20:49:50Z",
						endsAt: "2026-12-25T20:54:50Z",
						meetUrl: "https://meet.google.com/abc-wxyz-def",
						status: "transcribing",
						facilitatorId: "facilitator",
					},
				],
			});
			const response = await request(
				app,
				`/api/bot/meetings/meeting-${participant}/result`,
				{
					method: "PUT",
					...botHeaders("test-bot-token"),
					body: JSON.stringify({
						exitCode: 0,
						admitted: true,
						voiceConsentJsonl: [
							{
								question: "recording-and-transcription",
								state: { phase: "asking", askedAtMs: 1 },
								recordedAtMs: 1,
								participant,
								speakerName,
							},
							{
								question: "recording-and-transcription",
								state: { phase: "granted", decidedAtMs: 2, utterance: "はい" },
								recordedAtMs: 2,
								participant,
								speakerName,
							},
						]
							.map((row) => JSON.stringify(row))
							.join("\n"),
						meetStreamJsonl: JSON.stringify({
							timestamp: "2026-12-25T20:50:00Z",
							speaker: speakerName,
							text: "保存されてはいけない",
						}),
					}),
				},
			);
			expect(response.status).toBe(200);
			expect(await json(response)).toMatchObject({
				status: "consentUnconfirmed",
				minutesDraft: "skipped",
			});
			const detail = await request(
				app,
				`/api/meetings/meeting-${participant}`,
				auth((await login(app)).cookie),
			);
			expect((await json(detail)).transcript).toEqual([]);
		},
	);

	it("does not persist transcript or media after refused-both result", async () => {
		const app = makeApp({
			meetings: [
				{
					id: "meeting-refused-both",
					tenantId: "tenant-kakuu",
					organizationId: "organization-root",
					calendarEventId: "refused-both-event",
					title: "同意なし",
					startsAt: "2026-12-25T20:49:50Z",
					endsAt: "2026-12-25T20:54:50Z",
					meetUrl: "https://meet.google.com/abc-wxyz-def",
					status: "transcribing",
					facilitatorId: "facilitator",
				},
			],
		});
		const response = await request(
			app,
			"/api/bot/meetings/meeting-refused-both/result",
			{
				method: "PUT",
				...botHeaders("test-bot-token"),
				body: JSON.stringify({
					exitCode: 1,
					admitted: true,
					voiceConsentJsonl: JSON.stringify({
						question: "recording-and-transcription",
						state: { phase: "refused", decidedAtMs: 1 },
						recordedAtMs: 1,
						participant: "external",
						speakerName: "Guest",
					}),
					meetStreamJsonl: JSON.stringify({
						timestamp: "2026-12-25T20:50:00Z",
						speaker: "Guest",
						text: "保存されてはいけない",
					}),
				}),
			},
		);
		expect(response.status).toBe(200);
		const detail = await request(
			app,
			"/api/meetings/meeting-refused-both",
			auth((await login(app)).cookie),
		);
		expect((await json(detail)).transcript).toEqual([]);
	});
	it("rejects every bearer value when the bot token is disabled", async () => {
		const app = makeApp({}, { botApiToken: null });
		for (const authorization of [
			undefined,
			"Bearer null",
			"Bearer test-bot-token",
		]) {
			const response = await request(
				app,
				"/api/bot/meetings/due?tenantSlug=kakuu&before=2026-12-25T21:00:00Z",
				{
					headers: authorization ? { authorization } : {},
				},
			);
			expect(response.status).toBe(401);
		}
	});

	it("rejects invalid bot status values and launch from a completed meeting", async () => {
		const app = makeApp();
		const invalid = await request(app, "/api/bot/meetings/meeting-a6/status", {
			method: "PUT",
			...botHeaders("test-bot-token"),
			body: JSON.stringify({ status: "scheduled" }),
		});
		expect(invalid.status).toBe(400);
		const launch = await request(app, "/api/bot/meetings/meeting-a6/launch", {
			method: "POST",
			headers: { authorization: "Bearer test-bot-token" },
		});
		expect(launch.status).toBe(409);
	});

	it("rejects results for meetings that are no longer running", async () => {
		const app = makeApp({
			meetings: [
				{
					id: "meeting-finished",
					tenantId: "tenant-kakuu",
					organizationId: "organization-root",
					calendarEventId: "finished-event",
					title: "終了した会議",
					startsAt: "2026-12-25T20:49:50Z",
					endsAt: "2026-12-25T20:54:50Z",
					meetUrl: "https://meet.google.com/abc-wxyz-def",
					status: "completedTranscriptOnly",
					facilitatorId: "facilitator",
				},
			],
		});
		const response = await request(
			app,
			"/api/bot/meetings/meeting-finished/result",
			{
				method: "PUT",
				...botHeaders("test-bot-token"),
				body: JSON.stringify({
					exitCode: 0,
					admitted: true,
					meetStreamJsonl: JSON.stringify({
						timestamp: "2026-12-25T20:50:00Z",
						speaker: "Guest",
						text: "変更されてはいけない",
					}),
					voiceConsentJsonl: "",
				}),
			},
		);
		expect(response.status).toBe(409);
	});

	it("accepts a result when the bot could not join before consent", async () => {
		const app = makeApp({
			meetings: [
				{
					id: "meeting-not-admitted",
					tenantId: "tenant-kakuu",
					organizationId: "organization-root",
					calendarEventId: "not-admitted-event",
					title: "入室できなかった会議",
					startsAt: "2026-12-25T20:49:50Z",
					endsAt: "2026-12-25T20:54:50Z",
					meetUrl: "https://meet.google.com/abc-wxyz-def",
					status: "waitingAdmission",
					facilitatorId: "facilitator",
				},
			],
		});
		const response = await request(
			app,
			"/api/bot/meetings/meeting-not-admitted/result",
			{
				method: "PUT",
				...botHeaders("test-bot-token"),
				body: JSON.stringify({
					exitCode: 1,
					admitted: false,
					voiceConsentJsonl: null,
					meetStreamJsonl: null,
				}),
			},
		);
		expect(response.status).toBe(200);
		expect(await json(response)).toEqual({
			status: "notAdmitted",
			minutesDraft: "skipped",
		});
	});

	it("accepts an asking-consent failure as notHeld", async () => {
		const app = makeApp({
			meetings: [
				{
					id: "meeting-not-held",
					tenantId: "tenant-kakuu",
					organizationId: "organization-root",
					calendarEventId: "not-held-event",
					title: "開かれなかった会議",
					startsAt: "2026-12-25T20:49:50Z",
					endsAt: "2026-12-25T20:54:50Z",
					meetUrl: "https://meet.google.com/abc-wxyz-def",
					status: "askingConsent",
					facilitatorId: "facilitator",
				},
			],
		});
		const response = await request(
			app,
			"/api/bot/meetings/meeting-not-held/result",
			{
				method: "PUT",
				...botHeaders("test-bot-token"),
				body: JSON.stringify({
					exitCode: 1,
					admitted: true,
					voiceConsentJsonl: "not-json",
					meetStreamJsonl: null,
				}),
			},
		);
		expect(response.status).toBe(200);
		expect(await json(response)).toMatchObject({ status: "notHeld" });
	});

	it("accepts an admitted waiting meeting with no consent log as unconfirmed", async () => {
		const app = makeApp({
			meetings: [
				{
					id: "meeting-admitted-before-consent",
					tenantId: "tenant-kakuu",
					organizationId: "organization-root",
					calendarEventId: "admitted-before-consent-event",
					title: "同意確認前に終了した会議",
					startsAt: "2026-12-25T20:49:50Z",
					endsAt: "2026-12-25T20:54:50Z",
					meetUrl: "https://meet.google.com/abc-wxyz-def",
					status: "waitingAdmission",
					facilitatorId: "facilitator",
				},
			],
		});
		const response = await request(
			app,
			"/api/bot/meetings/meeting-admitted-before-consent/result",
			{
				method: "PUT",
				...botHeaders("test-bot-token"),
				body: JSON.stringify({
					exitCode: 1,
					admitted: true,
					voiceConsentJsonl: null,
					meetStreamJsonl: null,
				}),
			},
		);
		expect(response.status).toBe(200);
		expect(await json(response)).toEqual({
			status: "consentUnconfirmed",
			minutesDraft: "skipped",
		});
	});

	it("rejects an invitation with a missing required field", async () => {
		const app = makeApp();
		const response = await request(app, "/api/bot/invitations/event", {
			method: "PUT",
			...botHeaders("test-bot-token"),
			body: JSON.stringify({
				tenantSlug: "kakuu",
				title: "社内の試験の会議",
				startsAt: "2026-12-25T20:49:50Z",
				endsAt: "2026-12-25T20:54:50Z",
				meetUrl: "https://meet.google.com/abc-wxyz-def",
				organizerEmail: "aoyama.hanako@platform.example",
				attendees: [],
			}),
		});
		expect(response.status).toBe(400);
	});

	it("refuses media uploads unless recording consent is currently permitted", async () => {
		const app = makeApp({
			meetings: [
				{
					id: "meeting-upload",
					tenantId: "tenant-kakuu",
					organizationId: "organization-root",
					calendarEventId: "upload-event",
					title: "社内の試験の会議",
					startsAt: "2026-12-25T20:49:50Z",
					endsAt: "2026-12-25T20:54:50Z",
					meetUrl: "https://meet.google.com/abc-wxyz-def",
					status: "refused",
					facilitatorId: "facilitator",
				},
			],
		});
		const recording = await request(
			app,
			"/api/bot/meetings/meeting-upload/recording",
			{
				method: "PUT",
				headers: {
					authorization: "Bearer test-bot-token",
					"content-type": "video/mp4",
				},
				body: new Uint8Array([1, 2, 3]),
			},
		);
		const thumbnail = await request(
			app,
			"/api/bot/meetings/meeting-upload/thumbnail",
			{
				method: "PUT",
				headers: {
					authorization: "Bearer test-bot-token",
					"content-type": "image/jpeg",
				},
				body: new Uint8Array([4, 5]),
			},
		);
		expect(recording.status).toBe(404);
		expect(thumbnail.status).toBe(409);
	});

	it("accepts recording and thumbnail uploads while recording is permitted", async () => {
		const app = makeApp({
			meetings: [
				{
					id: "meeting-upload-permitted",
					tenantId: "tenant-kakuu",
					organizationId: "organization-root",
					calendarEventId: "upload-permitted-event",
					title: "社内の試験の会議",
					startsAt: "2026-12-25T20:49:50Z",
					endsAt: "2026-12-25T20:54:50Z",
					meetUrl: "https://meet.google.com/abc-wxyz-def",
					status: "recordingAndTranscribing",
					facilitatorId: "facilitator",
				},
			],
		});
		const recording = await request(
			app,
			"/api/bot/meetings/meeting-upload-permitted/recording",
			{
				method: "PUT",
				headers: {
					authorization: "Bearer test-bot-token",
					"content-type": "video/mp4",
				},
				body: new Uint8Array([1, 2, 3]),
			},
		);
		const thumbnail = await request(
			app,
			"/api/bot/meetings/meeting-upload-permitted/thumbnail",
			{
				method: "PUT",
				headers: {
					authorization: "Bearer test-bot-token",
					"content-type": "image/jpeg",
				},
				body: new Uint8Array([4, 5]),
			},
		);
		expect(recording.status).toBe(404);
		expect(thumbnail.status).toBe(200);
	});
});

describe("bot camera image contract", () => {
	const imageBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 9, 8]);
	const storedImages = (
		objects: Record<string, { bytes: Uint8Array; contentType: string }>,
	) =>
		({
			put: async () => ({ sizeBytes: 0 }),
			get: async (key: string) => {
				const object = objects[key];
				return object
					? {
							body: new Response(object.bytes).body as ReadableStream,
							contentType: object.contentType,
							sizeBytes: object.bytes.byteLength,
						}
					: null;
			},
			delete: async () => undefined,
		}) as unknown as ObjectStorage;
	const cameraFacilitator = (overrides: Record<string, unknown>) => ({
		id: "facilitator",
		tenantId: tenant.id,
		name: "ファシリテーションボット",
		purpose: "進行と議事録",
		inviteEmail: "sales@facilitator.kakuu.example",
		voice: "marin",
		isDefault: true,
		iconKey: null,
		cameraImageKey: "facilitators/facilitator/camera",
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
		...overrides,
	});
	const botGet = (app: ReturnType<typeof makeApp>, meetingId: string) =>
		request(app, `/api/bot/meetings/${meetingId}/camera-image`, {
			headers: { authorization: "Bearer test-bot-token" },
		});

	it("serves the camera image of the meeting's facilitator to the bot", async () => {
		const app = makeApp(
			{ facilitators: [cameraFacilitator({})] },
			{
				objectStorage: storedImages({
					"facilitators/facilitator/camera": {
						bytes: imageBytes,
						contentType: "image/png",
					},
				}),
			},
		);
		const response = await botGet(app, "meeting-a6");
		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toBe("image/png");
		expect(new Uint8Array(await response.arrayBuffer())).toEqual(imageBytes);
	});

	it("returns 404 when the facilitator has no camera image", async () => {
		const app = makeApp(
			{ facilitators: [cameraFacilitator({ cameraImageKey: null })] },
			{ objectStorage: storedImages({}) },
		);
		expect((await botGet(app, "meeting-a6")).status).toBe(404);
	});

	it("returns 404 when the facilitator belongs to another tenant", async () => {
		const app = makeApp(
			{ facilitators: [cameraFacilitator({ tenantId: "tenant-other" })] },
			{
				objectStorage: storedImages({
					"facilitators/facilitator/camera": {
						bytes: imageBytes,
						contentType: "image/png",
					},
				}),
			},
		);
		expect((await botGet(app, "meeting-a6")).status).toBe(404);
	});

	it("rejects the request without the bot token", async () => {
		const app = makeApp({ facilitators: [cameraFacilitator({})] });
		const response = await request(
			app,
			"/api/bot/meetings/meeting-a6/camera-image",
			{},
		);
		expect(response.status).toBe(401);
	});

	describe("camera image unavailable report", () => {
		const reportUnavailable = (
			app: ReturnType<typeof makeApp>,
			body: unknown,
			meetingId = "meeting-a6",
		) =>
			request(app, `/api/bot/meetings/${meetingId}/camera-image-unavailable`, {
				method: "PUT",
				headers: {
					authorization: "Bearer test-bot-token",
					"content-type": "application/json",
				},
				body: JSON.stringify(body),
			});

		it.each(["fetchFailed", "unsupportedFormat"])(
			"accepts the %s reason and records it on the meeting",
			async (reason) => {
				const app = makeApp({ facilitators: [cameraFacilitator({})] });
				const response = await reportUnavailable(app, { reason });
				expect(response.status).toBe(200);
				expect(await response.json()).toEqual({
					cameraImageUnavailableReason: reason,
				});
			},
		);

		it.each([
			{ name: "an unknown code", body: { reason: "socket hang up" } },
			{ name: "a missing reason", body: {} },
		])("rejects $name with 400", async ({ body }) => {
			const app = makeApp({ facilitators: [cameraFacilitator({})] });
			expect((await reportUnavailable(app, body)).status).toBe(400);
		});

		it("returns 404 for a meeting that does not exist", async () => {
			const app = makeApp({ facilitators: [cameraFacilitator({})] });
			const response = await reportUnavailable(
				app,
				{ reason: "fetchFailed" },
				"meeting-missing",
			);
			expect(response.status).toBe(404);
		});

		it("rejects the request without the bot token", async () => {
			const app = makeApp({ facilitators: [cameraFacilitator({})] });
			const response = await request(
				app,
				"/api/bot/meetings/meeting-a6/camera-image-unavailable",
				{ method: "PUT", body: JSON.stringify({ reason: "fetchFailed" }) },
			);
			expect(response.status).toBe(401);
		});
	});
});

describe("meeting detail camera picture reason", () => {
	it.each(["fetchFailed", "unsupportedFormat"])(
		"returns the recorded %s reason on the meeting detail",
		async (reason) => {
			const app = makeApp();
			const { cookie } = await login(app);
			const report = await request(
				app,
				"/api/bot/meetings/meeting-a6/camera-image-unavailable",
				{
					method: "PUT",
					headers: {
						authorization: "Bearer test-bot-token",
						"content-type": "application/json",
					},
					body: JSON.stringify({ reason }),
				},
			);
			expect(report.status).toBe(200);
			const detail = await json(
				await request(app, "/api/meetings/meeting-a6", auth(cookie)),
			);
			expect(detail.cameraImageUnavailableReason).toBe(reason);
		},
	);
});

describe("meeting detail bot failure reason", () => {
	const cappedMeeting = {
		id: "meeting-capped",
		tenantId: tenant.id,
		organizationId: root.id,
		calendarEventId: "meeting-capped-event",
		title: "上限の会議",
		startsAt: "2026-12-25T20:49:50Z",
		endsAt: "2026-12-25T20:54:50Z",
		meetUrl: "https://meet.google.com/abc-wxyz-def",
		status: "failed",
		facilitatorId: "facilitator",
		botFailureReason: "includedMeetingMinutesReached",
	};
	const roleWith = (id: string, permissions: string[]) =>
		({
			id,
			tenantId: tenant.id,
			name: id,
			fixed: null,
			permissions,
		}) as unknown as ContractRole;
	const grantTo = (roleId: string) => [
		{
			userId: aoyama.id,
			roleId,
			organizations: [{ organizationId: root.id, includeChildren: true }],
		},
	];
	const withoutBilling = roleWith("role-viewer", ["viewMeetingRecords"]);
	const withBilling = roleWith("role-billing", [
		"viewMeetingRecords",
		"manageContract",
	]);

	it.each([
		{
			label: "a user without the billing permission",
			role: withoutBilling,
		},
		{
			label: "a user with the billing permission",
			role: withBilling,
		},
	])("returns the cap reason to $label", async ({ role }) => {
		const app = makeApp({
			meetings: [cappedMeeting],
			roles: [role],
			grants: grantTo(role.id),
		} as Parameters<typeof makeApp>[0]);
		const { cookie } = await login(app);
		const detail = await json(
			await request(app, "/api/meetings/meeting-capped", auth(cookie)),
		);
		expect(detail.botFailureReason).toBe("includedMeetingMinutesReached");
	});

	it("leaves the detail response unchanged for a meeting without a failure reason", async () => {
		const app = makeApp({
			meetings: [
				{ ...cappedMeeting, status: "scheduled", botFailureReason: undefined },
			],
		} as Parameters<typeof makeApp>[0]);
		const { cookie } = await login(app);
		const detail = await json(
			await request(app, "/api/meetings/meeting-capped", auth(cookie)),
		);
		expect(detail).not.toHaveProperty("botFailureReason");
	});
});
