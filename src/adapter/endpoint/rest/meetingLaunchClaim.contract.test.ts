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

type FirstQueryHook = (
	query: string,
	values: unknown[],
	result: unknown,
) => Promise<void>;

class SqliteD1Database implements D1RepositoryDatabase {
	afterFirst: FirstQueryHook | null = null;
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
			first: async <T = Record<string, unknown>>() => {
				const result = (statement.get(...values) as T | undefined) ?? null;
				const hook = this.afterFirst;
				if (hook) await hook(query, values, result);
				return result;
			},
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

describe("meeting launch claim routes on real SQL", () => {
	it("allows exactly one of two concurrent launch requests", async () => {
		const { database, repositoryDatabase } = createDatabase();
		let reads = 0;
		let releaseReads: (() => void) | null = null;
		const bothRead = new Promise<void>((resolveBarrier) => {
			releaseReads = resolveBarrier;
		});
		repositoryDatabase.afterFirst = async (query, values) => {
			if (
				/^SELECT \* FROM meetings WHERE id = \?$/i.test(query) &&
				values[0] === "concurrent"
			) {
				reads += 1;
				if (reads === 2) releaseReads?.();
				await bothRead;
			}
		};
		const repository = new D1MeetingRepository(repositoryDatabase);
		const app = createApp(repository);
		await seed(repository, meeting("concurrent"), [
			{ ...externalParticipant, meetingId: "concurrent" },
		]);
		const first = app.request(
			"/api/bot/meetings/concurrent/launch",
			botRequest("POST"),
		);
		const second = app.request(
			"/api/bot/meetings/concurrent/launch",
			botRequest("POST"),
		);
		const results = await Promise.all([first, second]);
		expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
		database.close();
	});

	it("does not let invitation save revert a launch claim", async () => {
		const { database, repositoryDatabase } = createDatabase();
		const repository = new D1MeetingRepository(repositoryDatabase);
		await seed(repository, meeting("invitation-race"), [
			{ ...externalParticipant, meetingId: "invitation-race" },
		]);
		const app = createApp(repository);
		repositoryDatabase.afterFirst = async (query) => {
			if (!/calendar_event_id = \?/i.test(query)) return;
			repositoryDatabase.afterFirst = null;
			const launch = await app.request(
				"/api/bot/meetings/invitation-race/launch",
				botRequest("POST"),
			);
			expect(launch.status).toBe(200);
		};
		const invitation = await app.request(
			"/api/bot/invitations/invitation-race-event",
			botRequest("PUT", {
				tenantSlug: tenant.slug,
				title: "更新",
				startsAt: "2026-12-25T20:00:00Z",
				endsAt: "2026-12-25T21:00:00Z",
				meetUrl: "https://meet.google.com/test",
				organizerEmail: organizer.email,
				cancelled: false,
				attendees: [
					{ email: "meeting@kakuu.example", displayName: null },
					{ email: "new-guest@example.com", displayName: "New Guest" },
				],
			}),
		);
		expect(invitation.status).toBe(200);
		expect(await invitation.json()).toMatchObject({
			meetingId: "invitation-race",
			status: "waitingAdmission",
		});
		expect((await repository.findById("invitation-race"))?.status).toBe(
			"waitingAdmission",
		);
		expect(await repository.listParticipants("invitation-race")).toEqual([
			{ ...externalParticipant, meetingId: "invitation-race" },
		]);
		const next = await app.request(
			"/api/bot/meetings/invitation-race/launch",
			botRequest("POST"),
		);
		expect(next.status).toBe(409);
		database.close();
	});

	it.each(["already recording", "moved to recording during receive"])(
		"leaves %s meetings and participants unchanged on re-sent invitation",
		async (caseName) => {
			const { database, repositoryDatabase } = createDatabase();
			const repository = new D1MeetingRepository(repositoryDatabase);
			const id = caseName.startsWith("already")
				? "recording-existing"
				: "recording-moved";
			await seed(
				repository,
				meeting(
					id,
					caseName.startsWith("already")
						? "recordingAndTranscribing"
						: "scheduled",
				),
				[{ ...externalParticipant, meetingId: id }],
			);
			const app = createApp(repository);
			if (id === "recording-moved")
				repositoryDatabase.afterFirst = async (query) => {
					if (!/calendar_event_id = \?/i.test(query)) return;
					repositoryDatabase.afterFirst = null;
					await repositoryDatabase
						.prepare("UPDATE meetings SET status=? WHERE id=?")
						.bind("recordingAndTranscribing", id)
						.run();
				};
			const before = await repository.findById(id);
			const participants = await repository.listParticipants(id);
			const response = await app.request(
				`/api/bot/invitations/${id}-event`,
				botRequest("PUT", {
					tenantSlug: tenant.slug,
					title: "再送",
					startsAt: "2026-12-25T20:00:00Z",
					endsAt: "2026-12-25T21:00:00Z",
					meetUrl: "https://meet.google.com/test",
					organizerEmail: organizer.email,
					cancelled: false,
					attendees: [
						{ email: "meeting@kakuu.example", displayName: null },
						{ email: "guest@example.com", displayName: "Changed" },
					],
				}),
			);
			expect(response.status).toBe(200);
			expect(await response.json()).toMatchObject({
				meetingId: id,
				status: "recordingAndTranscribing",
			});
			expect(await repository.findById(id)).toEqual(
				caseName.startsWith("already")
					? before
					: { ...before, status: "recordingAndTranscribing" },
			);
			expect(await repository.listParticipants(id)).toEqual(participants);
			database.close();
		},
	);

	it("keeps a rejected launch scheduled until participants are added", async () => {
		const { database, repositoryDatabase } = createDatabase();
		const repository = new D1MeetingRepository(repositoryDatabase);
		await seed(repository, meeting("no-participants"));
		const app = createApp(repository);
		const rejected = await app.request(
			"/api/bot/meetings/no-participants/launch",
			botRequest("POST"),
		);
		expect(rejected.status).toBe(409);
		expect((await repository.findById("no-participants"))?.status).toBe(
			"scheduled",
		);
		await repository.replaceParticipants("no-participants", [
			{ ...externalParticipant, meetingId: "no-participants" },
		]);
		const launched = await app.request(
			"/api/bot/meetings/no-participants/launch",
			botRequest("POST"),
		);
		expect(launched.status).toBe(200);
		database.close();
	});
});
