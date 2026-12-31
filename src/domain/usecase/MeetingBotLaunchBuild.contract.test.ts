import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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

const launch = (parts: {
	lines?: FacilitatorLine[];
	users?: User[];
	participants?: MeetingParticipant[];
}) =>
	MeetingBotLaunchBuild({
		account: "sample-bot",
		meeting: {
			id: "meeting",
			tenantId: "tenant",
			organizationId: "organization",
			calendarEventId: "event",
			title: "Sample meeting",
			startsAt: "2026-12-25T20:49:50Z",
			endsAt: "2026-12-25T20:54:50Z",
			meetUrl: "https://meet.google.com/sample-meeting",
			status: "scheduled",
			facilitatorId: "facilitator",
		},
		facilitator: {
			id: "facilitator",
			tenantId: "tenant",
			name: "Sample Facilitator",
			purpose: "Meeting facilitation",
			inviteEmail: "facilitator@sample.example",
			voice: "marin",
			isDefault: true,
			iconKey: null,
			cameraImageKey: null,
			lines: parts.lines ?? [],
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
			slug: "sample",
			companyName: "Sample Company",
			mailDomain: "sample.example",
			retentionDays: null,
			status: "active",
		},
		users: parts.users ?? [],
		participants: parts.participants ?? [],
	});

type FacilitatorConfigParser = (
	raw: unknown,
	botImageFileRepository: { exists(path: string): boolean },
) => unknown;

let parseFacilitatorConfig: FacilitatorConfigParser;
let parserDirectory: string;

beforeAll(async () => {
	const workflow = await readFile(
		new URL("../../../.github/workflows/deploy.yml", import.meta.url),
		"utf8",
	);
	const workflowLines = workflow.split("\n");
	const checkoutRepositoryLine = workflowLines.findIndex((lineText) =>
		lineText.includes("repository: HiromiShikata/MVP-meet-ai-bot-oss"),
	);
	if (checkoutRepositoryLine === -1) {
		throw new Error(
			"The bot checkout repository is missing from the deployment workflow",
		);
	}
	const refLine = workflowLines
		.slice(checkoutRepositoryLine + 1)
		.find((lineText) => /^\s*ref:\s*/.test(lineText));
	const pinnedRef = refLine?.replace(/^\s*ref:\s*/, "").trim();
	if (!pinnedRef || !/^[0-9a-f]{40}$/i.test(pinnedRef)) {
		throw new Error(
			"The bot checkout ref must be a 40-hex SHA in the deployment workflow",
		);
	}

	const parserUrl = `https://raw.githubusercontent.com/HiromiShikata/MVP-meet-ai-bot-oss/${pinnedRef}/src/domain/usecases/FacilitatorConfigParseUseCase.ts`;
	const response = await fetch(parserUrl);
	if (!response.ok) {
		throw new Error(
			`Could not fetch the pinned facilitator config parser: ${response.status} ${response.statusText}`,
		);
	}
	const parserSource = await response.text();
	parserDirectory = await mkdtemp(join(tmpdir(), "facilitator-config-parser-"));
	const parserPath = join(parserDirectory, "FacilitatorConfigParseUseCase.ts");
	await writeFile(parserPath, parserSource, "utf8");
	await mkdir(join(parserDirectory, "entities"));
	await mkdir(join(parserDirectory, "usecases", "adapter-interfaces"), {
		recursive: true,
	});
	await writeFile(
		join(parserDirectory, "entities", "FacilitatorConfig.ts"),
		"export {};\n",
		"utf8",
	);
	await writeFile(
		join(
			parserDirectory,
			"usecases",
			"adapter-interfaces",
			"BotImageFileRepository.ts",
		),
		"export {};\n",
		"utf8",
	);
	parseFacilitatorConfig = (await import(pathToFileURL(parserPath).href))
		.parseFacilitatorConfig as FacilitatorConfigParser;
});

afterAll(async () => {
	if (parserDirectory)
		await rm(parserDirectory, { recursive: true, force: true });
});

const parseGeneratedConfig = (config: unknown) =>
	parseFacilitatorConfig(JSON.parse(JSON.stringify(config)), {
		exists: () => false,
	});

describe("MeetingBotLaunchBuild facilitator config contract", () => {
	it("is accepted with every generated value supplied to the pinned parser", () => {
		const result = launch({
			lines: [
				line("selfIntroduction", "Welcome to this meeting."),
				line("agendaConfirmation", "We will review the sample agenda."),
				line("closing", "Thank you for joining."),
			],
			users: [user("Internal Speaker", "internal.speaker@sample.example")],
			participants: [
				internalInvitee("Internal Invitee", "internal.invitee@sample.example"),
				externalInvitee("External Speaker", "external.speaker@guest.example"),
			],
		});
		const config = result.facilitatorConfig;
		const parsed = parseGeneratedConfig(config) as Record<string, unknown>;

		expect(parsed).toMatchObject({
			facilitatorName: config.facilitatorName,
			companyName: config.companyName,
			meetingStartAtMs: Date.parse(config.meetingStartAt),
			meetingEndAtMs: Date.parse(config.meetingEndAt),
			greetingText: config.greetingText,
			closingText: config.closingText,
			agenda: config.agenda,
			timeAnnouncementMinutesBeforeEnd: config.timeAnnouncementMinutesBeforeEnd,
			botSpeakerName: config.botSpeakerName,
			internalSpeakerNames: config.internalSpeakerNames,
			externalSpeakerNames: config.externalSpeakerNames,
		});
	});

	it("is accepted when lines and external participants are absent", () => {
		const config = launch({}).facilitatorConfig;

		expect(parseGeneratedConfig(config)).toBeDefined();
	});

	it("rejects a generated configuration with a required field removed", () => {
		const config = JSON.parse(
			JSON.stringify(launch({}).facilitatorConfig) as string,
		) as Record<string, unknown>;
		delete config.facilitatorName;

		expect(() => parseGeneratedConfig(config)).toThrow(
			/Facilitator config field "facilitatorName"/,
		);
	});
});
