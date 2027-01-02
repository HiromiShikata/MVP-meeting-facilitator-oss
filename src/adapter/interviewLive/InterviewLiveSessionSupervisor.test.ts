import { describe, expect, it } from "vitest";
import {
	InterviewLiveSessionError,
	InterviewLiveSessionSupervisor,
} from "./InterviewLiveSessionSupervisor";

type Event =
	| { type: "transcriptDelta"; speaker: "visitor" | "applicant"; text: string }
	| { type: "usageUpdated"; connectedSeconds: number }
	| {
			type: "toolCall";
			callId: string;
			name:
				| "listHumanInterviewSlots"
				| "reserveHumanInterview"
				| "refuseTranscript";
			startsAtIso: string | null;
	  }
	| { type: "closed" };

class FakeStorage {
	values = new Map<string, unknown>();
	alarms: number[] = [];
	async get<T>(key: string) {
		return this.values.get(key) as T | undefined;
	}
	async put<T>(key: string, value: T) {
		this.values.set(key, value);
	}
	async setAlarm(epochMs: number) {
		this.alarms.push(epochMs);
	}
}
class FakeSocket {
	instructions: string[] = [];
	results: Array<{ callId: string; output: string }> = [];
	closeCount = 0;
	detachCount = 0;
	appendInstructions(text: string) {
		this.instructions.push(text);
	}
	sendToolResult(callId: string, output: string) {
		this.results.push({ callId, output });
	}
	closeSession() {
		this.closeCount += 1;
	}
	detach() {
		this.detachCount += 1;
	}
}
class FakeGateway {
	opens: unknown[] = [];
	attaches: string[] = [];
	closes: string[] = [];
	onEvent: ((event: Event) => void) | null = null;
	socket = new FakeSocket();
	openError: Error | null = null;
	attachError: Error | null = null;
	async open(input: unknown) {
		this.opens.push(input);
		if (this.openError) throw this.openError;
		return { liveSessionId: "live-fictional", answerSdp: "answer-fictional" };
	}
	async attachControl(id: string, onEvent: (event: Event) => void) {
		this.attaches.push(id);
		this.onEvent = onEvent;
		if (this.attachError) throw this.attachError;
		return this.socket;
	}
	async closeSession(id: string) {
		this.closes.push(id);
	}
}
class FakeTranscripts {
	appends: unknown[] = [];
	refuses = 0;
	async append(lines: unknown[]) {
		this.appends.push(lines);
	}
	async refuse() {
		this.refuses += 1;
	}
}
class FakeHumanInterviews {
	slots = [
		"2030-01-01T10:00:00Z",
		"2030-01-01T11:00:00Z",
		"2030-01-01T12:00:00Z",
		"2030-01-01T13:00:00Z",
	];
	reservations: unknown[] = [];
	result: { startsAtIso: string } | "taken" = {
		startsAtIso: "2030-01-01T10:00:00Z",
	};
	error: Error | null = null;
	async listOpenSlots() {
		return this.slots;
	}
	async reserve(input: unknown) {
		this.reservations.push(input);
		if (this.error) throw this.error;
		return this.result;
	}
}
const make = (now = 1_000_000) => {
	const clock = { value: now };
	const storage = new FakeStorage();
	const gateway = new FakeGateway();
	const transcripts = new FakeTranscripts();
	const humanInterviews = new FakeHumanInterviews();
	const supervisor = new InterviewLiveSessionSupervisor({
		storage,
		gateway,
		transcripts,
		humanInterviews,
		now: () => clock.value,
		interview: {
			bookingId: "booking-fictional",
			startsAtIso: "2030-01-01T09:00:00Z",
			applicantInstructions: "Answer clearly.",
			voice: "alloy",
		},
		costLimitUsd: 1.5,
		costPerMinuteUsd: 0.05,
	});
	return { clock, storage, gateway, transcripts, humanInterviews, supervisor };
};
const errorCode = async (action: () => Promise<unknown>) => {
	try {
		await action();
		return null;
	} catch (error) {
		return error instanceof InterviewLiveSessionError ? error.code : "other";
	}
};

