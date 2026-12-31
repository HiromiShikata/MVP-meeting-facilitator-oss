import { describe, expect, it } from "vitest";
import type { FacilitatorLine } from "../entity/MeetingFacilitator";
import type { MeetingParticipant } from "../entity/MeetingParticipant";
import type { User } from "../entity/User";
import { MeetingBotLaunchBuild } from "./MeetingBotLaunchBuild";

const line = (
	sceneKey: FacilitatorLine["sceneKey"],
	text: string,
): FacilitatorLine => ({ sceneKey, text, reading: null });

const user = (name: string, email: string): User => ({
	id: email,
	tenantId: "tenant",
	name,
	email,
	organizationId: "organization",
	status: "active",
	passwordHash: null,
});

const invitee = (
	side: MeetingParticipant["side"],
	name: string,
	email: string,
): MeetingParticipant => ({ meetingId: "meeting", name, email, side });

const internalInvitee = (name: string, email: string) =>
	invitee("internal", name, email);

const externalInvitee = (name: string, email: string) =>
	invitee("external", name, email);

type LaunchParts = {
	lines?: FacilitatorLine[];
	users?: User[];
	participants?: MeetingParticipant[];
	accountEmail?: string;
	facilitation?: Partial<
		Record<
			"opening" | "agendaHandOff" | "timeKeeping" | "closing" | "free",
			string
		>
	>;
};

