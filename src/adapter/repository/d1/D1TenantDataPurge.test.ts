import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { TenantContract } from "../../../domain/entity/TenantContract";
import { TenantDataPurge } from "../../../domain/usecase/TenantDataPurge";
import {
	FixedClock,
	InMemoryObjectStorage,
} from "../../../domain/usecase/testDoubles";
import { createNodeSqliteDatabase } from "./nodeSqliteDatabase";
import type {
	D1RepositoryDatabase,
	D1RepositoryStatement,
} from "./D1RepositoryDatabase";
import { D1TenantContractRepository } from "./D1TenantContractRepository";
import { D1TenantDataRepository } from "./D1TenantDataRepository";
import { D1UserEmailVerificationRepository } from "./D1UserEmailVerificationRepository";

const NOW_ISO = "2027-03-28T00:00:00.000Z";
const DAY_MS = 86400000;
const daysBefore = (days: number) =>
	new Date(Date.parse(NOW_ISO) - days * DAY_MS).toISOString();
const daysAfter = (iso: string, days: number) =>
	new Date(Date.parse(iso) + days * DAY_MS).toISOString();

const createDatabase = () => {
	const database = new DatabaseSync(":memory:");
	for (const migration of readdirSync(resolve(process.cwd(), "migrations"))
		.filter((file) => file.endsWith(".sql"))
		.sort())
		database.exec(
			readFileSync(resolve(process.cwd(), "migrations", migration), "utf8"),
		);
	return { raw: database, db: createNodeSqliteDatabase(database) };
};

const contractOf = (
	tenantId: string,
	overrides: Partial<TenantContract>,
): TenantContract => ({
	tenantId,
	planId: "standard",
	status: "active",
	currentPeriodStartIso: null,
	currentPeriodEndIso: null,
	cancelRequestedAtIso: null,
	deletionScheduledAtIso: null,
	stripeCustomerId: null,
	stripeSubscriptionId: null,
	lastStripeEventAtIso: null,
	...overrides,
});

const TENANT_IDS = [
	"tenant-ended-90-days-ago",
	"tenant-ended-89-days-ago",
	"tenant-signed-up-again",
	"tenant-active",
	"tenant-without-contract",
];

const seed = async () => {
	const { raw, db } = createDatabase();
	const contracts = new D1TenantContractRepository(db);
	const storage = new InMemoryObjectStorage();
	for (const tenantId of TENANT_IDS) {
		raw
			.prepare(
				"INSERT INTO tenants (id, company_name, slug, status, created_at) VALUES (?, ?, ?, 'active', ?)",
			)
			.run(tenantId, tenantId, tenantId, daysBefore(400));
		raw
			.prepare(
				"INSERT INTO users (id, tenant_id, name, email, status, created_at) VALUES (?, ?, ?, ?, 'active', ?)",
			)
			.run(
				`user-${tenantId}`,
				tenantId,
				"user",
				`${tenantId}@example.test`,
				daysBefore(400),
			);
		raw
			.prepare(
				"INSERT INTO tenant_data_exports (id, tenant_id, requested_by_user_id, status, object_key, requested_at_iso) VALUES (?, ?, ?, 'ready', ?, ?)",
			)
			.run(
				`export-${tenantId}`,
				tenantId,
				`user-${tenantId}`,
				`tenant-exports/${tenantId}/export.json`,
				daysBefore(1),
			);
		raw
			.prepare(
				"INSERT INTO meeting_facilitators (id, tenant_id, name, purpose, invite_email, voice, is_default, icon_key, camera_image_key, lines_json, facilitation_json, join_condition, join_timing, consent_criterion) VALUES (?, ?, 'f', 'p', 'i@example.test', 'v', 0, ?, NULL, '[]', '{}', 'j', 't', 'c')",
			)
			.run(`facilitator-${tenantId}`, tenantId, `icons/${tenantId}.png`);
		await storage.put(
			`tenant-exports/${tenantId}/export.json`,
			new TextEncoder().encode("x").buffer,
			"application/json",
		);
		await storage.put(
			`icons/${tenantId}.png`,
			new TextEncoder().encode("x").buffer,
			"image/png",
		);
	}
	await contracts.save(
		contractOf("tenant-ended-90-days-ago", {
			status: "ended",
			deletionScheduledAtIso: daysAfter(daysBefore(90), 90),
		}),
	);
	await contracts.save(
		contractOf("tenant-ended-89-days-ago", {
			status: "ended",
			deletionScheduledAtIso: daysAfter(daysBefore(89), 90),
		}),
	);
	await contracts.save(
		contractOf("tenant-signed-up-again", {
			status: "ended",
			deletionScheduledAtIso: daysAfter(daysBefore(90), 90),
		}),
	);
	await contracts.save(
		contractOf("tenant-signed-up-again", {
			status: "active",
			deletionScheduledAtIso: null,
		}),
	);
	await contracts.save(contractOf("tenant-active", { status: "active" }));
	return { raw, db, storage, contracts };
};

