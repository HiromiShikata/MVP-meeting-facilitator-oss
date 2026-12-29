import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { createOperatorErrorHandler } from "./operatorErrorHandler";
import {
	FixedClock,
	InMemoryOperatorErrorStateRepository,
} from "../../../domain/usecase/testDoubles";

describe("createOperatorErrorHandler", () => {
	it("answers 500 without the error message and notifies the operator", async () => {
		const sent: Array<{ to: string; subject: string; text: string }> = [];
		const errorSpy = vi
			.spyOn(console, "error")
			.mockImplementation(() => undefined);
		const app = new Hono();
		app.onError(
			createOperatorErrorHandler({
				operator: {
					mailSender: { send: async (input) => void sent.push(input) },
					operatorEmail: "ops@example.com",
					states: new InMemoryOperatorErrorStateRepository(),
				},
				clock: new FixedClock("2026-12-28T00:00:00.000Z"),
			}),
		);
		app.get("/api/tenant/audit-logs", () => {
			throw new RangeError("token=SECRET-VALUE for user@example.com");
		});
		const response = await app.request("/api/tenant/audit-logs");
		expect(response.status).toBe(500);
		expect(await response.json()).toEqual({ error: { code: "internalError" } });
		expect(sent).toHaveLength(1);
		expect(sent[0]?.text).not.toContain("SECRET-VALUE");
		expect(sent[0]?.text).not.toContain("user@example.com");
		expect(errorSpy).toHaveBeenCalled();
		errorSpy.mockRestore();
	});
});