const launch = ({
	lines = [],
	users = [],
	participants = [],
	accountEmail,
	facilitation = {},
}: LaunchParts) =>
	MeetingBotLaunchBuild({
		account: "kakuu-bot",
		...(accountEmail === undefined ? {} : { accountEmail }),
		meeting: {
			id: "meeting",
			tenantId: "tenant",
			organizationId: "organization",
			calendarEventId: "event",
			title: "打ち合わせ",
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
			inviteEmail: "facilitator@kakuu.example",
			voice: "marin",
			isDefault: true,
			iconKey: null,
			cameraImageKey: null,
			lines,
			facilitation: {
				opening: "",
				agendaHandOff: "",
				timeKeeping: "",
				closing: "",
				free: "",
				...facilitation,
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
		users,
		participants,
	});

const build = (lines: FacilitatorLine[]) => launch({ lines }).facilitatorConfig;

const configOf = (parts: LaunchParts) => launch(parts).facilitatorConfig;

const sorted = (names: string[]) => [...names].sort();

describe("MeetingBotLaunchBuild greeting and closing texts", () => {
	it.each([
		{ name: "empty", text: "" },
		{ name: "half-width whitespace", text: " \n\t " },
		{ name: "full-width whitespace", text: "\u3000" },
	])("omits both texts when the scene lines are $name", ({ text }) => {
		const config = build([
			line("selfIntroduction", text),
			line("agendaConfirmation", text),
			line("closing", text),
		]);
		expect(config).not.toHaveProperty("greetingText");
		expect(config).not.toHaveProperty("closingText");
	});

	it("keeps non-blank greeting and closing texts", () => {
		const config = build([
			line("selfIntroduction", "進行役です。"),
			line("agendaConfirmation", "議題を確認します。"),
			line("closing", "終了します。"),
		]);
		expect(config.greetingText).toBe("進行役です。議題を確認します。");
		expect(config.closingText).toBe("終了します。");
	});

	it("keeps the greeting when only one of its lines is blank", () => {
		const config = build([
			line("selfIntroduction", " "),
			line("agendaConfirmation", "議題を確認します。"),
		]);
		expect(config.greetingText?.trim()).toBe("議題を確認します。");
	});
});

describe("MeetingBotLaunchBuild external guest count", () => {
	it.each([
		{ name: "there are no invitees", participants: [], expected: 0 },
		{
			name: "only internal people are invited",
			participants: [
				internalInvitee("青山花子", "aoyama.hanako@kakuu.example"),
			],
			expected: 0,
		},
		{
			name: "named and unnamed external guests are invited",
			participants: [
				internalInvitee("青山花子", "aoyama.hanako@kakuu.example"),
				externalInvitee("白石美咲", "shiraishi@guest.example"),
				externalInvitee("guest@guest.example", "guest@guest.example"),
				externalInvitee("", "blank@guest.example"),
			],
			expected: 3,
		},
	])("is $expected when $name", ({ participants, expected }) => {
		expect(configOf({ participants })).toHaveProperty(
			"externalGuestCount",
			expected,
		);
	});
});

describe("MeetingBotLaunchBuild internal guest name completeness", () => {
	const email = "hanako.aoyama@kakuu.example";

	it.each([
		{
			name: "there are no invitees",
			users: [],
			participants: [],
			expected: true,
		},
		{
			name: "only unnamed external guests are invited",
			users: [],
			participants: [
				externalInvitee("guest@guest.example", "guest@guest.example"),
			],
			expected: true,
		},
		{
			name: "every internal invitee has a calendar display name",
			users: [],
			participants: [
				internalInvitee("青山花子", email),
				internalInvitee("白石美咲", "misaki@kakuu.example"),
			],
			expected: true,
		},
		{
			name: "an unnamed internal invitee matches a tenant user",
			users: [user("青山花子", email)],
			participants: [internalInvitee(email, email)],
			expected: true,
		},
		{
			name: "the tenant user email differs only in letter case",
			users: [user("青山花子", "Hanako.Aoyama@Kakuu.Example")],
			participants: [internalInvitee(email, email)],
			expected: true,
		},
		{
			name: "an internal invitee has only an email local part",
			users: [],
			participants: [internalInvitee(email, email)],
			expected: false,
		},
		{
			name: "one of several internal invitees has no name",
			users: [user("白石美咲", "misaki@kakuu.example")],
			participants: [
				internalInvitee("misaki@kakuu.example", "misaki@kakuu.example"),
				internalInvitee(email, email),
			],
			expected: false,
		},
		{
			name: "the only named tenant user has another email address",
			users: [user("白石美咲", "misaki@kakuu.example")],
			participants: [internalInvitee(email, email)],
			expected: false,
		},
		{
			name: "the matching tenant user has a blank name",
			users: [user("", email)],
			participants: [internalInvitee(email, email)],
			expected: false,
		},
		{
			name: "the matching tenant user is named by the email address",
			users: [user(email, email)],
			participants: [internalInvitee(email, email)],
			expected: false,
		},
	])("is $expected when $name", ({ users, participants, expected }) => {
		expect(configOf({ users, participants })).toHaveProperty(
			"internalGuestNamesComplete",
			expected,
		);
	});
});

describe("MeetingBotLaunchBuild names derived from internal email addresses", () => {
	it.each([
		{ local: "hanako.aoyama", derived: "hanako aoyama" },
		{ local: "hanako_aoyama", derived: "hanako aoyama" },
		{ local: "hanako-aoyama", derived: "hanako aoyama" },
		{ local: "hanako.m_aoyama", derived: "hanako m aoyama" },
	])("adds $derived for a tenant user at $local", ({ local, derived }) => {
		const config = configOf({
			users: [user("青山花子", `${local}@kakuu.example`)],
		});
		expect(sorted(config.internalSpeakerNames)).toEqual(
			sorted(["あなた", "進行役", "青山花子", derived]),
		);
	});

	it("adds the derived name of an unnamed internal invitee without the address", () => {
		const email = "hanako.aoyama@kakuu.example";
		const config = configOf({
			participants: [internalInvitee(email, email)],
		});
		expect(sorted(config.internalSpeakerNames)).toEqual(
			sorted(["あなた", "進行役", "hanako aoyama"]),
		);
	});

	it("keeps the display name of an internal invitee beside the derived name", () => {
		const config = configOf({
			participants: [
				internalInvitee("青山花子", "hanako.aoyama@kakuu.example"),
			],
		});
		expect(sorted(config.internalSpeakerNames)).toEqual(
			sorted(["あなた", "進行役", "青山花子", "hanako aoyama"]),
		);
	});

	it("lists a derived name once when several sources give it", () => {
		const email = "hanako.aoyama@kakuu.example";
		const config = configOf({
			users: [user("hanako aoyama", email)],
			participants: [internalInvitee("hanako aoyama", email)],
		});
		expect(sorted(config.internalSpeakerNames)).toEqual(
			sorted(["あなた", "進行役", "hanako aoyama"]),
		);
	});

	it.each([{ local: "hanako" }, { local: "hanako." }])(
		"adds nothing for the single-word local part $local",
		({ local }) => {
			const config = configOf({
				users: [user("青山花子", `${local}@kakuu.example`)],
				participants: [
					internalInvitee("白石美咲", `${local}@sales.kakuu.example`),
				],
			});
			expect(sorted(config.internalSpeakerNames)).toEqual(
				sorted(["あなた", "進行役", "青山花子", "白石美咲"]),
			);
		},
	);

	it("adds nothing for external addresses", () => {
		const config = configOf({
			participants: [
				externalInvitee("白石美咲", "misaki.shiraishi@guest.example"),
				externalInvitee(
					"taro.yamada@guest.example",
					"taro.yamada@guest.example",
				),
			],
		});
		expect(sorted(config.internalSpeakerNames)).toEqual(
			sorted(["あなた", "進行役"]),
		);
		expect(config.externalSpeakerNames).toEqual(["白石美咲"]);
	});
});

describe("MeetingBotLaunchBuild retained payload", () => {
	it("keeps the existing internal names once each and drops blank ones", () => {
		const config = configOf({
			users: [
				user("青山花子", "hanako@kakuu.example"),
				user(" ", "blank@kakuu.example"),
			],
			participants: [
				internalInvitee("青山花子", "hanako@kakuu.example"),
				internalInvitee("白石美咲", "misaki@kakuu.example"),
				internalInvitee("", "empty@kakuu.example"),
			],
		});
		expect(config.internalSpeakerNames).toEqual([
			"あなた",
			"進行役",
			"青山花子",
			"白石美咲",
		]);
		expect(config.botSpeakerName).toBe("あなた");
	});

	it("lists only named external guests who are not internal names", () => {
		const config = configOf({
			users: [user("青山花子", "hanako@kakuu.example")],
			participants: [
				externalInvitee("白石美咲", "misaki@guest.example"),
				externalInvitee("白石美咲", "misaki2@guest.example"),
				externalInvitee("青山花子", "hanako@guest.example"),
				externalInvitee("guest@guest.example", "guest@guest.example"),
				externalInvitee("", "blank@guest.example"),
			],
		});
		expect(config.externalSpeakerNames).toEqual(["白石美咲"]);
	});

	it("keeps the meeting fields of the launch payload", () => {
		const result = launch({ accountEmail: "bot@kakuu.example" });
		expect(result).toMatchObject({
			accountEmail: "bot@kakuu.example",
			account: "kakuu-bot",
			meetUrl: "https://meet.google.com/abc-wxyz-def",
			hardStopAt: "2026-12-25T21:24:50.000Z",
			facilitatorConfig: {
				facilitatorName: "進行役",
				companyName: "架空商事株式会社",
				meetingStartAt: "2026-12-25T20:49:50Z",
				meetingEndAt: "2026-12-25T20:54:50Z",
				agenda: [],
				timeAnnouncementMinutesBeforeEnd: [10, 5],
			},
		});
		expect(launch({})).not.toHaveProperty("accountEmail");
	});
});

describe("MeetingBotLaunchBuild voice agenda", () => {
	it.each([
		{ name: "all fields saved empty", facilitation: {}, expected: "" },
		{
			name: "opening and agenda hand-off saved empty",
			facilitation: { timeKeeping: "時間を伝える", free: "丁寧に話す" },
			expected: "時間を伝える\n丁寧に話す",
		},
	])("includes only saved text with $name", ({ facilitation, expected }) => {
		expect(launch({ facilitation }).voiceAgenda).toBe(expected);
	});
});
