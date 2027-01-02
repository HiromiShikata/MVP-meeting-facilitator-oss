import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Interview } from "../../../domain/entity/Interview";
import type { InterviewApplicant } from "../../../domain/entity/InterviewApplicant";
import type { InterviewConnection } from "../../../domain/entity/InterviewConnection";
import type { InterviewReport } from "../../../domain/entity/InterviewReport";
import type { InterviewTranscriptLine } from "../../../domain/entity/InterviewTranscriptLine";
import { D1InterviewApplicantRepository } from "./D1InterviewApplicantRepository";
import { D1InterviewConnectionRepository } from "./D1InterviewConnectionRepository";
import { D1InterviewReportRepository } from "./D1InterviewReportRepository";
import { D1InterviewRepository } from "./D1InterviewRepository";
import { D1InterviewTranscriptRepository } from "./D1InterviewTranscriptRepository";
import type {
	D1RepositoryDatabase,
	D1RepositoryStatement,
} from "./D1RepositoryDatabase";

class SqliteD1Database implements D1RepositoryDatabase {
	constructor(private readonly database: DatabaseSync) {}

	prepare(query: string): D1RepositoryStatement {
		const statement = this.database.prepare(query);
		let values: unknown[] = [];
		const bound: D1RepositoryStatement = {
			bind: (...args: unknown[]) => {
				values = args;
				return bound;
			},
			all: async <T = Record<string, unknown>>() => ({
				results: statement.all(...values) as T[],
			}),
			first: async <T = Record<string, unknown>>() =>
				(statement.get(...values) as T | undefined) ?? null,
			run: async () => statement.run(...values),
		};
		return bound;
	}
}

const createDatabase = () => {
	const database = new DatabaseSync(":memory:");
	database.exec("PRAGMA foreign_keys = ON");
	for (const migration of readdirSync(resolve(process.cwd(), "migrations"))
		.filter((file) => file.endsWith(".sql"))
		.sort())
		database.exec(
			readFileSync(resolve(process.cwd(), "migrations", migration), "utf8"),
		);
	return new SqliteD1Database(database);
};

const applicant: InterviewApplicant = {
	slug: "applicant-a",
	name: "Fictional Applicant",
	role: "Sample role",
	photoKey: "photos/applicant-a.webp",
	voice: "sample-voice",
	instructions: "sample instructions",
	facts: "sample facts",
};

const interview: Interview = {
	bookingId: "booking-1",
	applicantSlug: "applicant-a",
	startsAtIso: "2027-01-19T10:00:00.000Z",
	tokenHash: "hash-1",
	status: "scheduled",
	endReason: null,
	deviceClaimHash: null,
	transcriptRefusedAt: null,
	humanInterviewStartsAtIso: null,
};

const line = (sequence: number): InterviewTranscriptLine => ({
	bookingId: "booking-1",
	sequence,
	speaker: sequence % 2 === 0 ? "visitor" : "applicant",
	text: `sample line ${sequence}`,
	spokenAtIso: `2027-01-19T10:0${sequence}:00.000Z`,
});

const report: InterviewReport = {
	bookingId: "booking-1",
	refused: false,
	to: "reviewer@example.test",
	subject: "interview summary",
	bodyText: "sample body",
	mailedAtIso: null,
};

const setup = async () => {
	const db = createDatabase();
	await new D1InterviewApplicantRepository(db).save(applicant);
	await new D1InterviewRepository(db).save(interview);
	return db;
};

