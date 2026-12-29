import { describe, expect, it } from "vitest";
import {
	OperatorErrorNotify,
	OperatorErrorDailySummaryFlush,
} from "./OperatorErrorNotify";
import { InMemoryOperatorErrorStateRepository } from "./testDoubles";

const setup = () => {
	const sent: Array<{ to: string; subject: string; text: string }> = [];
	const deps = {
		mailSender: {
			send: async (input: { to: string; subject: string; text: string }) => {
				sent.push(input);
			},
		},
		operatorEmail: "ops@example.com",
		states: new InMemoryOperatorErrorStateRepository(),
	};
	return { sent, deps };
};

const failure = (message: string) => {
	const error = new TypeError(message);
	return error;
};

describe("OperatorErrorNotify", () => {
	it("sends the first occurrence of a kind at once and leaves the rest for the daily summary", async () => {
		const { sent, deps } = setup();
		const input = {
			method: "POST",
			routePath: "/api/tenant/data-exports",
			error: failure("password=hunter2 for a@example.com"),
			occurredAtIso: "2026-12-28T10:00:00.000Z",
		};
		await OperatorErrorNotify(deps, input);
		await OperatorErrorNotify(deps, {
			...input,
			occurredAtIso: "2026-12-28T11:00:00.000Z",
		});
		await OperatorErrorNotify(deps, {
			...input,
			occurredAtIso: "2026-12-28T12:00:00.000Z",
		});

		expect(sent).toHaveLength(1);
		expect(sent[0]?.to).toBe("ops@example.com");
		expect(sent[0]?.subject).toContain("TypeError");
		expect(sent[0]?.text).toContain("/api/tenant/data-exports");
		expect(sent[0]?.text).not.toContain("hunter2");
		expect(sent[0]?.text).not.toContain("a@example.com");
	});

	it("sends one summary per kind and day with counts, and a second flush sends nothing", async () => {
		const { sent, deps } = setup();
		const base = {
			method: "GET",
			routePath: "/api/tenant/audit-logs",
			error: failure("x"),
		};
		await OperatorErrorNotify(deps, {
			...base,
			occurredAtIso: "2026-12-28T10:00:00.000Z",
		});
		await OperatorErrorNotify(deps, {
			...base,
			occurredAtIso: "2026-12-28T11:00:00.000Z",
		});
		await OperatorErrorNotify(deps, {
			...base,
			occurredAtIso: "2026-12-28T23:59:00.000Z",
		});
		await OperatorErrorNotify(deps, {
			...base,
			error: new RangeError("y"),
			occurredAtIso: "2026-12-28T12:00:00.000Z",
		});
		sent.length = 0;

		await OperatorErrorDailySummaryFlush(deps, {
			nowIso: "2026-12-29T00:05:00.000Z",
		});
		expect(sent).toHaveLength(2);
		expect(sent.map((mail) => mail.text).join("\n")).toContain(
			"2026-12-28（UTC）: 3 件",
		);
		expect(sent.map((mail) => mail.text).join("\n")).toContain(
			"2026-12-28（UTC）: 1 件",
		);
		const afterFirst = sent.length;
		await OperatorErrorDailySummaryFlush(deps, {
			nowIso: "2026-12-29T00:10:00.000Z",
		});
		expect(sent).toHaveLength(afterFirst);
	});

	it("does not count today's occurrences in a flush of today", async () => {
		const { sent, deps } = setup();
		const input = {
			method: "GET",
			routePath: "/api/tenant/audit-logs",
			error: failure("x"),
		};
		await OperatorErrorNotify(deps, {
			...input,
			occurredAtIso: "2026-12-28T10:00:00.000Z",
		});
		await OperatorErrorNotify(deps, {
			...input,
			occurredAtIso: "2026-12-28T11:00:00.000Z",
		});
		sent.length = 0;
		await OperatorErrorDailySummaryFlush(deps, {
			nowIso: "2026-12-28T20:00:00.000Z",
		});
		expect(sent).toHaveLength(0);
	});

	it("keeps the counts of a kind whose summary mail was not accepted, and sends them on the next flush", async () => {
		const { sent, deps } = setup();
		const failingOnce = { failNext: false };
		const mailSender = {
			send: async (input: { to: string; subject: string; text: string }) => {
				if (failingOnce.failNext) {
					failingOnce.failNext = false;
					throw new Error("Resend mail sending failed with status 500");
				}
				sent.push(input);
			},
		};
		const flushDeps = { ...deps, mailSender };
		const input = {
			method: "GET",
			routePath: "/api/tenant/audit-logs",
			error: failure("x"),
		};
		await OperatorErrorNotify(flushDeps, {
			...input,
			occurredAtIso: "2026-12-28T10:00:00.000Z",
		});
		await OperatorErrorNotify(flushDeps, {
			...input,
			occurredAtIso: "2026-12-28T11:00:00.000Z",
		});
		sent.length = 0;
		failingOnce.failNext = true;

		await expect(
			OperatorErrorDailySummaryFlush(flushDeps, {
				nowIso: "2026-12-29T00:05:00.000Z",
			}),
		).rejects.toBeInstanceOf(AggregateError);
		expect(sent).toHaveLength(0);

		const result = await OperatorErrorDailySummaryFlush(flushDeps, {
			nowIso: "2026-12-29T00:10:00.000Z",
		});
		expect(result).toEqual({
			sentKinds: ["GET /api/tenant/audit-logs TypeError"],
		});
		expect(sent.map((mail) => mail.text).join("\n")).toContain(
			"2026-12-28（UTC）: 2 件",
		);
	});

	it("keeps an error counted while the summary mail is being sent", async () => {
		const { sent, deps } = setup();
		const input = {
			method: "GET",
			routePath: "/api/tenant/audit-logs",
			error: failure("x"),
		};
		const flushing = { armed: false };
		const mailSender = {
			send: async (mail: { to: string; subject: string; text: string }) => {
				if (flushing.armed) {
					flushing.armed = false;
					await OperatorErrorNotify(deps, {
						...input,
						occurredAtIso: "2026-12-28T13:00:00.000Z",
					});
				}
				sent.push(mail);
			},
		};
		const flushDeps = { ...deps, mailSender };
		await OperatorErrorNotify(flushDeps, {
			...input,
			occurredAtIso: "2026-12-28T10:00:00.000Z",
		});
		await OperatorErrorNotify(flushDeps, {
			...input,
			occurredAtIso: "2026-12-28T11:00:00.000Z",
		});
		sent.length = 0;
		flushing.armed = true;

		await OperatorErrorDailySummaryFlush(flushDeps, {
			nowIso: "2026-12-29T00:05:00.000Z",
		});
		expect(sent.map((mail) => mail.text).join("\n")).toContain(
			"2026-12-28（UTC）: 2 件",
		);
		sent.length = 0;
		await OperatorErrorDailySummaryFlush(flushDeps, {
			nowIso: "2026-12-29T00:10:00.000Z",
		});
		expect(sent.map((mail) => mail.text).join("\n")).toContain(
			"2026-12-28（UTC）: 1 件",
		);
	});

	it.each([
		{
			label: "redacts secrets from the message, cause, and stack",
			secrets: [
				["sk", "live", "unit"].join("_"),
				["sk", "test", "unit"].join("_"),
				["rk", "live", "unit"].join("_"),
				["rk", "test", "unit"].join("_"),
				["whsec", "unit", "secret"].join("_"),
				["re", "unit", "key"].join("_"),
				["sk", "unit", "key"].join("-"),
				["sk", "proj", "unit", "key"].join("-"),
				["ya29", "unit", "token"].join("."),
				["GOCSPX", "unit", "secret"].join("-"),
				["eyJhbGciOiJIUzI1NiJ9", "cGF5bG9hZA", "c2lnbmF0dXJl"].join("."),
				["eyJdW5pdCIsInRlc3QiOjF9", "cGF5bG9hZA", "c2lnbmF0dXJl"].join("."),
				["eyJc2lnbmF0dXJlIiwidGVzdCI6MX0", "cGF5bG9hZA", "c2lnbmF0dXJl"].join(
					".",
				),
			],
		},
	])("$label", async ({ secrets }) => {
		const { sent, deps } = setup();
		const [message, cause, stack, ...additionalSecrets] = secrets;
		const error = new Error(
			`${message} ${additionalSecrets.slice(0, 4).join(" ")} status code: 500 error code: rate_limit /api/stripe/webhook`,
			{
				cause: new Error(`${cause} ${additionalSecrets.slice(4).join(" ")}`),
			},
		);
		error.stack = `${error.name}: ${error.message}\n    at ${stack}`;
		await OperatorErrorNotify(deps, {
			method: "POST",
			routePath: "/api/stripe/webhook",
			error,
			occurredAtIso: "2026-12-28T10:00:00.000Z",
		});

		const text = sent[0]?.text ?? "";
		for (const secret of [message, cause, stack, ...additionalSecrets]) {
			expect(text).not.toContain(secret);
		}
		expect(text).toContain("status code: 500");
		expect(text).toContain("error code: rate_limit");
		expect(text).toContain("/api/stripe/webhook");
	});
});
