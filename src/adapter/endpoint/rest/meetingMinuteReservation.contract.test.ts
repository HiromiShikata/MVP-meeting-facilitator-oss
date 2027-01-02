import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Meeting } from "../../../domain/entity/Meeting";
import type { MeetingParticipant } from "../../../domain/entity/MeetingParticipant";
import type { Plan } from "../../../domain/entity/Plan";
import type { TenantContract } from "../../../domain/entity/TenantContract";
import { FixedClock } from "../../../domain/usecase/testing/inMemoryRepositories";
import { InMemoryTenantContractRepository } from "../../../domain/usecase/testing/tenantContractInMemoryRepositories";
import { D1MeetingRecordRepository } from "../../repository/d1/D1MeetingRecordRepository";
import { D1MeetingRepository } from "../../repository/d1/D1MeetingRepository";
import { D1TenantMeetingMinuteReservationRepository } from "../../repository/d1/D1TenantMeetingMinuteReservationRepository";
import { D1TenantUsageRepository } from "../../repository/d1/D1TenantUsageRepository";
import type {
	D1RepositoryDatabase,
	D1RepositoryStatement,
} from "../../repository/d1/D1RepositoryDatabase";
import { createNodeSqliteDatabase } from "../../repository/d1/nodeSqliteDatabase";
import { createFacilitatorApp } from "./createFacilitatorApp";

const d1Compatible = (database: DatabaseSync): D1RepositoryDatabase => {
	const inner = createNodeSqliteDatabase(database);
	const wrap = (current: D1RepositoryStatement): D1RepositoryStatement => ({
		bind: (...values) => wrap(current.bind(...values)),
		all: <T = Record<string, unknown>>() => current.all<T>(),
		first: <T = Record<string, unknown>>() => current.first<T>(),
		run: async () => {
			const result = (await current.run()) as { changes: number | bigint };
			return { success: true, meta: { changes: Number(result.changes) } };
		},
	});
	return { prepare: (query) => wrap(inner.prepare(query)) };
};

const periodStartIso = "2026-12-01T00:00:00.000Z";
const previousPeriodStartIso = "2026-11-01T00:00:00.000Z";
const botHeaders = { authorization: "Bearer test-bot-token" };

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

const planOf = (includedMeetingMinutes: number): Plan => ({
	id: `plan-${includedMeetingMinutes}`,
	monthlyAmountExcludingTaxYen: 1000,
	monthlyAmountIncludingTaxYen: 1100,
	includedMeetingMinutes,
	billingPeriod: "monthly",
	stripePriceId: `price_${includedMeetingMinutes}`,
});

const contractOf = (plan: Plan): TenantContract => ({
	tenantId: tenant.id,
	planId: plan.id,
	status: "active",
	currentPeriodStartIso: periodStartIso,
	currentPeriodEndIso: "2027-01-01T00:00:00.000Z",
	cancelRequestedAtIso: null,
	deletionScheduledAtIso: null,
	stripeCustomerId: null,
	stripeSubscriptionId: null,
	lastStripeEventAtIso: null,
});

function createDatabase() {
	const database = new DatabaseSync(":memory:");
	for (const migration of readdirSync(resolve(process.cwd(), "migrations"))
		.filter((file) => file.endsWith(".sql"))
		.sort())
		database.exec(
			readFileSync(resolve(process.cwd(), "migrations", migration), "utf8"),
		);
	return database;
}

function meeting(id: string, endsAt = "2026-12-25T21:00:00Z"): Meeting {
	return {
		id,
		tenantId: tenant.id,
		organizationId: "organization-root",
		calendarEventId: `${id}-event`,
		title: "会議",
		startsAt: "2026-12-25T20:00:00Z",
		endsAt,
		meetUrl: "https://meet.google.com/test",
		status: "scheduled",
		facilitatorId: facilitator.id,
	};
}

const externalParticipant = (meetingId: string): MeetingParticipant => ({
	meetingId,
	name: "Guest",
	email: "guest@example.com",
	side: "external",
});

