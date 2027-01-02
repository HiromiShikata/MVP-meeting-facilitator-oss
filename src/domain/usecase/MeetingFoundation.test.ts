import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { MeetingStatus } from "../entity/MeetingStatus";
import { FacilitatorDefaultLinesCreate } from "./FacilitatorDefaultLinesCreate";
import { FacilitatorLineReadingApply } from "./FacilitatorLineReadingApply";
import { MeetingCaptionLinesParse } from "./MeetingCaptionLinesParse";
import { MeetingBotLaunchBuild } from "./MeetingBotLaunchBuild";
import { MeetingResultStatusResolve } from "./MeetingResultStatusResolve";
import { MeetingVoiceConsentParse } from "./MeetingVoiceConsentParse";
import { MeetingInvitationReceive } from "./MeetingInvitationReceive";

const log = (name: string) =>
	readFileSync(
		resolve(process.cwd(), "src/domain/usecase/testing/fixtures", name),
		"utf8",
	);

const statuses: Array<{
	input: Parameters<typeof MeetingResultStatusResolve>[0];
	expected: MeetingStatus;
}> = [
	{
		input: {
			exitCode: 0,
			admitted: true,
			consents: [{ target: "recordingAndTranscription", judgement: "granted" }],
			transcriptReceived: false,
			recordingReceived: false,
		},
		expected: "stoppedAndDeleted",
	},
	{
		input: {
			exitCode: 0,
			admitted: true,
			consents: [{ target: "recordingAndTranscription", judgement: "granted" }],
			transcriptReceived: true,
			recordingReceived: true,
		},
		expected: "completedRecordingAndTranscript",
	},
	{
		input: {
			exitCode: 0,
			admitted: true,
			consents: [{ target: "transcription", judgement: "granted" }],
			transcriptReceived: true,
			recordingReceived: false,
		},
		expected: "completedTranscriptOnly",
	},
	{
		input: {
			exitCode: 1,
			admitted: true,
			consents: [{ target: "recordingAndTranscription", judgement: "refused" }],
			transcriptReceived: false,
			recordingReceived: false,
		},
		expected: "refused",
	},
	{
		input: {
			exitCode: 1,
			admitted: true,
			consents: [{ target: "recordingAndTranscription", judgement: "unknown" }],
			transcriptReceived: false,
			recordingReceived: false,
		},
		expected: "consentUnconfirmed",
	},
	{
		input: {
			exitCode: 1,
			admitted: true,
			consents: [],
			transcriptReceived: false,
			recordingReceived: false,
		},
		expected: "notHeld",
	},
	{
		input: {
			exitCode: 1,
			admitted: false,
			consents: [],
			transcriptReceived: false,
			recordingReceived: false,
		},
		expected: "notAdmitted",
	},
];

