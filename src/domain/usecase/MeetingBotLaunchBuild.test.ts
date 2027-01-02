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
	title?: string;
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
	title = "打ち合わせ",
}: LaunchParts) =>
	MeetingBotLaunchBuild({
		account: "kakuu-bot",
		...(accountEmail === undefined ? {} : { accountEmail }),
		meeting: {
			id: "meeting",
			tenantId: "tenant",
			organizationId: "organization",
			calendarEventId: "event",
			title,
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

describe("MeetingBotLaunchBuild removed guest fields", () => {
	it.each([
		{ field: "externalGuestCount" },
		{ field: "internalGuestNames" },
		{ field: "internalGuestNamesComplete" },
	])("does not send $field", ({ field }) => {
		const result = launch({
			participants: [
				internalInvitee("青山花子", "hanako.aoyama@kakuu.example"),
				externalInvitee("白石美咲", "misaki@guest.example"),
			],
		});
		expect(result).not.toHaveProperty(field);
		expect(result.facilitatorConfig).not.toHaveProperty(field);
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
		expect(sorted(config.externalSpeakerNames)).toEqual(
			sorted(["白石美咲", "misaki shiraishi", "taro yamada"]),
		);
	});
});

const externalNamesOf = (parts: LaunchParts) => {
	const result = launch(parts);
	expect(result.facilitatorConfig.externalSpeakerNames).toEqual(
		result.externalSpeakerNames,
	);
	return sorted(result.externalSpeakerNames);
};

const unnamedGuest = externalInvitee(
	"guest@guest.example",
	"guest@guest.example",
);

describe("MeetingBotLaunchBuild external names from email addresses", () => {
	it.each([
		{ local: "misaki.shiraishi", derived: "misaki shiraishi" },
		{ local: "misaki_shiraishi", derived: "misaki shiraishi" },
		{ local: "misaki-shiraishi", derived: "misaki shiraishi" },
		{ local: "misaki.k_shiraishi", derived: "misaki k shiraishi" },
	])(
		"adds $derived beside the display name for $local",
		({ local, derived }) => {
			expect(
				externalNamesOf({
					participants: [externalInvitee("白石美咲", `${local}@guest.example`)],
				}),
			).toEqual(sorted(["白石美咲", derived]));
		},
	);

	it("adds the derived name of an unnamed guest without the address", () => {
		const email = "misaki.shiraishi@guest.example";
		expect(
			externalNamesOf({ participants: [externalInvitee(email, email)] }),
		).toEqual(["misaki shiraishi"]);
	});

	it.each([{ local: "misaki" }, { local: "misaki." }])(
		"derives nothing from the single-word local part $local",
		({ local }) => {
			expect(
				externalNamesOf({
					participants: [externalInvitee("白石美咲", `${local}@guest.example`)],
				}),
			).toEqual(["白石美咲"]);
		},
	);
});

describe("MeetingBotLaunchBuild external names from the meeting title", () => {
	it.each([
		{ title: "山田様", expected: ["山田"] },
		{ title: "山田さんとの打ち合わせ", expected: ["山田"] },
		{ title: "佐藤 太郎様", expected: ["太郎"] },
		{ title: "鈴木　様", expected: ["鈴木"] },
		{ title: "打ち合わせ 鈴木 さん", expected: ["鈴木"] },
		{ title: "商談　山田様　佐藤さん", expected: ["佐藤", "山田"] },
		{ title: "山田様佐藤様", expected: ["佐藤", "山田"] },
		{ title: "山田様 様", expected: ["山田"] },
		{ title: "山田様・打ち合わせ 山田さん", expected: ["山田"] },
		{ title: "様打ち合わせ", expected: [] },
		{ title: "山田との打ち合わせ", expected: [] },
		{ title: "guest@guest.example様", expected: [] },
	])("takes $expected from $title", ({ title, expected }) => {
		expect(externalNamesOf({ title, participants: [unnamedGuest] })).toEqual(
			sorted(expected),
		);
	});

	it.each([
		{ name: "there are no invitees", participants: [] },
		{
			name: "only internal people are invited",
			participants: [internalInvitee("青山花子", "hanako@kakuu.example")],
		},
	])("takes nothing when $name", ({ participants }) => {
		expect(externalNamesOf({ title: "山田様", participants })).toEqual([]);
	});

	it("lists a name once when the display name and the title give it", () => {
		expect(
			externalNamesOf({
				title: "白石様",
				participants: [
					externalInvitee("白石", "misaki.shiraishi@guest.example"),
					externalInvitee("黒川大輔", "misaki_shiraishi@other.example"),
				],
			}),
		).toEqual(sorted(["白石", "黒川大輔", "misaki shiraishi"]));
	});
});

describe("MeetingBotLaunchBuild external names from parentheses ending the title", () => {
	it.each([
		{
			name: "half-width parentheses",
			title: "株式会社見本 担当とのオンラインお打ち合わせ 60分 (見本太郎)",
			expected: ["見本太郎"],
		},
		{
			name: "full-width parentheses",
			title: "オンラインお打ち合わせ（見本花子）",
			expected: ["見本花子"],
		},
		{
			name: "trailing whitespace",
			title: "打ち合わせ (見本太郎) \u3000\t",
			expected: ["見本太郎"],
		},
		{
			name: "padded inner text",
			title: "打ち合わせ （ \u3000見本太郎\u3000 ）",
			expected: ["見本太郎"],
		},
		{
			name: "inner text containing a space",
			title: "打ち合わせ (見本 太郎)",
			expected: ["見本 太郎"],
		},
		{
			name: "an earlier pair before the ending pair",
			title: "打ち合わせ (オンライン) (見本太郎)",
			expected: ["見本太郎"],
		},
		{
			name: "a pair followed by other text",
			title: "打ち合わせ (見本太郎) 60分",
			expected: [],
		},
		{
			name: "a pair at the start",
			title: "（見本太郎）打ち合わせ",
			expected: [],
		},
		{ name: "empty parentheses", title: "打ち合わせ ()", expected: [] },
		{
			name: "blank parentheses",
			title: "打ち合わせ （ \u3000 ）",
			expected: [],
		},
		{
			name: "an address in parentheses",
			title: "打ち合わせ (guest@guest.example)",
			expected: [],
		},
	])("takes $expected from $name", ({ title, expected }) => {
		expect(externalNamesOf({ title, participants: [unnamedGuest] })).toEqual(
			expected,
		);
	});

	it.each([
		{ name: "there are no invitees", participants: [] },
		{
			name: "only internal people are invited",
			participants: [internalInvitee("青山花子", "hanako@kakuu.example")],
		},
	])("takes nothing when $name", ({ participants }) => {
		expect(
			externalNamesOf({ title: "打ち合わせ (見本太郎)", participants }),
		).toEqual([]);
	});

	it.each([
		{ name: "the same text", inner: "Aoyama Hanako" },
		{ name: "different letter case", inner: "AOYAMA HANAKO" },
		{ name: "different width", inner: "Ａｏｙａｍａ\u3000Ｈａｎａｋｏ" },
		{ name: "different whitespace", inner: "AoyamaHanako" },
		{ name: "swapped word order", inner: "Hanako Aoyama" },
	])("leaves out an internal name written with $name", ({ inner }) => {
		expect(
			externalNamesOf({
				title: `打ち合わせ (${inner})`,
				users: [user("Aoyama Hanako", "staff@kakuu.example")],
				participants: [unnamedGuest],
			}),
		).toEqual([]);
	});

	it("lists a name once when the display name and the parentheses give it", () => {
		expect(
			externalNamesOf({
				title: "打ち合わせ （見本太郎）",
				participants: [externalInvitee("見本太郎", "guest@guest.example")],
			}),
		).toEqual(["見本太郎"]);
	});
});

describe("MeetingBotLaunchBuild external names matching internal names", () => {
	it.each([
		{
			name: "a display name differing in letter case",
			internalName: "Hanako Aoyama",
			guestName: "HANAKO AOYAMA",
		},
		{
			name: "a display name differing in width",
			internalName: "Hanako Aoyama",
			guestName: "Ｈａｎａｋｏ　Ａｏｙａｍａ",
		},
		{
			name: "a display name differing in whitespace",
			internalName: "青山 花子",
			guestName: "青山花子",
		},
		{
			name: "a display name with family and given names swapped",
			internalName: "青山 花子",
			guestName: "花子　青山",
		},
	])("leaves out $name", ({ internalName, guestName }) => {
		expect(
			externalNamesOf({
				users: [user(internalName, "staff@kakuu.example")],
				participants: [externalInvitee(guestName, "guest@guest.example")],
			}),
		).toEqual([]);
	});

	it.each([
		{ internalName: "青山花子", candidate: "花子 青山" },
		{ internalName: "花子 青山", candidate: "青山花子" },
	])(
		"leaves out the display name $candidate for the internal name $internalName",
		({ internalName, candidate }) => {
			expect(
				externalNamesOf({
					users: [user(internalName, "staff@kakuu.example")],
					participants: [externalInvitee(candidate, "guest@guest.example")],
				}),
			).toEqual([]);
		},
	);

	it.each([
		{ internalName: "青山花子", candidate: "花子 青山" },
		{ internalName: "花子 青山", candidate: "青山花子" },
	])(
		"leaves out the title name $candidate for the internal name $internalName",
		({ internalName, candidate }) => {
			expect(
				externalNamesOf({
					title: `打ち合わせ (${candidate})`,
					users: [user(internalName, "staff@kakuu.example")],
					participants: [unnamedGuest],
				}),
			).toEqual([]);
		},
	);

	it("keeps a name that is only a part of an internal name", () => {
		expect(
			externalNamesOf({
				users: [user("青山花子", "staff@kakuu.example")],
				participants: [externalInvitee("青山", "guest@guest.example")],
			}),
		).toEqual(["青山"]);
	});

	it.each([
		{ name: "a registered name", registered: "Aoyama Hanako", local: "staff" },
		{
			name: "a name made from an internal address",
			registered: "青山花子",
			local: "aoyama.hanako",
		},
	])(
		"leaves out an address-derived name matching $name",
		({ registered, local }) => {
			expect(
				externalNamesOf({
					users: [user(registered, `${local}@kakuu.example`)],
					participants: [
						externalInvitee("白石美咲", "Hanako.Aoyama@guest.example"),
					],
				}),
			).toEqual(["白石美咲"]);
		},
	);

	it.each([
		{ name: "a tenant user", title: "青山花子様" },
		{ name: "an internal invitee", title: "Misaki様" },
		{ name: "the facilitator", title: "進行役さん" },
		{ name: "the bot speaker", title: "あなたさん" },
	])("leaves out a title word naming $name", ({ title }) => {
		expect(
			externalNamesOf({
				title,
				users: [user("青山花子", "hanako@kakuu.example")],
				participants: [
					internalInvitee("ＭＩＳＡＫＩ", "misaki@kakuu.example"),
					unnamedGuest,
				],
			}),
		).toEqual([]);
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
