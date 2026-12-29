import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { D1MeetingRepository } from "../repository/d1/D1MeetingRepository";
import type {
	D1RepositoryDatabase,
	D1RepositoryStatement,
} from "../repository/d1/D1RepositoryDatabase";
import { MeetingBotDurableObject } from "./MeetingBotDurableObject";

const environmentValues = {
	FACILITATOR_URL: "https://facilitator.example",
	BOT_API_TOKEN: "bot-token",
	OPENAI_API_KEY: "openai-key",
	VOICE_COST_LIMIT_USD: "1",
	BOT_PROFILE_ENCRYPTION_KEY: "profile-key",
};

type MeetingRow = {
	id: string;
	tenant_id: string;
	organization_id: string;
	calendar_event_id: string;
	title: string;
	starts_at: string;
	ends_at: string;
	meet_url: string;
	status: string;
	facilitator_id: string | null;
};

const scheduledMeeting: MeetingRow = {
	id: "meeting-1",
	tenant_id: "tenant-1",
	organization_id: "organization-1",
	calendar_event_id: "event-1",
	title: "Meeting",
	starts_at: "2026-12-28T12:00:00Z",
	ends_at: "2026-12-28T13:00:00Z",
	meet_url: "https://meet.example/meeting-1",
	status: "scheduled",
	facilitator_id: null,
};

class Storage {
	private readonly values = new Map<string, unknown>();
	readonly alarms: number[] = [];

	async get<T>(key: string) {
		return this.values.get(key) as T | undefined;
	}
	async put<T>(key: string, value: T) {
		this.values.set(key, value);
	}
	async setAlarm(time: number) {
		this.alarms.push(time);
	}
}