describe("meeting foundation domain contract", () => {
	it("purges only recordings, transcripts and minutes older than tenant retention", async () => {
		const { MeetingRetentionPurge } = await import(`./MeetingRetentionPurge`);
		const deleted: string[] = [];
		const deps = {
			meetings: {
				listByTenant: async () => [
					{ id: "old", tenantId: "tenant", startsAt: "2026-01-01T00:00:00Z" },
					{ id: "new", tenantId: "tenant", startsAt: "2026-12-20T00:00:00Z" },
				],
			},
			tenants: { findById: async () => ({ id: "tenant", retentionDays: 30 }) },
			meetingRecords: {
				deleteTranscriptAndMinutes: async (id: string) =>
					deleted.push(`records:${id}`),
				findRecording: async (id: string) =>
					id === "old"
						? { objectKey: "old.mp4", thumbnailKey: "old.jpg" }
						: null,
				deleteRecording: async (id: string) => deleted.push(`recording:${id}`),
				findRecordingUpload: async () => null,
				deleteRecordingUpload: async () => undefined,
			},
			objectStorage: {
				delete: async (key: string) => deleted.push(`object:${key}`),
			},
		};
		const result = await new MeetingRetentionPurge(deps as never).run(
			new Date("2026-12-27T00:00:00Z"),
		);
		expect(result).toEqual({ deletedMeetingIds: ["old"] });
		expect(deleted).toEqual([
			"object:old.mp4",
			"object:old.jpg",
			"recording:old",
			"records:old",
		]);
	});
	it("retention purge aborts and removes a pending recording upload and its object", async () => {
		const { MeetingRetentionPurge } = await import(`./MeetingRetentionPurge`);
		const deleted: string[] = [];
		const deps = {
			meetings: {
				listByTenant: async () => [
					{
						id: "old-upload",
						tenantId: "tenant",
						startsAt: "2026-01-01T00:00:00Z",
					},
				],
			},
			tenants: { findById: async () => ({ id: "tenant", retentionDays: 30 }) },
			meetingRecords: {
				findRecording: async () => null,
				findRecordingUpload: async () => ({
					meetingId: "old-upload",
					uploadId: "upload-1",
					objectKey: "meetings/old-upload/recording.mp4",
					sizeBytes: 3,
					completed: false,
				}),
				deleteRecordingUpload: async (id: string) => deleted.push(`row:${id}`),
				deleteTranscriptAndMinutes: async () => undefined,
			},
			objectStorage: {
				abortMultipartUpload: async (_key: string, id: string) =>
					deleted.push(`abort:${id}`),
				delete: async (key: string) => deleted.push(`object:${key}`),
			},
		};
		await new MeetingRetentionPurge(deps as never).run(
			new Date("2026-12-27T00:00:00Z"),
		);
		expect(deleted).toEqual([
			"abort:upload-1",
			"row:old-upload",
			"object:meetings/old-upload/recording.mp4",
		]);
	});

	it("result without recording permission aborts and removes a pending upload and its object", async () => {
		const { MeetingResultReceive } = await import(`./MeetingResultReceive`);
		const deleted: string[] = [];
		const meeting = {
			id: "result-upload",
			tenantId: "tenant",
			organizationId: "organization",
			calendarEventId: "event",
			title: "Meeting",
			startsAt: "2026-12-25T20:00:00Z",
			endsAt: "2026-12-25T21:00:00Z",
			meetUrl: "https://meet.google.com/test",
			status: "recordingAndTranscribing",
			facilitatorId: null,
		} as never;
		const deps = {
			meetings: {
				save: async () => undefined,
				saveLiveStatus: async () => "saved" as const,
				findById: async () => meeting,
			},
			meetingRecords: {
				findRecording: async () => null,
				findRecordingUpload: async () => ({
					meetingId: "result-upload",
					uploadId: "upload-1",
					objectKey: "meetings/result-upload/recording.mp4",
					sizeBytes: 3,
					completed: false,
				}),
				deleteRecordingUpload: async (id: string) => deleted.push(`row:${id}`),
				saveConsents: async () => undefined,
				replaceTranscript: async () => undefined,
				listMinutesRevisions: async () => [],
			},
			objectStorage: {
				abortMultipartUpload: async (_key: string, id: string) =>
					deleted.push(`abort:${id}`),
				delete: async (key: string) => deleted.push(`object:${key}`),
			},
			minutesDraftGenerator: {
				generate: async () => ({
					summary: [],
					decisions: [],
					openItems: [],
					nextActions: [],
				}),
			},
			clock: { nowIso: () => "2026-12-25T00:00:00Z" },
		};
		await MeetingResultReceive(deps as never, {
			meeting,
			consents: [],
			transcript: [],
			exitCode: 1,
			admitted: false,
			recordingReceived: false,
			durationSeconds: null,
		});
		expect(deleted).toEqual([
			"abort:upload-1",
			"row:result-upload",
			"object:meetings/result-upload/recording.mp4",
		]);
	});
	it("returns no captions for empty JSONL and drops twins in either order", () => {
		expect(MeetingCaptionLinesParse("")).toEqual([]);
		const rows = [
			{
				timestamp: "2026-12-25T20:51:18.000Z",
				speaker: null,
				text: "はい",
			},
			{
				timestamp: "2026-12-25T20:51:19.000Z",
				speaker: "Misaki Shiraishi",
				text: "はい",
			},
		]
			.map((row) => JSON.stringify(row))
			.join("\n");
		expect(MeetingCaptionLinesParse(rows)).toEqual([
			{
				spokenAt: "2026-12-25T20:51:19.000Z",
				speaker: "Misaki Shiraishi",
				text: "はい",
			},
		]);
	});
	it("collapses progressive captions when a later line contains the earlier line", () => {
		const rows = [
			{
				timestamp: "2026-12-25T20:51:18.000Z",
				speaker: "Guest",
				text: "こんにちは",
			},
			{
				timestamp: "2026-12-25T20:51:19.000Z",
				speaker: "Guest",
				text: "こんにちは、今日は",
			},
		]
			.map((row) => JSON.stringify(row))
			.join("\n");
		expect(MeetingCaptionLinesParse(rows)).toEqual([
			{
				spokenAt: "2026-12-25T20:51:19.000Z",
				speaker: "Guest",
				text: "こんにちは、今日は",
			},
		]);
	});
	it("uses UTC instants and refreshes an unstarted notJoining meeting", async () => {
		const result = await MeetingInvitationReceive({
			rootOrganizationId: "root-org",
			tenantSlug: "kakuu",
			calendarEventId: "event",
			title: "更新後",
			startsAt: "2026-12-26T09:00:00+09:00",
			endsAt: "2026-12-26T10:00:00+09:00",
			meetUrl: "https://meet.google.com/test",
			organizerEmail: "unknown@example.com",
			attendees: [{ email: "meeting@kakuu.example", displayName: null }],
			botAddress: "meeting@kakuu.example",
			cancelled: false,
			existingMeeting: {
				id: "meeting",
				tenantId: "tenant",
				organizationId: "old-root",
				calendarEventId: "event",
				title: "旧",
				startsAt: "2026-12-25T00:00:00Z",
				endsAt: "2026-12-25T01:00:00Z",
				meetUrl: "https://meet.google.com/old",
				status: "notJoining",
				facilitatorId: null,
			},
			tenant: { id: "tenant", mailDomain: "kakuu.example" },
			users: [],
			defaultFacilitatorId: "sales",
		});
		expect(result.meeting).toMatchObject({
			startsAt: "2026-12-26T00:00:00.000Z",
			endsAt: "2026-12-26T01:00:00.000Z",
			organizationId: "root-org",
			status: "scheduled",
		});
	});
	it("lets a refusal or stop override an earlier external grant", () => {
		const rows = [
			{
				question: "recording-and-transcription",
				state: { phase: "asking", askedAtMs: 1000 },
				participant: "external",
				speakerName: "Guest",
			},
			{
				question: "recording-and-transcription",
				state: { phase: "granted", decidedAtMs: 2000, utterance: "はい" },
				participant: "external",
				speakerName: "Guest",
			},
			{
				question: "recording-and-transcription",
				state: { phase: "refused", decidedAtMs: 3000, utterance: "止めて" },
				participant: "external",
				speakerName: "Guest",
			},
		]
			.map((row) => JSON.stringify(row))
			.join("\n");
		expect(MeetingVoiceConsentParse(rows)[0]?.answer?.judgement).toBe(
			"refused",
		);
	});
	it("grants consent only to a listed external speaker and recognises an explicit stop", () => {
		const rows = [
			{
				question: "recording-and-transcription",
				state: { phase: "asking", askedAtMs: 1000 },
				participant: "external",
				speakerName: "Guest",
			},
			{
				question: "recording-and-transcription",
				state: { phase: "granted", decidedAtMs: 2000, utterance: "はい" },
				participant: "external",
				speakerName: "Unknown",
			},
			{
				event: "stop",
				question: "recording-and-transcription",
				state: { phase: "refused", decidedAtMs: 3000, utterance: "停止" },
				participant: "external",
				speakerName: "Guest",
			},
		]
			.map((row) => JSON.stringify(row))
			.join("\n");
		expect(MeetingVoiceConsentParse(rows)[0]?.answer?.judgement).toBe(
			"refused",
		);
	});

	it("maps an empty consent utterance to null text", () => {
		const jsonl = [
			{
				question: "recording-and-transcription",
				state: { phase: "asking", askedAtMs: 1000 },
				recordedAtMs: 1000,
				participant: "external",
				speakerName: "Misaki Shiraishi",
			},
			{
				question: "recording-and-transcription",
				state: { phase: "refused", decidedAtMs: 2000, utterance: "   " },
				recordedAtMs: 2000,
				participant: "external",
				speakerName: "Misaki Shiraishi",
			},
		]
			.map((row) => JSON.stringify(row))
			.join("\n");
		expect(MeetingVoiceConsentParse(jsonl)[0]?.answer?.text).toBeNull();
	});

	it.each(statuses)(
		"resolves result status to $expected",
		({ input, expected }) => {
			expect(MeetingResultStatusResolve(input)).toBe(expected);
		},
	);

	it("parses the A6 and B1 voice consent logs", () => {
		const a6 = MeetingVoiceConsentParse(log("consent-meeting-log-A6.txt"));
		const b1 = MeetingVoiceConsentParse(log("consent-meeting-log-B1.txt"));
		expect(a6).toEqual([
			expect.objectContaining({
				target: "recordingAndTranscription",
				request: expect.objectContaining({
					askedAt: "2026-12-25T20:50:56.736Z",
					text: "議事録の作成のために録画と文字起こしを行って良いでしょうか？",
				}),
				answer: expect.objectContaining({
					judgement: "granted",
					text: "はい、大丈夫です",
				}),
			}),
		]);
		expect(b1.map((item) => item.answer?.judgement)).toEqual([
			"refused",
			"granted",
		]);
	});

	it("drops caption twin rows while retaining distinct captions", () => {
		const jsonl = log("consent-meeting-log-twin-caption-rows-A4.txt");
		expect(MeetingCaptionLinesParse(jsonl)).toEqual([
			{
				spokenAt: "2026-12-25T20:38:22.984Z",
				speaker: "Misaki Shiraishi",
				text: "はい、録画と文字。",
			},
			{
				spokenAt: "2026-12-25T20:38:23.384Z",
				speaker: "Misaki Shiraishi",
				text: "はい、録画と文字起こし。",
			},
			{
				spokenAt: "2026-12-25T20:38:23.787Z",
				speaker: "Misaki Shiraishi",
				text: "はい、録画と文字起こしをして大丈夫？",
			},
			{
				spokenAt: "2026-12-25T20:38:24.986Z",
				speaker: "Misaki Shiraishi",
				text: "はい、録画と文字起こしをして大丈夫です。",
			},
			{
				spokenAt: "2026-12-25T20:38:40.194Z",
				speaker: "Misaki Shiraishi",
				text: "資料は後ほど共有しますので、皆さんで。",
			},
			{
				spokenAt: "2026-12-25T20:38:40.595Z",
				speaker: "Misaki Shiraishi",
				text: "資料は後ほど共有しますので、皆さんで確認。",
			},
			{
				spokenAt: "2026-12-25T20:38:40.996Z",
				speaker: "Misaki Shiraishi",
				text: "資料は後ほど共有しますので、皆さんで確認して。",
			},
			{
				spokenAt: "2026-12-25T20:38:42.201Z",
				speaker: "Misaki Shiraishi",
				text: "資料は後ほど 共有しますので、皆さんで確認しておいてください。",
			},
			{
				spokenAt: "2026-12-25T20:51:16.356Z",
				speaker: null,
				text: "こんにちは。本日の進行を担当します 白石です。議事録の作成のために、録画と文字起こし を行ってよいでしょうか？ あ、白石さん 所属とお名前をもう一度お願いできますか？はい、書く 商事株式会社の白石美咲です。",
			},
			{
				spokenAt: "2026-12-25T20:51:18.358Z",
				speaker: "Misaki Shiraishi",
				text: "はい。",
			},
			{
				spokenAt: "2026-12-25T20:51:18.758Z",
				speaker: "Misaki Shiraishi",
				text: "はい、大丈夫。",
			},
			{
				spokenAt: "2026-12-25T20:51:19.158Z",
				speaker: null,
				text: "Misaki Shiraishi",
			},
			{
				spokenAt: "2026-12-25T20:51:19.958Z",
				speaker: "Misaki Shiraishi",
				text: "はい、大丈夫です。",
			},
		]);
	});

	it("creates the fourteen design lines without readings and applies a given reading", () => {
		const lines = FacilitatorDefaultLinesCreate("架空商事株式会社", "白石美咲");
		expect(lines).toHaveLength(14);
		expect(lines.every((line) => line.reading === null)).toBe(true);
		expect(lines.map((line) => line.sceneKey)).toEqual([
			"selfIntroduction",
			"consentBoth",
			"consentTranscriptOnly",
			"grantedBoth",
			"grantedTranscriptOnly",
			"refusedBoth",
			"notHeard",
			"stopRequested",
			"askedIfRobot",
			"joinedLate",
			"agendaConfirmation",
			"timeRemaining",
			"wrapUp",
			"closing",
		]);
		expect(
			FacilitatorLineReadingApply({
				sceneKey: "selfIntroduction",
				text: "こんにちは、架空商事株式会社です。",
				reading: { term: "架空商事", yomi: "かくうしょうじ" },
			}),
		).toBe("こんにちは、かくうしょうじ株式会社です。");
		expect(lines.map((line) => line.text)).toEqual([
			"こんにちは、架空商事株式会社の白石美咲です。",
			"議事録の作成のために録画と文字起こしを行って良いでしょうか？",
			"では文字起こしはよろしいでしょうか？",
			"ありがとうございます。では開始させていただきます。",
			"ありがとうございます。では文字起こしだけ開始させていただきます。",
			"承知いたしました。録画も文字起こしもいたしません。それでは失礼いたします。",
			"すみません、もう一度お伺いしてもよろしいでしょうか？",
			"承知いたしました。録画と文字起こしを止めて、これまでの記録も削除いたします。",
			"はい、ロボットです。",
			"途中から失礼いたします。この会議は議事録の作成のために録画と文字起こしを行っています。よろしいでしょうか？",
			"本日の進め方を確認させてください。最初に議題を確認し、終了の5分前からまとめに入ります。",
			"残り10分です。",
			"そろそろお時間なのでまとめに入りたいのですが、よろしいでしょうか？",
			"本日はありがとうございました。これで失礼いたします。",
		]);
	});

	it("keeps facilitator, organization and participant names in the launch payload", () => {
		const result = MeetingBotLaunchBuild({
			account: "kakuu-bot",
			meeting: {
				id: "meeting-a6",
				tenantId: "tenant",
				organizationId: "org",
				calendarEventId: "event",
				title: "社内の試験の会議",
				startsAt: "2026-12-25T20:49:50Z",
				endsAt: "2026-12-25T20:54:50Z",
				meetUrl: "https://meet.google.com/abc-wxyz-def",
				status: "scheduled",
				facilitatorId: "facilitator",
			},
			facilitator: {
				id: "facilitator",
				tenantId: "tenant",
				name: "白石美咲",
				purpose: "進行",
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
			tenant: {
				id: "tenant",
				slug: "kakuu",
				companyName: "架空商事株式会社",
				mailDomain: "kakuu.example",
				retentionDays: null,
				status: "active",
			},
			users: [
				{
					id: "user",
					tenantId: "tenant",
					name: "青山花子",
					email: "aoyama.hanako@platform.example",
					organizationId: "org",
					status: "active",
					passwordHash: "hash",
				},
			],
			participants: [
				{
					meetingId: "meeting-a6",
					name: "Misaki Shiraishi",
					email: "misaki@example.com",
					side: "external",
				},
			],
		});
		expect(result).toMatchObject({
			meetUrl: "https://meet.google.com/abc-wxyz-def",
			account: "kakuu-bot",
			hardStopAt: "2026-12-25T21:24:50.000Z",
			internalSpeakerNames: ["あなた", "白石美咲", "青山花子", "aoyama hanako"],
			externalSpeakerNames: ["Misaki Shiraishi"],
		});
	});

	it("keeps email addresses out of external speaker names", () => {
		const result = MeetingBotLaunchBuild({
			account: "kakuu-bot",
			meeting: {
				id: "meeting-external-email",
				tenantId: "tenant",
				organizationId: "org",
				calendarEventId: "event",
				title: "会議",
				startsAt: "2026-12-25T20:49:50Z",
				endsAt: "2026-12-25T20:54:50Z",
				meetUrl: "https://meet.google.com/abc-wxyz-def",
				status: "scheduled",
				facilitatorId: "facilitator",
			},
			facilitator: {
				id: "facilitator",
				tenantId: "tenant",
				name: "進行役",
				purpose: "進行",
				inviteEmail: "facilitator@example.com",
				voice: "marin",
				isDefault: true,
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
				joinCondition: "always",
				joinTiming: "atStart",
				consentCriterion: "oneExternalParticipant",
			},
			tenant: {
				id: "tenant",
				slug: "tenant",
				companyName: "会社",
				mailDomain: "example.com",
				retentionDays: null,
				status: "active",
			},
			users: [],
			participants: [
				{
					meetingId: "meeting-external-email",
					name: "guest@example.net",
					email: "guest@example.net",
					side: "external",
				},
			],
		});
		expect(result.externalSpeakerNames).toEqual([]);
	});

	it("includes the complete facilitator configuration in the launch response", () => {
		const result = MeetingBotLaunchBuild({
			account: "kakuu-bot",
			meeting: {
				id: "meeting-config",
				tenantId: "tenant",
				organizationId: "org",
				calendarEventId: "event",
				title: "会議",
				startsAt: "2026-12-25T20:49:50Z",
				endsAt: "2026-12-25T20:54:50Z",
				meetUrl: "https://meet.google.com/abc-wxyz-def",
				status: "scheduled",
				facilitatorId: "facilitator",
			},
			facilitator: {
				id: "facilitator",
				tenantId: "tenant",
				name: "進行役",
				purpose: "進行",
				inviteEmail: "facilitator@example.com",
				voice: "marin",
				isDefault: true,
				iconKey: "icon",
				cameraImageKey: "camera",
				lines: [{ sceneKey: "selfIntroduction", text: "挨拶", reading: null }],
				facilitation: {
					opening: "開始",
					agendaHandOff: "議題",
					timeKeeping: "残り時間",
					closing: "終了",
					free: "自由",
				},
				joinCondition: "always",
				joinTiming: "atStart",
				consentCriterion: "oneExternalParticipant",
			},
			tenant: {
				id: "tenant",
				slug: "tenant",
				companyName: "会社",
				mailDomain: "example.com",
				retentionDays: null,
				status: "active",
			},
			users: [],
			participants: [],
		});
		expect(result.facilitatorConfig).toMatchObject({
			voice: "marin",
			cameraImageKey: "camera",
			iconKey: "icon",
			lines: expect.any(Array),
			joinTiming: "atStart",
			consentCriterion: "oneExternalParticipant",
		});
	});

	it("does not hand empty attendee names or empty optional text to the bot", () => {
		const result = MeetingBotLaunchBuild({
			account: "kakuu-bot",
			meeting: {
				id: "meeting-a5",
				tenantId: "tenant",
				organizationId: "org",
				calendarEventId: "event",
				title: "会議",
				startsAt: "2026-12-25T20:49:50Z",
				endsAt: "2026-12-25T20:54:50Z",
				meetUrl: "https://meet.google.com/abc-wxyz-def",
				status: "scheduled",
				facilitatorId: "facilitator",
			},
			facilitator: {
				id: "facilitator",
				tenantId: "tenant",
				name: "進行役",
				purpose: "進行",
				inviteEmail: "facilitator@example.com",
				voice: "marin",
				isDefault: true,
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
				joinCondition: "always",
				joinTiming: "atStart",
				consentCriterion: "oneExternalParticipant",
			},
			tenant: {
				id: "tenant",
				slug: "tenant",
				companyName: "会社",
				mailDomain: "example.com",
				retentionDays: null,
				status: "active",
			},
			users: [],
			participants: [
				{
					meetingId: "meeting-a5",
					name: "",
					email: "guest@example.net",
					side: "external",
				},
			],
		});
		expect(result.externalSpeakerNames).toEqual([]);
		expect(result.internalSpeakerNames).toEqual(["あなた", "進行役"]);
		expect(result.facilitatorConfig).not.toHaveProperty("greetingText");
		expect(result.facilitatorConfig).not.toHaveProperty("closingText");
	});

	it("omits blank names from every speaker list", () => {
		const result = MeetingBotLaunchBuild({
			account: "kakuu-bot",
			meeting: {
				id: "meeting-blank-speakers",
				tenantId: "tenant",
				organizationId: "org",
				calendarEventId: "event",
				title: "会議",
				startsAt: "2026-12-25T20:49:50Z",
				endsAt: "2026-12-25T20:54:50Z",
				meetUrl: "https://meet.google.com/abc-wxyz-def",
				status: "scheduled",
				facilitatorId: "facilitator",
			},
			facilitator: {
				id: "facilitator",
				tenantId: "tenant",
				name: "",
				purpose: "進行",
				inviteEmail: "facilitator@example.com",
				voice: "marin",
				isDefault: true,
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
				joinCondition: "always",
				joinTiming: "atStart",
				consentCriterion: "oneExternalParticipant",
			},
			tenant: {
				id: "tenant",
				slug: "tenant",
				companyName: "会社",
				mailDomain: "example.com",
				retentionDays: null,
				status: "active",
			},
			users: [
				{
					id: "blank-user",
					tenantId: "tenant",
					name: "",
					email: "blank@example.com",
					organizationId: "org",
					status: "active",
					passwordHash: "hash",
				},
			],
			participants: [
				{
					meetingId: "meeting-blank-speakers",
					name: "",
					email: "blank@example.net",
					side: "internal",
				},
			],
		});
		expect(result.internalSpeakerNames).toEqual(["あなた"]);
		expect(result.externalSpeakerNames).toEqual([]);
	});

	it("does not replace a meeting that already passed scheduled status", async () => {
		const existing = {
			id: "meeting",
			tenantId: "tenant",
			organizationId: "org",
			calendarEventId: "event",
			title: "旧題",
			startsAt: "2026-12-25T20:00:00Z",
			endsAt: "2026-12-25T21:00:00Z",
			meetUrl: "https://meet.google.com/old",
			status: "waitingAdmission" as const,
			facilitatorId: "facilitator",
		};
		const result = await MeetingInvitationReceive({
			rootOrganizationId: "root-org",
			tenantSlug: "kakuu",
			calendarEventId: "event",
			title: "新題",
			startsAt: existing.startsAt,
			endsAt: existing.endsAt,
			meetUrl: "https://meet.google.com/new",
			organizerEmail: "aoyama.hanako@platform.example",
			attendees: [{ email: "meeting@kakuu.example", displayName: null }],
			botAddress: "meeting@kakuu.example",
			cancelled: false,
			existingMeeting: existing,
		});
		expect(result.meeting.status).toBe("waitingAdmission");
		expect(result.meeting.facilitatorId).toBe("facilitator");
	});
});
