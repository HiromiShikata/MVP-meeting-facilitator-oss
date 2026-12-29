import { describe, expect, it } from "vitest";
import { UserLogout } from "./UserLogout";
import { InMemorySessionRepository } from "./testing/inMemoryRepositories";

describe("UserLogout", () => {
	it("deletes the hashed session and is idempotent", async () => {
		const sessions = new InMemorySessionRepository();
		await sessions.save({
			tokenHash: "hash:token",
			userId: "u1",
			tenantId: "t1",
			expiresAtIso: "2099-01-01T00:00:00.000Z",
		});
		const deps = {
			sessions,
			hashToken: async (value: string) => `hash:${value}`,
		};
		await UserLogout(deps, { sessionToken: "token" });
		await expect(
			UserLogout(deps, { sessionToken: "token" }),
		).resolves.toBeUndefined();
		expect(await sessions.findByTokenHash("hash:token")).toBeNull();
	});
});