const rowCounts = (
	raw: DatabaseSync,
	tenantId: string,
): Record<string, number> => ({
	tenants: (
		raw
			.prepare("SELECT COUNT(*) AS n FROM tenants WHERE id = ?")
			.get(tenantId) as { n: number }
	).n,
	users: (
		raw
			.prepare("SELECT COUNT(*) AS n FROM users WHERE tenant_id = ?")
			.get(tenantId) as { n: number }
	).n,
	tenant_data_exports: (
		raw
			.prepare(
				"SELECT COUNT(*) AS n FROM tenant_data_exports WHERE tenant_id = ?",
			)
			.get(tenantId) as { n: number }
	).n,
	meeting_facilitators: (
		raw
			.prepare(
				"SELECT COUNT(*) AS n FROM meeting_facilitators WHERE tenant_id = ?",
			)
			.get(tenantId) as { n: number }
	).n,
	tenant_contracts: (
		raw
			.prepare("SELECT COUNT(*) AS n FROM tenant_contracts WHERE tenant_id = ?")
			.get(tenantId) as { n: number }
	).n,
});

describe("TenantDataPurge with the D1 repositories", () => {
	it("purges only the tenant whose deletion date has come, with its rows and objects", async () => {
		const { raw, db, storage, contracts } = await seed();
		const before = Object.fromEntries(
			TENANT_IDS.map((tenantId) => [tenantId, rowCounts(raw, tenantId)]),
		);
		const objectKeysBefore = [...storage.objects.keys()].sort();

		const result = await TenantDataPurge({
			listTenantIdsDueForDeletion: (nowIso) =>
				contracts.listTenantIdsDueForDeletion(nowIso),
			tenantData: new D1TenantDataRepository(db),
			objectStorage: storage,
			userEmailVerifications: new D1UserEmailVerificationRepository(db),
			clock: new FixedClock(NOW_ISO),
		});

		expect(result).toEqual({ purgedTenantIds: ["tenant-ended-90-days-ago"] });
		expect(rowCounts(raw, "tenant-ended-90-days-ago")).toEqual({
			tenants: 0,
			users: 0,
			tenant_data_exports: 0,
			meeting_facilitators: 0,
			tenant_contracts: 0,
		});
		for (const tenantId of TENANT_IDS.slice(1))
			expect(rowCounts(raw, tenantId), tenantId).toEqual(before[tenantId]);
		expect([...storage.objects.keys()].sort()).toEqual(
			objectKeysBefore.filter(
				(key) => !key.includes("tenant-ended-90-days-ago"),
			),
		);
	});

	it("keeps the rows of a tenant whose object failed, and finishes it on the next run", async () => {
		const { raw, db, storage, contracts } = await seed();
		const failingKey = "tenant-exports/tenant-ended-90-days-ago/export.json";
		storage.failingKeys.add(failingKey);
		const deps = {
			listTenantIdsDueForDeletion: (nowIso: string) =>
				contracts.listTenantIdsDueForDeletion(nowIso),
			tenantData: new D1TenantDataRepository(db),
			objectStorage: storage,
			userEmailVerifications: new D1UserEmailVerificationRepository(db),
			clock: new FixedClock(NOW_ISO),
		};

		await expect(TenantDataPurge(deps)).rejects.toBeInstanceOf(AggregateError);
		expect(rowCounts(raw, "tenant-ended-90-days-ago").users).toBe(1);
		expect(storage.objects.has("icons/tenant-ended-90-days-ago.png")).toBe(
			false,
		);

		storage.failingKeys.clear();
		expect(await TenantDataPurge(deps)).toEqual({
			purgedTenantIds: ["tenant-ended-90-days-ago"],
		});
		expect(rowCounts(raw, "tenant-ended-90-days-ago").users).toBe(0);
		expect(storage.objects.has(failingKey)).toBe(false);
	});
});

