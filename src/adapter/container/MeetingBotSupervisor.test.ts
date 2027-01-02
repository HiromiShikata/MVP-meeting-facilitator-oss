import { describe, expect, it, vi } from "vitest";
import {
	ALARM_INTERVAL_MS,
	MeetingBotSupervisor,
	TERMINATION_GRACE_MS,
} from "./MeetingBotSupervisor";

class Storage {
	values = new Map<string, unknown>();
	alarms: number[] = [];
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

class Container {
	running = true;
	start = vi.fn().mockResolvedValue(undefined);
	monitor = vi.fn().mockImplementation(() => new Promise<void>(() => {}));
	signal = vi.fn();
	destroy = vi.fn().mockResolvedValue(undefined);
	setInactivityTimeout = vi.fn().mockResolvedValue(undefined);
}

const environment = () => ({
	FACILITATOR_URL: "https://facilitator",
	BOT_API_TOKEN: "token",
	OPENAI_API_KEY: "key",
	VOICE_COST_LIMIT_USD: "1",
	BOT_PROFILE_ENCRYPTION_KEY: "encoded",
});
const make = (
	storage: Storage,
	container: Container,
	now = 0,
	recordFailure = vi.fn().mockResolvedValue(undefined),
	environmentReader = environment,
) =>
	new MeetingBotSupervisor({
		storage,
		container,
		environment: environmentReader,
		assertProfileAvailable: vi.fn().mockResolvedValue(undefined),
		recordFailure,
		now: () => now,
	});
const input = { meetingId: "meeting", endsAt: "1970-01-01T00:00:00.000Z" };

function containsSecret(value: unknown): boolean {
	if (typeof value === "string")
		return ["token", "key", "encoded"].some((secret) => value.includes(secret));
	if (Array.isArray(value)) return value.some(containsSecret);
	if (value && typeof value === "object")
		return Object.values(value).some(containsSecret);
	return false;
}

describe("MeetingBotSupervisor", () => {
	it("stores the launch and alarm before calling the container with the exact contract values", async () => {
		const storage = new Storage();
		const container = new Container();
		const supervisor = make(storage, container);
		container.start.mockImplementationOnce(async () => {
			expect(storage.values.size).toBeGreaterThan(0);
			expect(storage.alarms.length).toBe(1);
		});
		await expect(supervisor.start(input)).resolves.toEqual({ started: true });
		expect(container.start).toHaveBeenCalledWith({
			entrypoint: [
				"/usr/bin/dumb-init",
				"--single-child",
				"--",
				"/app/facilitator/meeting-entrypoint.sh",
				"meeting",
			],
			env: environment(),
			meetingId: "meeting",
		});
		for (const value of storage.values.values())
			expect(containsSecret(value)).toBe(false);
		const second = new Container();
		expect(await make(storage, second).start(input)).toEqual({
			started: false,
		});
		expect(second.start).not.toHaveBeenCalled();
	});

	it("does not start before the deadline and renews inactivity while running", async () => {
		const storage = new Storage();
		const container = new Container();
		const supervisor = make(
			storage,
			container,
			Date.parse("1970-01-01T00:20:00.000Z"),
		);
		await supervisor.start({
			meetingId: "meeting",
			endsAt: "1970-01-01T00:00:00.000Z",
		});
		storage.alarms.length = 0;
		await supervisor.alarm();
		expect(container.signal).not.toHaveBeenCalled();
		expect(container.setInactivityTimeout).toHaveBeenCalledTimes(2);
		expect(storage.alarms.at(-1)).toBe(
			Date.parse("1970-01-01T00:20:00.000Z") + ALARM_INTERVAL_MS,
		);
	});

	it("records a resolved monitor once, finishes, and schedules no more alarms", async () => {
		const storage = new Storage();
		const container = new Container();
		let resolveMonitor!: () => void;
		container.monitor.mockImplementationOnce(
			() =>
				new Promise<void>((resolve) => {
					resolveMonitor = resolve;
				}),
		);
		const recordFailure = vi.fn().mockResolvedValue(undefined);
		const supervisor = make(storage, container, 0, recordFailure);
		await supervisor.start(input);
		const alarmCount = storage.alarms.length;
		resolveMonitor();
		await vi.waitFor(() => expect(recordFailure).toHaveBeenCalledOnce());
		await supervisor.alarm();
		expect(storage.alarms).toHaveLength(alarmCount);
	});

	it("records a rejected monitor once and never restarts on a later start", async () => {
		const storage = new Storage();
		const container = new Container();
		container.monitor.mockRejectedValueOnce(new Error("crash"));
		const recordFailure = vi.fn().mockResolvedValue(undefined);
		const supervisor = make(storage, container, 0, recordFailure);
		await expect(supervisor.start(input)).resolves.toEqual({ started: true });
		await vi.waitFor(() => expect(recordFailure).toHaveBeenCalledOnce());
		expect(await supervisor.start(input)).toEqual({ started: false });
		expect(container.start).toHaveBeenCalledOnce();
	});

	it("records a container that disappeared after eviction", async () => {
		const storage = new Storage();
		const first = new Container();
		await make(storage, first).start(input);
		const evicted = new Container();
		evicted.running = false;
		const recordFailure = vi.fn().mockResolvedValue(undefined);
		await make(storage, evicted, 0, recordFailure).alarm();
		expect(recordFailure).toHaveBeenCalledOnce();
	});

	it("retries failure recording on the next alarm and then finishes", async () => {
		const storage = new Storage();
		const first = new Container();
		await make(storage, first).start(input);
		const evicted = new Container();
		evicted.running = false;
		const recordFailure = vi
			.fn()
			.mockRejectedValueOnce(new Error("temporary"))
			.mockResolvedValue(undefined);
		const supervisor = make(storage, evicted, 0, recordFailure);
		await supervisor.alarm();
		await supervisor.alarm();
		expect(recordFailure).toHaveBeenCalledTimes(2);
		const alarms = storage.alarms.length;
		await supervisor.alarm();
		expect(recordFailure).toHaveBeenCalledTimes(2);
		expect(storage.alarms).toHaveLength(alarms);
	});

	it("signals once on stop and destroys after the termination grace", async () => {
		const storage = new Storage();
		const container = new Container();
		let now = Date.parse("1970-01-01T00:50:00.000Z");
		const supervisor = new MeetingBotSupervisor({
			storage,
			container,
			environment,
			assertProfileAvailable: vi.fn().mockResolvedValue(undefined),
			recordFailure: vi.fn().mockResolvedValue(undefined),
			now: () => now,
		});
		await supervisor.start(input);
		await supervisor.stop();
		expect(container.signal).toHaveBeenCalledTimes(1);
		expect(container.signal).toHaveBeenCalledWith(15);
		now = Date.parse("1970-01-01T00:50:00.000Z") + TERMINATION_GRACE_MS;
		await supervisor.alarm();
		expect(container.signal).toHaveBeenCalledTimes(1);
		expect(container.destroy).toHaveBeenCalledOnce();
	});

	it("does not record a failure while profile availability is pending", async () => {
		const storage = new Storage();
		const container = new Container();
		container.running = false;
		let releaseProfile!: () => void;
		const assertProfileAvailable = vi.fn().mockImplementation(
			() =>
				new Promise<void>((resolve) => {
					releaseProfile = resolve;
				}),
		);
		const recordFailure = vi.fn().mockResolvedValue(undefined);
		container.start.mockImplementationOnce(async () => {
			container.running = true;
		});
		const supervisor = new MeetingBotSupervisor({
			storage,
			container,
			environment,
			assertProfileAvailable,
			recordFailure,
			now: () => 0,
		});
		const starting = supervisor.start(input);
		await vi.waitFor(() =>
			expect(assertProfileAvailable).toHaveBeenCalledOnce(),
		);
		await supervisor.alarm();
		expect(recordFailure).not.toHaveBeenCalled();
		releaseProfile();
		await expect(starting).resolves.toEqual({ started: true });
		expect(container.start).toHaveBeenCalledOnce();
	});

	it("starts successfully when inactivity timeout renewal rejects", async () => {
		const storage = new Storage();
		const container = new Container();
		container.setInactivityTimeout.mockRejectedValueOnce(new Error("timeout"));
		const recordFailure = vi.fn().mockResolvedValue(undefined);
		const supervisor = make(storage, container, 0, recordFailure);
		await expect(supervisor.start(input)).resolves.toEqual({ started: true });
		expect(recordFailure).not.toHaveBeenCalled();
		expect(container.monitor).toHaveBeenCalledOnce();
	});

	it("does not log profile assertion secret values", async () => {
		const storage = new Storage();
		const container = new Container();
		const recordFailure = vi.fn().mockResolvedValue(undefined);
		const assertProfileAvailable = vi
			.fn()
			.mockRejectedValue(new Error("profile unavailable"));
		const consoleError = vi
			.spyOn(console, "error")
			.mockImplementation(() => {});
		try {
			await expect(
				new MeetingBotSupervisor({
					storage,
					container,
					environment,
					assertProfileAvailable,
					recordFailure,
					now: () => 0,
				}).start(input),
			).resolves.toEqual({ started: false });
			expect(consoleError).toHaveBeenCalled();
			expect(consoleError.mock.calls.flat()).not.toContain("token");
			expect(consoleError.mock.calls.flat()).not.toContain("key");
			expect(consoleError.mock.calls.flat()).not.toContain("encoded");
		} finally {
			consoleError.mockRestore();
		}
	});

	it("rejects a missing environment without storing a launch and can retry later", async () => {
		const storage = new Storage();
		const container = new Container();
		let missing = true;
		const recordFailure = vi.fn().mockResolvedValue(undefined);
		const supervisor = make(storage, container, 0, recordFailure, () => {
			if (missing) throw new Error("BOT_API_TOKEN");
			return environment();
		});
		await expect(supervisor.start(input)).rejects.toThrow("BOT_API_TOKEN");
		expect(recordFailure).toHaveBeenCalledWith("meeting");
		expect(storage.values).toHaveLength(0);
		missing = false;
		expect(await supervisor.start(input)).toEqual({ started: true });
	});

	it("records a profile error and resolves not started", async () => {
		const storage = new Storage();
		const container = new Container();
		const assertProfileAvailable = vi
			.fn()
			.mockRejectedValue(new Error("profile unavailable"));
		const recordFailure = vi.fn().mockResolvedValue(undefined);
		const supervisor = new MeetingBotSupervisor({
			storage,
			container,
			environment,
			assertProfileAvailable,
			recordFailure,
			now: () => 0,
		});
		await expect(supervisor.start(input)).resolves.toEqual({ started: false });
		expect(recordFailure).toHaveBeenCalledWith("meeting");
		expect(container.start).not.toHaveBeenCalled();
	});

	it("surfaces both the launch error and failure-recording error", async () => {
		const storage = new Storage();
		const container = new Container();
		const original = new Error("profile unavailable");
		const recording = new Error("failure recording failed");
		const recordFailure = vi.fn().mockRejectedValue(recording);
		const supervisor = new MeetingBotSupervisor({
			storage,
			container,
			environment: () => {
				throw original;
			},
			assertProfileAvailable: vi.fn().mockResolvedValue(undefined),
			recordFailure,
			now: () => 0,
		});
		const failure = await supervisor
			.start(input)
			.catch((error: unknown) => error);
		expect(failure).toBeInstanceOf(AggregateError);
		expect((failure as AggregateError).errors).toEqual(
			expect.arrayContaining([original, recording]),
		);
		expect(recordFailure).toHaveBeenCalledWith("meeting");
		expect(storage.values).toHaveLength(0);
	});

	it("records a container start failure and returns not started", async () => {
		const storage = new Storage();
		const container = new Container();
		container.start.mockRejectedValueOnce(new Error("container"));
		const recordFailure = vi.fn().mockResolvedValue(undefined);
		await expect(
			make(storage, container, 0, recordFailure).start(input),
		).resolves.toEqual({ started: false });
		expect(recordFailure).toHaveBeenCalledWith("meeting");
	});

	it("refuses a second start after stop requested before any launch", async () => {
		const storage = new Storage();
		const container = new Container();
		const supervisor = make(storage, container);
		await supervisor.stop();
		expect(await supervisor.start(input)).toEqual({ started: false });
		expect(container.start).not.toHaveBeenCalled();
	});
});