describe("D1 interview repositories on the real migration", () => {
	it("round-trips applicants, including an absent photo", async () => {
		const db = createDatabase();
		const repository = new D1InterviewApplicantRepository(db);
		await repository.save(applicant);
		await repository.save({
			...applicant,
			role: "Updated role",
			photoKey: null,
		});
		expect(await repository.findBySlug("applicant-a")).toEqual({
			...applicant,
			role: "Updated role",
			photoKey: null,
		});
		expect(await repository.findBySlug("missing")).toBeNull();
	});

	it("finds interviews by booking id and token hash and keeps the latest save", async () => {
		const db = await setup();
		const repository = new D1InterviewRepository(db);
		expect(await repository.findByBookingId("booking-1")).toEqual(interview);
		expect(await repository.findByTokenHash("hash-1")).toEqual(interview);
		await repository.save({
			...interview,
			startsAtIso: "2027-01-19T11:00:00.000Z",
			humanInterviewStartsAtIso: "2027-01-20T10:00:00.000Z",
			endReason: "completed",
		});
		expect(await repository.findByBookingId("booking-1")).toMatchObject({
			startsAtIso: "2027-01-19T11:00:00.000Z",
			humanInterviewStartsAtIso: "2027-01-20T10:00:00.000Z",
			endReason: "completed",
		});
		expect(await repository.findByTokenHash("missing")).toBeNull();
	});

	it("lets exactly one of two concurrent claims succeed", async () => {
		const db = await setup();
		const repository = new D1InterviewRepository(db);
		const results = await Promise.all([
			repository.claimDevice("booking-1", "device-a"),
			repository.claimDevice("booking-1", "device-b"),
		]);
		expect(results.filter(Boolean)).toHaveLength(1);
		const stored = await repository.findByBookingId("booking-1");
		expect(stored?.status).toBe("inProgress");
		expect(["device-a", "device-b"]).toContain(stored?.deviceClaimHash);
	});

	it("refuses a claim once a device holds the interview", async () => {
		const db = await setup();
		const repository = new D1InterviewRepository(db);
		expect(await repository.claimDevice("booking-1", "device-a")).toBe(true);
		expect(await repository.claimDevice("booking-1", "device-a")).toBe(false);
		expect(await repository.claimDevice("booking-1", "device-b")).toBe(false);
		expect(
			(await repository.findByBookingId("booking-1"))?.deviceClaimHash,
		).toBe("device-a");
	});

	it("saves and lists connections per live session", async () => {
		const db = await setup();
		const repository = new D1InterviewConnectionRepository(db);
		const first: InterviewConnection = {
			bookingId: "booking-1",
			liveSessionId: "live-1",
			connectedAtIso: "2027-01-19T10:00:05.000Z",
			disconnectedAtIso: null,
			connectedSeconds: 0,
		};
		await repository.save(first);
		await repository.save({
			...first,
			disconnectedAtIso: "2027-01-19T10:05:00.000Z",
			connectedSeconds: 295,
		});
		expect(await repository.listByBookingId("booking-1")).toEqual([
			{
				...first,
				disconnectedAtIso: "2027-01-19T10:05:00.000Z",
				connectedSeconds: 295,
			},
		]);
		expect(await repository.listByBookingId("booking-2")).toEqual([]);
	});

	it("appends transcript lines in order and deletes every line of the interview", async () => {
		const db = await setup();
		const repository = new D1InterviewTranscriptRepository(db);
		await repository.append("booking-1", [line(1), line(2)]);
		await repository.append("booking-1", [line(3)]);
		expect(await repository.listByBookingId("booking-1")).toEqual([
			line(1),
			line(2),
			line(3),
		]);
		await repository.deleteByBookingId("booking-1");
		expect(await repository.listByBookingId("booking-1")).toEqual([]);
	});

	it("keeps a sent time once set and lets only one markSent succeed", async () => {
		const db = await setup();
		const repository = new D1InterviewReportRepository(db);
		await repository.save(report);
		expect(await repository.listUnsent()).toEqual([report]);
		const results = await Promise.all([
			repository.markSent("booking-1", "2027-01-19T10:06:00.000Z"),
			repository.markSent("booking-1", "2027-01-19T10:06:00.000Z"),
		]);
		expect(results.filter(Boolean)).toHaveLength(1);
		await repository.save({ ...report, bodyText: "edited body" });
		const stored = await repository.findByBookingId("booking-1");
		expect(stored).toEqual({
			...report,
			bodyText: "edited body",
			mailedAtIso: "2027-01-19T10:06:00.000Z",
		});
		expect(await repository.listUnsent()).toEqual([]);
		expect(
			await repository.markSent("booking-1", "2027-01-19T11:00:00.000Z"),
		).toBe(false);
	});

	it("stores a refused report with its transcript-refused flag", async () => {
		const db = await setup();
		const repository = new D1InterviewReportRepository(db);
		await repository.save({ ...report, refused: true });
		expect(await repository.findByBookingId("booking-1")).toMatchObject({
			refused: true,
		});
	});
});