const seedVerificationScenario = async () => {
	const { raw, db } = createDatabase();
	const contracts = new D1TenantContractRepository(db);
	for (const tenantId of ["tenant-ended", "tenant-other"])
		raw
			.prepare(
				"INSERT INTO tenants (id, company_name, slug, status, created_at) VALUES (?, ?, ?, 'active', ?)",
			)
			.run(tenantId, tenantId, tenantId, daysBefore(400));
	for (const [id, tenantId, email] of [
		["u-ended", "tenant-ended", "Ended.User@Example.test"],
		["u-shared-ended", "tenant-ended", "shared@example.test"],
		["u-other", "tenant-other", "SHARED@example.test"],
	])
		raw
			.prepare(
				"INSERT INTO users (id, tenant_id, name, email, status, created_at) VALUES (?, ?, 'user', ?, 'active', ?)",
			)
			.run(id, tenantId, email, daysBefore(400));
	await contracts.save(
		contractOf("tenant-ended", {
			status: "ended",
			deletionScheduledAtIso: daysBefore(1),
		}),
	);
	await contracts.save(contractOf("tenant-other", { status: "active" }));
	for (const [id, email, signedUpAtIso] of [
		["signed-up-ended", "ended.user@example.test", daysBefore(300)],
		["unsigned-ended", "ENDED.user@example.test", null],
		["shared", "Shared@Example.test", null],
		["stranger", "stranger@example.test", null],
	])
		raw
			.prepare(
				"INSERT INTO user_email_verifications (id, email, code_hash, expires_at_iso, last_sent_at_iso, failed_attempt_count, used_at_iso, signed_up_at_iso) VALUES (?, ?, 'code-hash', ?, ?, 0, NULL, ?)",
			)
			.run(id, email, daysBefore(300), daysBefore(300), signedUpAtIso);
	return { raw, db, contracts };
};

const verificationIds = (raw: DatabaseSync): string[] =>
	(
		raw
			.prepare("SELECT id FROM user_email_verifications ORDER BY id")
			.all() as Array<{ id: string }>
	).map((row) => row.id);

const userCountOf = (raw: DatabaseSync, tenantId: string): number =>
	(
		raw
			.prepare("SELECT COUNT(*) AS n FROM users WHERE tenant_id = ?")
			.get(tenantId) as { n: number }
	).n;

const failingOnRun = (
	statement: D1RepositoryStatement,
): D1RepositoryStatement => ({
	...statement,
	bind: (...values: unknown[]) => failingOnRun(statement.bind(...values)),
	run: async () => {
		throw new Error("delete failed for tenants");
	},
});

describe("TenantDataPurge verification rows with the D1 repositories", () => {
	it("deletes the verification rows of a purged tenant's user emails, ignoring case, and keeps the row of an email an active tenant still holds", async () => {
		const { raw, db, contracts } = await seedVerificationScenario();

		expect(
			await TenantDataPurge({
				listTenantIdsDueForDeletion: (nowIso) =>
					contracts.listTenantIdsDueForDeletion(nowIso),
				tenantData: new D1TenantDataRepository(db),
				objectStorage: new InMemoryObjectStorage(),
				userEmailVerifications: new D1UserEmailVerificationRepository(db),
				clock: new FixedClock(NOW_ISO),
			}),
		).toEqual({ purgedTenantIds: ["tenant-ended"] });
		expect(verificationIds(raw)).toEqual(["shared", "stranger"]);
	});

	it("deletes a shared email's verification rows once both tenants holding that email are purged in the same run", async () => {
		const { raw, db, contracts } = await seedVerificationScenario();
		await contracts.save(
			contractOf("tenant-other", {
				status: "ended",
				deletionScheduledAtIso: daysBefore(1),
			}),
		);

		const result = await TenantDataPurge({
			listTenantIdsDueForDeletion: (nowIso) =>
				contracts.listTenantIdsDueForDeletion(nowIso),
			tenantData: new D1TenantDataRepository(db),
			objectStorage: new InMemoryObjectStorage(),
			userEmailVerifications: new D1UserEmailVerificationRepository(db),
			clock: new FixedClock(NOW_ISO),
		});
		expect(result.purgedTenantIds.sort()).toEqual([
			"tenant-ended",
			"tenant-other",
		]);
		expect(verificationIds(raw)).toEqual(["stranger"]);
	});

	it("deletes the verification rows on the next run after a partial failure that left the tenant's users deleted and its contract in place", async () => {
		const { raw, db, contracts } = await seedVerificationScenario();
		let failContractDelete = true;
		const flakyDb: D1RepositoryDatabase = {
			prepare: (query) => {
				const statement = db.prepare(query);
				return failContractDelete &&
					query.startsWith("DELETE FROM tenant_contracts ")
					? failingOnRun(statement)
					: statement;
			},
		};
		const depsOn = (database: D1RepositoryDatabase) => ({
			listTenantIdsDueForDeletion: (nowIso: string) =>
				contracts.listTenantIdsDueForDeletion(nowIso),
			tenantData: new D1TenantDataRepository(database),
			objectStorage: new InMemoryObjectStorage(),
			userEmailVerifications: new D1UserEmailVerificationRepository(db),
			clock: new FixedClock(NOW_ISO),
		});

		await expect(TenantDataPurge(depsOn(flakyDb))).rejects.toBeInstanceOf(
			AggregateError,
		);
		expect(userCountOf(raw, "tenant-ended")).toBe(0);

		failContractDelete = false;
		expect(await TenantDataPurge(depsOn(db))).toEqual({
			purgedTenantIds: ["tenant-ended"],
		});
		expect(verificationIds(raw)).toEqual(["shared", "stranger"]);
	});
});