function createApp(
	database: DatabaseSync,
	options: { plan: Plan; contract: TenantContract | null },
) {
	const repositoryDatabase = d1Compatible(database);
	const meetings = new D1MeetingRepository(repositoryDatabase);
	const meetingRecords = new D1MeetingRecordRepository(repositoryDatabase);
	const usages = new D1TenantUsageRepository(repositoryDatabase);
	const meetingMinuteReservations =
		new D1TenantMeetingMinuteReservationRepository(repositoryDatabase);
	const contracts = new InMemoryTenantContractRepository(
		options.contract ? [options.contract] : [],
	);
	const empty = {
		save: async () => undefined,
		findById: async () => null,
		list: async () => [],
		listByTenant: async () => [],
	};
	const app = createFacilitatorApp(
		{
			users: { listByTenant: async () => [organizer] },
			tenants: {
				findBySlug: async () => tenant,
				findById: async () => tenant,
				list: async () => [tenant],
			},
			meetings,
			facilitators: {
				findById: async () => facilitator,
				listByTenant: async () => [facilitator],
			},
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
			meetingRecords,
			objectStorage: {
				put: async () => ({ sizeBytes: 0 }),
				get: async () => null,
				delete: async () => undefined,
			},
			minutesDraftGenerator: {
				generate: async () => ({
					summary: [],
					decisions: [],
					openItems: [],
					nextActions: [],
				}),
			},
			voiceSessions: { create: async () => ({ answerSdp: "answer" }) },
			botApiToken: "test-bot-token",
			meetingBotAddress: "meeting@example.com",
			meetingBotAccount: "meeting-bot@example.com",
		} as never,
		{
			identity: {},
			accountSecurity: {},
			audit: {},
			operatorErrors: {
				states: {
					recordOccurrence: async () => ({ isFirstOfKind: false }),
				},
				mailSender: { send: async () => undefined },
				operatorEmail: "operator@example.com",
			},
			paidSignUp: null,
			contracts,
			usages,
			meetingMinuteReservations,
			plans: [options.plan],
		} as never,
	);
	return { app, meetings, database };
}

async function seedMeeting(
	meetings: D1MeetingRepository,
	id: string,
	options: { withParticipant?: boolean; endsAt?: string } = {},
) {
	await meetings.save(meeting(id, options.endsAt));
	await meetings.replaceParticipants(
		id,
		options.withParticipant === false ? [] : [externalParticipant(id)],
	);
}

function seedUsage(database: DatabaseSync, usedMinutes: number) {
	database
		.prepare(
			"INSERT INTO tenant_usages (tenant_id, period_start_iso, meeting_id, used_minutes) VALUES (?,?,?,?)",
		)
		.run(tenant.id, periodStartIso, "usage-before", usedMinutes);
}

type TestApp = ReturnType<typeof createApp>["app"];

function launch(app: TestApp, id: string) {
	return app.request(`/api/bot/meetings/${id}/launch`, {
		method: "POST",
		headers: botHeaders,
	});
}

function finish(app: TestApp, id: string, body: Record<string, unknown>) {
	return app.request(`/api/bot/meetings/${id}/result`, {
		method: "PUT",
		headers: { ...botHeaders, "content-type": "application/json" },
		body: JSON.stringify(body),
	});
}

function reservedTotal(database: DatabaseSync) {
	return (
		database
			.prepare(
				"SELECT COALESCE(SUM(reserved_minutes), 0) AS total FROM tenant_meeting_minute_reservations",
			)
			.get() as { total: number }
	).total;
}

function usedTotal(database: DatabaseSync) {
	return (
		database
			.prepare(
				"SELECT COALESCE(SUM(used_minutes), 0) AS total FROM tenant_usages",
			)
			.get() as { total: number }
	).total;
}

function errorCodeOf(response: Response) {
	return response
		.json()
		.then((body) => (body as { error: { code: string } }).error.code);
}

