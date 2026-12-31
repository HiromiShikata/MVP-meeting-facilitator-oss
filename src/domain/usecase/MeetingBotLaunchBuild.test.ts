import { describe, expect, it } from "vitest";
import type { FacilitatorLine } from "../entity/MeetingFacilitator";
import { MeetingBotLaunchBuild } from "./MeetingBotLaunchBuild";

const line = (
	sceneKey: FacilitatorLine["sceneKey"],
	text: string,
): FacilitatorLine => ({ sceneKey, text, reading: null });

const build = (lines: FacilitatorLine[]) =>
	MeetingBotLaunchBuild({
		account: "kakuu-bot",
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
		users: [],
		participants: [],
	}).facilitatorConfig;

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
