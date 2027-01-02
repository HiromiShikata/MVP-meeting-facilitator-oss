import { describe, expect, it, vi } from "vitest";
import { DurableObjectMeetingBotStarter } from "./DurableObjectMeetingBotStarter";

describe("DurableObjectMeetingBotStarter", () => {
	it("posts the meeting launch to the named object", async () => {
		const response = { ok: true } as Response;
		const fetch = vi.fn().mockResolvedValue(response);
		const namespace = {
			idFromName: vi.fn().mockReturnValue("id"),
			get: vi.fn().mockReturnValue({ fetch }),
		};
		await new DurableObjectMeetingBotStarter(namespace).start({
			meetingId: "meeting",
			endsAt: "2026-12-28T13:00:00Z",
		});
		expect(namespace.idFromName).toHaveBeenCalledWith("meeting");
		expect(fetch).toHaveBeenCalledWith(
			"https://meeting-bot/start",
			expect.objectContaining({
				method: "POST",
				body: JSON.stringify({
					meetingId: "meeting",
					endsAt: "2026-12-28T13:00:00Z",
				}),
			}),
		);
	});

	it("throws when the Durable Object rejects the request", async () => {
		const fetch = vi
			.fn()
			.mockResolvedValue({ ok: false, status: 500 } as Response);
		const namespace = {
			idFromName: vi.fn().mockReturnValue("id"),
			get: vi.fn().mockReturnValue({ fetch }),
		};
		await expect(
			new DurableObjectMeetingBotStarter(namespace).start({
				meetingId: "meeting",
				endsAt: "2026-12-28T13:00:00Z",
			}),
		).rejects.toThrow();
	});

	it("posts stop to the named Durable Object and throws on a non-OK response", async () => {
		const fetch = vi.fn().mockResolvedValueOnce({ ok: true } as Response);
		const namespace = {
			idFromName: vi.fn().mockReturnValue("stop-id"),
			get: vi.fn().mockReturnValue({ fetch }),
		};
		const starter = new DurableObjectMeetingBotStarter(namespace);
		await starter.stop("meeting-to-stop");
		expect(namespace.idFromName).toHaveBeenCalledWith("meeting-to-stop");
		expect(fetch).toHaveBeenCalledWith("https://meeting-bot/stop", {
			method: "POST",
		});

		fetch.mockResolvedValueOnce({ ok: false, status: 503 } as Response);
		await expect(starter.stop("meeting-to-stop")).rejects.toThrow("503");
	});
});