describe("meeting minutes are reserved by the planned length of a started meeting on real SQL", () => {
	it("reserves the planned length rounded up to whole minutes when the bot starts", async () => {
		const database = createDatabase();
		const plan = planOf(60);
		const { app, meetings } = createApp(database, {
			plan,
			contract: contractOf(plan),
		});
		await seedMeeting(meetings, "meeting-a", {
			endsAt: "2026-12-25T21:00:30Z",
		});
		expect((await launch(app, "meeting-a")).status).toBe(200);
		expect(reservedTotal(database)).toBe(61);
	});

	it("admits two meetings of one tenant that run at the same time while their sum is below the limit", async () => {
		const database = createDatabase();
		const plan = planOf(1800);
		const { app, meetings } = createApp(database, {
			plan,
			contract: contractOf(plan),
		});
		await seedMeeting(meetings, "meeting-a");
		await seedMeeting(meetings, "meeting-b");
		expect((await launch(app, "meeting-a")).status).toBe(200);
		expect((await launch(app, "meeting-b")).status).toBe(200);
		expect(reservedTotal(database)).toBe(120);
	});

	it("refuses a start while used minutes and a running meeting's reservation reach the limit", async () => {
		const database = createDatabase();
		const plan = planOf(1800);
		const { app, meetings } = createApp(database, {
			plan,
			contract: contractOf(plan),
		});
		seedUsage(database, 1750);
		await seedMeeting(meetings, "meeting-a");
		await seedMeeting(meetings, "meeting-b");
		expect((await launch(app, "meeting-a")).status).toBe(200);
		const refused = await launch(app, "meeting-b");
		expect(refused.status).toBe(403);
		expect(await errorCodeOf(refused)).toBe("includedMeetingMinutesReached");
		expect(reservedTotal(database)).toBe(60);
	});

	it("admits a start once the running meeting that held the minutes is no longer running", async () => {
		const database = createDatabase();
		const plan = planOf(1800);
		const { app, meetings } = createApp(database, {
			plan,
			contract: contractOf(plan),
		});
		seedUsage(database, 1750);
		await seedMeeting(meetings, "meeting-b");
		expect((await launch(app, "meeting-b")).status).toBe(200);
		expect(reservedTotal(database)).toBe(60);
	});

	it("does not reserve twice when the same meeting is started again, and does not refuse the repeat", async () => {
		const database = createDatabase();
		const plan = planOf(60);
		const { app, meetings } = createApp(database, {
			plan,
			contract: contractOf(plan),
		});
		await seedMeeting(meetings, "meeting-a");
		expect((await launch(app, "meeting-a")).status).toBe(200);
		const repeat = await launch(app, "meeting-a");
		expect(repeat.status).toBe(409);
		expect(reservedTotal(database)).toBe(60);
	});

	it("frees the reservation and counts only the recorded minutes when the meeting's usage is recorded at its end", async () => {
		const database = createDatabase();
		const plan = planOf(60);
		const { app, meetings } = createApp(database, {
			plan,
			contract: contractOf(plan),
		});
		seedUsage(database, 55);
		await seedMeeting(meetings, "meeting-a");
		await seedMeeting(meetings, "meeting-b");
		expect((await launch(app, "meeting-a")).status).toBe(200);
		expect((await launch(app, "meeting-b")).status).toBe(403);
		const result = await finish(app, "meeting-a", {
			exitCode: 0,
			admitted: true,
			durationSeconds: 120,
			meetStreamJsonl: "",
			voiceConsentJsonl: "",
		});
		expect(result.status).toBe(200);
		expect(reservedTotal(database)).toBe(0);
		expect(usedTotal(database)).toBe(57);
		expect((await launch(app, "meeting-b")).status).toBe(200);
	});

	it("frees the reservation when the meeting finishes without usage being recorded", async () => {
		const database = createDatabase();
		const plan = planOf(60);
		const { app, meetings } = createApp(database, {
			plan,
			contract: contractOf(plan),
		});
		await seedMeeting(meetings, "meeting-a");
		await seedMeeting(meetings, "meeting-b");
		expect((await launch(app, "meeting-a")).status).toBe(200);
		expect(reservedTotal(database)).toBe(60);
		const result = await finish(app, "meeting-a", {
			exitCode: 1,
			admitted: false,
			meetStreamJsonl: "",
			voiceConsentJsonl: "",
		});
		expect(result.status).toBe(200);
		expect(reservedTotal(database)).toBe(0);
		expect(usedTotal(database)).toBe(0);
		expect((await launch(app, "meeting-b")).status).toBe(200);
	});

	it("frees the reservation when the bot start is refused after the reservation was taken", async () => {
		const database = createDatabase();
		const plan = planOf(60);
		const { app, meetings } = createApp(database, {
			plan,
			contract: contractOf(plan),
		});
		await seedMeeting(meetings, "meeting-no-participant", {
			withParticipant: false,
		});
		await seedMeeting(meetings, "meeting-a");
		expect((await launch(app, "meeting-no-participant")).status).toBe(409);
		expect(reservedTotal(database)).toBe(0);
		expect((await launch(app, "meeting-a")).status).toBe(200);
		expect(reservedTotal(database)).toBe(60);
	});

	it("admits only one of two simultaneous starts that compete for the last free minutes", async () => {
		const database = createDatabase();
		const plan = planOf(60);
		const { app, meetings } = createApp(database, {
			plan,
			contract: contractOf(plan),
		});
		seedUsage(database, 55);
		await seedMeeting(meetings, "meeting-a");
		await seedMeeting(meetings, "meeting-b");
		const responses = await Promise.all([
			launch(app, "meeting-a"),
			launch(app, "meeting-b"),
		]);
		expect(responses.map((response) => response.status).sort()).toEqual([
			200, 403,
		]);
		expect(reservedTotal(database)).toBe(60);
	});

	it("does not count a reservation of a previous contract period", async () => {
		const database = createDatabase();
		const plan = planOf(60);
		const { app, meetings } = createApp(database, {
			plan,
			contract: contractOf(plan),
		});
		database
			.prepare(
				"INSERT INTO tenant_meeting_minute_reservations (tenant_id, period_start_iso, meeting_id, reserved_minutes, expires_at_iso) VALUES (?,?,?,?,?)",
			)
			.run(
				tenant.id,
				previousPeriodStartIso,
				"meeting-previous",
				60,
				"2026-12-26T21:00:00.000Z",
			);
		await seedMeeting(meetings, "meeting-a");
		expect((await launch(app, "meeting-a")).status).toBe(200);
	});

	it("admits a start when the only reservation filling the limit has expired 24 hours after its planned end", async () => {
		const database = createDatabase();
		const plan = planOf(60);
		const { app, meetings } = createApp(database, {
			plan,
			contract: contractOf(plan),
		});
		database
			.prepare(
				"INSERT INTO tenant_meeting_minute_reservations (tenant_id, period_start_iso, meeting_id, reserved_minutes, expires_at_iso) VALUES (?,?,?,?,?)",
			)
			.run(
				tenant.id,
				periodStartIso,
				"meeting-expired",
				60,
				"2026-12-21T21:00:00.000Z",
			);
		await seedMeeting(meetings, "meeting-a");
		expect((await launch(app, "meeting-a")).status).toBe(200);
		expect(
			(
				database
					.prepare(
						"SELECT COALESCE(SUM(reserved_minutes), 0) AS total FROM tenant_meeting_minute_reservations WHERE meeting_id = ?",
					)
					.get("meeting-a") as { total: number }
			).total,
		).toBe(60);
	});

	it("does not count a reservation of another tenant", async () => {
		const database = createDatabase();
		const plan = planOf(60);
		const { app, meetings } = createApp(database, {
			plan,
			contract: contractOf(plan),
		});
		database
			.prepare(
				"INSERT INTO tenant_meeting_minute_reservations (tenant_id, period_start_iso, meeting_id, reserved_minutes, expires_at_iso) VALUES (?,?,?,?,?)",
			)
			.run(
				"tenant-other",
				periodStartIso,
				"meeting-other-tenant",
				60,
				"2026-12-26T21:00:00.000Z",
			);
		await seedMeeting(meetings, "meeting-a");
		expect((await launch(app, "meeting-a")).status).toBe(200);
	});

	it("keeps launches unlimited for a tenant without a contract and reserves nothing", async () => {
		const database = createDatabase();
		const plan = planOf(60);
		const { app, meetings } = createApp(database, {
			plan,
			contract: null,
		});
		seedUsage(database, 60);
		await seedMeeting(meetings, "meeting-a");
		await seedMeeting(meetings, "meeting-b");
		expect((await launch(app, "meeting-a")).status).toBe(200);
		expect((await launch(app, "meeting-b")).status).toBe(200);
		expect(reservedTotal(database)).toBe(0);
	});
});