class SqliteD1Database implements D1RepositoryDatabase {
	constructor(private readonly database: DatabaseSync) {}
	prepare(query: string): D1RepositoryStatement {
		const statement = this.database.prepare(query);
		let values: unknown[] = [];
		const prepared: D1RepositoryStatement = {
			bind: (...parameters: unknown[]) => {
				values = parameters;
				return prepared;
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
		return prepared;
	}
}

const createDatabase = (meeting: MeetingRow | null = scheduledMeeting) => {
	const sqlite = new DatabaseSync(":memory:");
	for (const migration of readdirSync(resolve(process.cwd(), "migrations"))
		.filter((file) => file.endsWith(".sql"))
		.sort())
		sqlite.exec(
			readFileSync(resolve(process.cwd(), "migrations", migration), "utf8"),
		);
	if (meeting)
		sqlite
			.prepare(
				"INSERT INTO meetings (id, tenant_id, organization_id, calendar_event_id, title, starts_at, ends_at, meet_url, status, facilitator_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
			)
			.run(
				meeting.id,
				meeting.tenant_id,
				meeting.organization_id,
				meeting.calendar_event_id,
				meeting.title,
				meeting.starts_at,
				meeting.ends_at,
				meeting.meet_url,
				meeting.status,
				meeting.facilitator_id,
			);
	const db = new SqliteD1Database(sqlite);
	return { db, meetings: new D1MeetingRepository(db), sqlite };
};

const createContext = (profileAvailable = true) => {
	const storage = new Storage();
	const events: string[] = [];
	const container = {
		running: false,
		images: { bot: "bot-image" },
		start: vi.fn(async () => {
			events.push("start");
			container.running = true;
		}),
		monitor: vi.fn(() => new Promise<void>(() => {})),
		signal: vi.fn(),
		destroy: vi.fn(async () => {}),
		setInactivityTimeout: vi.fn(async () => {}),
		interceptOutboundHttp: vi.fn(async () => {
			events.push("intercept");
		}),
	};
	const database = createDatabase();
	const context = {
		storage,
		container,
		exports: {
			BotProfileOutbound: vi.fn(() => "profile-outbound"),
		},
	};
	const env = {
		DB: database.db,
		BOT_PROFILES: {
			head: vi.fn(async () => (profileAvailable ? {} : null)),
		},
		...environmentValues,
	};
	return { context, env, container, database, events };
};

const request = (path: string, init?: RequestInit) =>
	new Request(`https://worker.example${path}`, init);

describe("MeetingBotDurableObject", () => {
	it("wires the container launch and runs the alarm", async () => {
		const fixture = createContext();
		const object = new MeetingBotDurableObject(
			fixture.context as never,
			fixture.env as never,
		);

		const response = await object.fetch(
			request("/start", {
				method: "POST",
				body: JSON.stringify({
					meetingId: "meeting-1",
					endsAt: "2026-12-28T13:00:00Z",
				}),
			}),
		);

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ started: true });
		expect(fixture.events).toEqual(["intercept", "start"]);
		expect(fixture.context.exports.BotProfileOutbound).toHaveBeenCalledWith({
			props: {},
		});
		expect(fixture.container.start).toHaveBeenCalledWith({
			image: "bot-image",
			instance: "standard-4",
			enableInternet: true,
			entrypoint: [
				"/usr/bin/dumb-init",
				"--single-child",
				"--",
				"/app/facilitator/meeting-entrypoint.sh",
				"meeting-1",
			],
			env: environmentValues,
		});
		expect(Object.keys(fixture.container.start.mock.calls[0][0].env)).toEqual([
			"FACILITATOR_URL",
			"BOT_API_TOKEN",
			"OPENAI_API_KEY",
			"VOICE_COST_LIMIT_USD",
			"BOT_PROFILE_ENCRYPTION_KEY",
		]);

		await object.alarm();
		expect(fixture.container.setInactivityTimeout).toHaveBeenCalled();
		expect(fixture.context.storage.alarms.length).toBeGreaterThan(1);
	});

	it("rejects every missing environment value without starting or exposing other values", async () => {
		const consoleError = vi
			.spyOn(console, "error")
			.mockImplementation(() => {});
		const names = Object.keys(environmentValues) as Array<
			keyof typeof environmentValues
		>;
		for (const missing of names) {
			const fixture = createContext();
			const env = { ...fixture.env } as Record<string, unknown>;
			delete env[missing];
			const object = new MeetingBotDurableObject(
				fixture.context as never,
				env as never,
			);

			await expect(
				object.fetch(
					request("/start", {
						method: "POST",
						body: JSON.stringify({
							meetingId: "meeting-1",
							endsAt: "2026-12-28T13:00:00Z",
						}),
					}),
				),
			).rejects.toThrow(`Missing ${missing}`);
			expect(fixture.container.start).not.toHaveBeenCalled();
			for (const value of Object.values(environmentValues))
				expect(
					(await fixture.context.storage.get("launch")) ?? "",
				).not.toContain(value);
		}
		expect(consoleError).not.toHaveBeenCalled();
		consoleError.mockRestore();
	});

	it("records an unavailable profile as failed and does not start", async () => {
		const fixture = createContext(false);
		const object = new MeetingBotDurableObject(
			fixture.context as never,
			fixture.env as never,
		);

		const response = await object.fetch(
			request("/start", {
				method: "POST",
				body: JSON.stringify({
					meetingId: "meeting-1",
					endsAt: "2026-12-28T13:00:00Z",
				}),
			}),
		);

		expect(await response.json()).toEqual({ started: false });
		expect(fixture.container.start).not.toHaveBeenCalled();
		expect(
			(await fixture.database.meetings.findById("meeting-1"))?.status,
		).toBe("failed");
	});

	it("records a container start failure as failed through the real failure record", async () => {
		const fixture = createContext();
		fixture.container.start.mockRejectedValueOnce(
			new Error("container start failed"),
		);
		const object = new MeetingBotDurableObject(
			fixture.context as never,
			fixture.env as never,
		);
		const response = await object.fetch(
			request("/start", {
				method: "POST",
				body: JSON.stringify({
					meetingId: "meeting-1",
					endsAt: "2026-12-28T13:00:00Z",
				}),
			}),
		);
		expect(await response.json()).toEqual({ started: false });
		expect(
			(await fixture.database.meetings.findById("meeting-1"))?.status,
		).toBe("failed");
	});

	it("records an abnormal container end as failed through the real failure record", async () => {
		const fixture = createContext();
		fixture.container.monitor.mockRejectedValueOnce(
			new Error("container crashed"),
		);
		const object = new MeetingBotDurableObject(
			fixture.context as never,
			fixture.env as never,
		);
		await object.fetch(
			request("/start", {
				method: "POST",
				body: JSON.stringify({
					meetingId: "meeting-1",
					endsAt: "2026-12-28T13:00:00Z",
				}),
			}),
		);
		await vi.waitFor(async () =>
			expect(
				(await fixture.database.meetings.findById("meeting-1"))?.status,
			).toBe("failed"),
		);
	});

	it("stops a running container and returns the endpoint statuses", async () => {
		const fixture = createContext();
		const object = new MeetingBotDurableObject(
			fixture.context as never,
			fixture.env as never,
		);
		await object.fetch(
			request("/start", {
				method: "POST",
				body: JSON.stringify({
					meetingId: "meeting-1",
					endsAt: "2026-12-28T13:00:00Z",
				}),
			}),
		);

		const stopResponse = await object.fetch(
			request("/stop", { method: "POST" }),
		);
		expect(stopResponse.status).toBe(204);
		expect(fixture.container.signal).toHaveBeenCalledWith(15);
		expect((await object.fetch(request("/other"))).status).toBe(404);
	});
});
