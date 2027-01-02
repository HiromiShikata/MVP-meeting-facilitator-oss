import { describe, expect, it } from "vitest";
import { D1InvitationRepository } from "./D1InvitationRepository";
import { FakeD1Database } from "./fakeD1";

describe("D1InvitationRepository", () => {
	it("maps an invitation row and scopes token lookup", async () => {
		const db = new FakeD1Database({
			invitations: [
				{
					token_hash: "hash-a",
					tenant_id: "tenant-a",
					email: "shiraishi.misaki@kakuu.example",
					role_ids_json: '["role-a"]',
					expires_at_iso: "2026-01-02T00:00:00.000Z",
					accepted_at_iso: null,
				},
			],
		});
		const repository = new D1InvitationRepository(db);
		await expect(repository.findByTokenHash("hash-a")).resolves.toEqual({
			tokenHash: "hash-a",
			tenantId: "tenant-a",
			email: "shiraishi.misaki@kakuu.example",
			roleIds: ["role-a"],
			expiresAtIso: "2026-01-02T00:00:00.000Z",
			acceptedAtIso: null,
		});
		const call = db.calls.at(-1) ?? { sql: "", args: [] };
		expect(call.sql).toMatch(/tenant_id/i);
		expect(call.args).toContain("tenant-a");
	});
});
