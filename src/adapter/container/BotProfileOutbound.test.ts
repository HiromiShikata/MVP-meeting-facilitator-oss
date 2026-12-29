import { describe, expect, it, vi } from "vitest";
import {
	BOT_PROFILE_OBJECT_KEY,
	BotProfileOutbound,
} from "./BotProfileOutbound";

describe("BotProfileOutbound", () => {
	it("uses the configured bot profile object key", () => {
		expect(BOT_PROFILE_OBJECT_KEY).toBe("bot-profile.tar.gz.enc");
	});

	it("reads the encrypted profile object and rejects writes", async () => {
		const body = new Uint8Array([1, 2, 3]);
		const get = vi.fn().mockResolvedValue({ body: new Blob([body]).stream() });
		const put = vi.fn();
		const deleteObject = vi.fn();
		const outbound = new BotProfileOutbound(
			{} as never,
			{ BOT_PROFILES: { get, put, delete: deleteObject } } as never,
		);
		const response = await outbound.fetch(new Request("https://profile/"));
		expect(response.status).toBe(200);
		expect(new Uint8Array(await response.arrayBuffer())).toEqual(body);
		expect(get).toHaveBeenCalledWith(BOT_PROFILE_OBJECT_KEY);
		expect(put).not.toHaveBeenCalled();
		expect(deleteObject).not.toHaveBeenCalled();
		for (const method of ["POST", "PUT", "PATCH", "DELETE"])
			expect(
				(await outbound.fetch(new Request("https://profile/", { method })))
					.status,
			).toBe(405);
	});

	it("returns not found when the profile is absent", async () => {
		const outbound = new BotProfileOutbound(
			{} as never,
			{ BOT_PROFILES: { get: vi.fn().mockResolvedValue(null) } } as never,
		);
		expect((await outbound.fetch(new Request("https://profile/"))).status).toBe(
			404,
		);
	});
});
