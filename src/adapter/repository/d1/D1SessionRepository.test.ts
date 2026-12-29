import { describe, expect, it } from "vitest";
import { D1SessionRepository } from "./D1SessionRepository";
import { FakeD1Database } from "./fakeD1";

describe("D1SessionRepository", () => {
	it("maps a session row and binds its tenant on lookup", async () => {
		const db = new FakeD1Database({
			sessions: [
				{
					token_hash: "hash-a",
					user_id: "u-a",
					tenant_id: "tenant-a",
					expires_at_iso: "2026-01-01T00:00:00.000Z",
				},
			],
		});
		const repository = new D1SessionRepository(db);
		await expect(repository.findByTokenHash("hash-a")).resolves.toEqual({
			tokenHash: "hash-a",
			userId: "u-a",
			tenantId: "tenant-a",
			expiresAtIso: "2026-01-01T00:00:00.000Z",
		});
		const call = db.calls.at(-1) ?? { sql: "", args: [] };
		expect(call.sql).toMatch(/tenant_id/i);
		expect(call.args).toContain("tenant-a");
	});
});