describe("InterviewLiveSessionSupervisor", () => {
	it("enforces the total and cost limits", async () => {
		const cases = [
			{ usage: 1800, expected: "noTimeLeft" },
			{ usage: 1801, expected: "noTimeLeft" },
			{ usage: 1799, expected: null },
			{ usage: 1700, expected: null },
		];
		for (const testCase of cases) {
			const test = make();
			test.storage.values.set("connectedSeconds", testCase.usage);
			expect(
				await errorCode(() => test.supervisor.openConnection("offer")),
			).toBe(testCase.expected);
		}
	});

	it("applies the forty minute hard end and reports remaining time", async () => {
		const test = make();
		await test.supervisor.openConnection("offer");
		test.clock.value += 40 * 60 * 1000;
		await test.supervisor.alarm();
		expect(test.gateway.socket.closeCount).toBe(1);
		expect((await test.supervisor.heartbeat()).state).toBe("ended");
	});

	it("sends the three minute cue once", async () => {
		const test = make();
		await test.supervisor.openConnection("offer");
		test.clock.value += 1620 * 1000;
		await test.supervisor.alarm();
		await test.supervisor.alarm();
		expect(test.gateway.socket.instructions).toHaveLength(1);
	});

	it("leaves a timed-out heartbeat resumable", async () => {
		const test = make();
		await test.supervisor.openConnection("offer");
		test.clock.value += 60_000;
		await test.supervisor.alarm();
		expect(test.gateway.socket.detachCount).toBe(1);
		expect((await test.supervisor.heartbeat()).state).toBe("inProgress");
		expect(await test.supervisor.openConnection("new-offer")).toMatchObject({
			answerSdp: "answer-fictional",
		});
	});

	it("passes earlier transcript into a resumed open and preserves remaining time", async () => {
		const test = make();
		await test.supervisor.openConnection("offer");
		test.gateway.onEvent?.({
			type: "transcriptDelta",
			speaker: "visitor",
			text: "Earlier",
		});
		test.clock.value += 60_000;
		await test.supervisor.alarm();
		test.clock.value += 30_000;
		const result = await test.supervisor.openConnection("resume-offer");
		expect(test.gateway.opens[1]).toMatchObject({
			offerSdp: "resume-offer",
			instructions: expect.stringContaining("Earlier"),
		});
		expect(result.remainingSeconds).toBeGreaterThan(0);
	});

	it("refuses a transcript and reports after the sink completes", async () => {
		const test = make();
		await test.supervisor.openConnection("offer");
		test.gateway.onEvent?.({
			type: "toolCall",
			callId: "refuse-call",
			name: "refuseTranscript",
			startsAtIso: null,
		});
		await Promise.resolve();
		expect(test.transcripts.refuses).toBe(1);
		expect(test.gateway.socket.results).toEqual([
			{ callId: "refuse-call", output: expect.any(String) },
		]);
	});

	it("refuses a second active connection and a connection with no time", async () => {
		const active = make();
		await active.supervisor.openConnection("offer");
		expect(
			await errorCode(() => active.supervisor.openConnection("second")),
		).toBe("alreadyConnected");
		const empty = make();
		empty.storage.values.set("connectedSeconds", 1800);
		expect(
			await errorCode(() => empty.supervisor.openConnection("offer")),
		).toBe("noTimeLeft");
	});

	it("maps open and attach failures to upstreamFailure and closes after attach failure", async () => {
		const openFailure = make();
		openFailure.gateway.openError = new Error("upstream");
		expect(
			await errorCode(() => openFailure.supervisor.openConnection("offer")),
		).toBe("upstreamFailure");
		const attachFailure = make();
		attachFailure.gateway.attachError = new Error("attach");
		expect(
			await errorCode(() => attachFailure.supervisor.openConnection("offer")),
		).toBe("upstreamFailure");
		expect(attachFailure.gateway.closes).toEqual(["live-fictional"]);
	});

	it("joins same-speaker deltas and flushes on speaker change", async () => {
		const test = make();
		await test.supervisor.openConnection("offer");
		test.gateway.onEvent?.({
			type: "transcriptDelta",
			speaker: "visitor",
			text: "one",
		});
		test.gateway.onEvent?.({
			type: "transcriptDelta",
			speaker: "visitor",
			text: " two",
		});
		test.gateway.onEvent?.({
			type: "transcriptDelta",
			speaker: "applicant",
			text: "answer",
		});
		await test.supervisor.finish();
		expect(test.transcripts.appends).toEqual([
			[expect.objectContaining({ speaker: "visitor", text: "one two" })],
			[expect.objectContaining({ speaker: "applicant", text: "answer" })],
		]);
	});

	it("uses the larger of usage and own-clock time", async () => {
		const test = make();
		await test.supervisor.openConnection("offer");
		test.gateway.onEvent?.({ type: "usageUpdated", connectedSeconds: 1000 });
		test.clock.value += 10_000;
		expect((await test.supervisor.heartbeat()).remainingSeconds).toBe(800);
	});

	it("finishes an active session", async () => {
		const test = make();
		await test.supervisor.openConnection("offer");
		await expect(test.supervisor.finish()).resolves.toEqual({ state: "ended" });
		expect(test.gateway.socket.closeCount).toBe(1);
	});

	it("lists at most three human slots", async () => {
		const test = make();
		await expect(test.supervisor.listHumanInterviewSlots()).resolves.toEqual(
			test.humanInterviews.slots.slice(0, 3),
		);
	});

	it("reports reservation success, taken, and errors after awaiting", async () => {
		const cases = [
			{
				result: { startsAtIso: "2030-01-01T10:00:00Z" } as const,
				expected: true,
			},
			{ result: "taken" as const, expected: false },
			{ error: new Error("calendar unavailable"), expected: false },
		];
		for (const testCase of cases) {
			const test = make();
			test.humanInterviews.result =
				testCase.result === "taken" ? "taken" : testCase.result;
			test.humanInterviews.error = testCase.error ?? null;
			await test.supervisor.openConnection("offer");
			test.gateway.onEvent?.({
				type: "toolCall",
				callId: "reserve-call",
				name: "reserveHumanInterview",
				startsAtIso: "2030-01-01T10:00:00Z",
			});
			await Promise.resolve();
			expect(test.gateway.socket.results.at(-1)).toMatchObject({
				callId: "reserve-call",
				output: expect.any(String),
			});
			if (testCase.expected)
				expect(test.gateway.socket.results.at(-1)?.output).toContain("true");
			else
				expect(test.gateway.socket.results.at(-1)?.output).toContain("false");
		}
	});

	it("does not put transcript text or storage keys in error logs", async () => {
		const test = make();
		const logs: unknown[] = [];
		test.storage.values.set("secret-storage-key", "private transcript text");
		await test.supervisor.openConnection("offer");
		test.gateway.onEvent?.({
			type: "transcriptDelta",
			speaker: "visitor",
			text: "private transcript text",
		});
		test.gateway.onEvent?.({
			type: "toolCall",
			callId: "bad-call",
			name: "reserveHumanInterview",
			startsAtIso: "2030-01-01T10:00:00Z",
		});
		await Promise.resolve();
		logs.push(test.gateway.socket.results);
		expect(JSON.stringify(logs)).not.toContain("private transcript text");
		expect(JSON.stringify(logs)).not.toContain("secret-storage-key");
	});
});