describe("TenantDataPurge removes meeting minute reservations", () => {
	it("deletes the reservations of the purged tenant and keeps the others", async () => {
		const { raw, db, storage, contracts } = await seed();
		for (const tenantId of ["tenant-ended-90-days-ago", "tenant-active"])
			raw
				.prepare(
					"INSERT INTO tenant_meeting_minute_reservations (tenant_id, period_start_iso, meeting_id, reserved_minutes, expires_at_iso) VALUES (?, ?, ?, ?, ?)",
				)
				.run(
					tenantId,
					"2026-12-01T00:00:00.000Z",
					`meeting-${tenantId}`,
					60,
					"2026-12-29T00:00:00.000Z",
				);

		const result = await TenantDataPurge({
			listTenantIdsDueForDeletion: (nowIso) =>
				contracts.listTenantIdsDueForDeletion(nowIso),
			tenantData: new D1TenantDataRepository(db),
			objectStorage: storage,
			userEmailVerifications: new D1UserEmailVerificationRepository(db),
			clock: new FixedClock(NOW_ISO),
		});

		expect(result).toEqual({ purgedTenantIds: ["tenant-ended-90-days-ago"] });
		const reservationCount = (tenantId: string) =>
			(
				raw
					.prepare(
						"SELECT COUNT(*) AS n FROM tenant_meeting_minute_reservations WHERE tenant_id = ?",
					)
					.get(tenantId) as { n: number }
			).n;
		expect(reservationCount("tenant-ended-90-days-ago")).toBe(0);
		expect(reservationCount("tenant-active")).toBe(1);
	});
});

describe("TenantDataPurge recording uploads with the D1 repositories", () => {
	it("aborts the unfinished uploads of the purged tenant, then deletes its upload rows", async () => {
		const { raw, db, storage, contracts } = await seed();
		const meetings = [
			["meeting-ended", "tenant-ended-90-days-ago", "upload-ended", 0],
			["meeting-active", "tenant-active", "upload-active", 0],
		] as const;
		for (const [meetingId, tenantId, uploadId] of meetings) {
			raw
				.prepare(
					"INSERT INTO meetings (id, tenant_id, organization_id, calendar_event_id, title, starts_at, ends_at, meet_url, status, facilitator_id) VALUES (?, ?, 'organization-root', ?, 'meeting', '2026-12-01T00:00:00.000Z', '2026-12-01T01:00:00.000Z', 'https://meet.example.test/meeting', 'recordingAndTranscribing', NULL)",
				)
				.run(meetingId, tenantId, `event-${meetingId}`);
			raw
				.prepare(
					"INSERT INTO meeting_recording_uploads (meeting_id, upload_id, object_key, size_bytes, completed) VALUES (?, ?, ?, 3, 0)",
				)
				.run(meetingId, uploadId, `meetings/${meetingId}/recording.mp4`);
			storage.multipartUploads.set(uploadId, {
				key: `meetings/${meetingId}/recording.mp4`,
				parts: new Map(),
			});
		}

		const result = await TenantDataPurge({
			listTenantIdsDueForDeletion: (nowIso) =>
				contracts.listTenantIdsDueForDeletion(nowIso),
			tenantData: new D1TenantDataRepository(db),
			objectStorage: storage,
			userEmailVerifications: new D1UserEmailVerificationRepository(db),
			clock: new FixedClock(NOW_ISO),
		});

		expect(result).toEqual({ purgedTenantIds: ["tenant-ended-90-days-ago"] });
		expect([...storage.multipartUploads.keys()]).toEqual(["upload-active"]);
		const uploadCount = (meetingId: string) =>
			(
				raw
					.prepare(
						"SELECT COUNT(*) AS n FROM meeting_recording_uploads WHERE meeting_id = ?",
					)
					.get(meetingId) as { n: number }
			).n;
		expect(uploadCount("meeting-ended")).toBe(0);
		expect(uploadCount("meeting-active")).toBe(1);
	});
});
