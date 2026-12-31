import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createFacilitatorApp } from "./createFacilitatorApp";
import { FixedClock } from "../../../domain/usecase/testing/inMemoryRepositories";
import { D1MeetingRepository } from "../../repository/d1/D1MeetingRepository";
import type {
	D1RepositoryDatabase,
	D1RepositoryStatement,
} from "../../repository/d1/D1RepositoryDatabase";
import type { Meeting } from "../../../domain/entity/Meeting";
import type { MeetingParticipant } from "../../../domain/entity/MeetingParticipant";

class SqliteD1Database implements D1RepositoryDatabase {
	constructor(private readonly database: DatabaseSync) {}
	prepare(query: string): D1RepositoryStatement {
		const statement = this.database.prepare(query);
		let values: unknown[] = [];
		const bound: D1RepositoryStatement = {
			bind: (...parameters: unknown[]) => {
				values = parameters;
				return bound;
			},
			all: async <T = Record<string, unknown>>() => ({
				results: statement.all(...values) as T[],
			}),
			first: async <T = Record<string, unknown>>() =>
				(statement.get(...values) as T | undefined) ?? null,
			run: async () => {
				const result = statement.run(...values);
				return { success: true, meta: { changes: Number(result.changes) } };
			},
		};
		return bound;
	}
}

function createDatabase() {
	const database = new DatabaseSync(":memory:");
	for (const migration of readdirSync(resolve(process.cwd(), "migrations"))
		.filter((file) => file.endsWith(".sql"))
		.sort())
		database.exec(
			readFileSync(resolve(process.cwd(), "migrations", migration), "utf8"),
		);
	return { database, repositoryDatabase: new SqliteD1Database(database) };
}

const tenant = {
	id: "tenant-kakuu",
	slug: "kakuu",
	companyName: "架空商事株式会社",
	retentionDays: null,
	mailDomain: null,
	status: "active" as const,
};
const facilitator = {
	id: "facilitator",
	tenantId: tenant.id,
	name: "ファシリテーションボット",
	purpose: "進行",
	inviteEmail: "bot@example.com",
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
	joinCondition: "always" as const,
	joinTiming: "atStart" as const,
	consentCriterion: "oneExternalParticipant" as const,
};
const organizer = {
	id: "organizer",
	tenantId: tenant.id,
	name: "主催者",
	email: "organizer@example.com",
	organizationId: "organization-root",
	status: "active" as const,
};

function meeting(id: string, status: Meeting["status"] = "scheduled"): Meeting {
	return {
		id,
		tenantId: tenant.id,
		organizationId: "organization-root",
		calendarEventId: `${id}-event`,
		title: "会議",
		startsAt: "2026-12-25T20:00:00Z",
		endsAt: "2026-12-25T21:00:00Z",
		meetUrl: "https://meet.google.com/test",
		status,
		facilitatorId: facilitator.id,
	};
}

function createApp(repository: D1MeetingRepository) {
	const users = {
		listByTenant: async () => [organizer],
	};
	const tenants = {
		findBySlug: async () => tenant,
		findById: async () => tenant,
		list: async () => [tenant],
	};
	const facilitators = {
		findById: async () => facilitator,
		listByTenant: async () => [facilitator],
	};
	const empty = {
		save: async () => undefined,
		findById: async () => null,
		list: async () => [],
		listByTenant: async () => [],
	};
	return createFacilitatorApp({
		users,
		tenants,
		meetings: repository,
		facilitators,
		sessions: empty,
		invitations: empty,
		organizations: empty,
		roles: empty,
		grants: empty,
		clock: new FixedClock("2026-12-25T00:00:00.000Z"),
		newSessionToken: () => "session",
		newInvitationToken: () => "invitation",
		hashToken: async (value: string) => value,
		hashPassword: async (value: string) => value,
		verifyPassword: async () => true,
		meetingRecords: empty,
		objectStorage: {
			put: async () => ({ sizeBytes: 0 }),
			get: async () => null,
			delete: async () => undefined,
		},
		minutesDraftGenerator: { generate: async () => ({}) },
		voiceSessions: { create: async () => ({ answerSdp: "answer" }) },
		botApiToken: "test-bot-token",
		meetingBotAddress: "meeting@kakuu.example",
		meetingBotAccount: "facilitator-bot",
	} as never);
}

function botRequest(method: "POST" | "PUT", body?: unknown) {
	return {
		method,
		headers: {
			authorization: "Bearer test-bot-token",
			"content-type": "application/json",
		},
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	};
}

async function seed(
	repository: D1MeetingRepository,
	value: Meeting,
	participants: MeetingParticipant[] = [],
) {
	await repository.save(value);
	await repository.replaceParticipants(value.id, participants);
}

const externalParticipant = {
	meetingId: "meeting",
	name: "Guest",
	email: "guest@example.com",
	side: "external" as const,
};

describe("meeting start instant on real SQL", () => {
	it("is recorded when the bot launches and kept by later writes", async () => {
		const { database, repositoryDatabase } = createDatabase();
		const repository = new D1MeetingRepository(repositoryDatabase);
		await seed(repository, meeting("started"), [
			{ ...externalParticipant, meetingId: "started" },
		]);
		const app = createApp(repository);
		const launch = await app.request(
			"/api/bot/meetings/started/launch",
			botRequest("POST"),
		);
		expect(launch.status).toBe(200);
		expect(await repository.findById("started")).toMatchObject({
			startedAtIso: "2026-12-25T00:00:00.000Z",
		});
		await repository.save(meeting("started"));
		await repository.claimLaunch("started", "2026-12-25T00:05:00.000Z");
		expect(await repository.findById("started")).toMatchObject({
			status: "waitingAdmission",
			startedAtIso: "2026-12-25T00:00:00.000Z",
		});
		database.close();
	});
});
