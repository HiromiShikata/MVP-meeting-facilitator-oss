import { describe, expect, it } from "vitest";
import { HttpHumanInterviewScheduler } from "./HttpHumanInterviewScheduler";

const response = (status: number, body: unknown) => ({
	ok: status >= 200 && status < 300,
	status,
	json: async () => body,
});

describe("HttpHumanInterviewScheduler", () => {
	it("constructs the slots request", async () => {
		const calls: unknown[] = [];
		const scheduler = new HttpHumanInterviewScheduler({
			baseUrl: "https://fictional.example",
			apiKey: "fictional-key",
			fetchImpl: async (...args) => {
				calls.push(args);
				return response(200, { slotStartsIso: [] }) as Response;
			},
		});
		await scheduler.listOpenSlots();
		expect(calls).toEqual([
			[
				"https://fictional.example/api/human-interview-slots",
				{ headers: { Authorization: "Bearer fictional-key" } },
			],
		]);
	});
	it("maps available slots", async () => {
		const scheduler = new HttpHumanInterviewScheduler({
			baseUrl: "https://fictional.example/",
			apiKey: "fictional-key",
			fetchImpl: async () =>
				response(200, { slotStartsIso: ["2030-01-01T10:00:00Z"] }) as Response,
		});
		await expect(scheduler.listOpenSlots()).resolves.toEqual([
			"2030-01-01T10:00:00Z",
		]);
	});
	it("constructs and maps a reservation", async () => {
		const calls: unknown[] = [];
		const scheduler = new HttpHumanInterviewScheduler({
			baseUrl: "https://fictional.example",
			apiKey: "fictional-key",
			fetchImpl: async (...args) => {
				calls.push(args);
				return response(200, { startsAt: "2030-01-01T10:00:00Z" }) as Response;
			},
		});
		await expect(
			scheduler.reserve({
				bookingId: "booking-fictional",
				startsAtIso: "2030-01-01T10:00:00Z",
			}),
		).resolves.toEqual({ startsAtIso: "2030-01-01T10:00:00Z" });
		expect(calls).toEqual([
			[
				"https://fictional.example/api/human-interviews",
				{
					method: "POST",
					headers: {
						Authorization: "Bearer fictional-key",
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						bookingId: "booking-fictional",
						startsAt: "2030-01-01T10:00:00Z",
					}),
				},
			],
		]);
	});
	it("maps a conflict to taken", async () => {
		const scheduler = new HttpHumanInterviewScheduler({
			baseUrl: "https://fictional.example",
			apiKey: "fictional-key",
			fetchImpl: async () => response(409, {}) as Response,
		});
		await expect(
			scheduler.reserve({
				bookingId: "booking-fictional",
				startsAtIso: "2030-01-01T10:00:00Z",
			}),
		).resolves.toBe("taken");
	});
	it("throws for non-success statuses", async () => {
		const cases = [400, 500];
		for (const status of cases) {
			const scheduler = new HttpHumanInterviewScheduler({
				baseUrl: "https://fictional.example",
				apiKey: "fictional-key",
				fetchImpl: async () => response(status, {}) as Response,
			});
			await expect(scheduler.listOpenSlots()).rejects.toThrow();
		}
	});
});
