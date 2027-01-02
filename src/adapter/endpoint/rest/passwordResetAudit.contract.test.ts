import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	createPaidSaasHarness,
	OWNER_EMAIL,
	type PaidSaasHarness,
} from "./paidSaasSqlHarness";

describe("a password reset writes one passwordReset audit row for the user's tenant", () => {
	let h: PaidSaasHarness;
	let tenantId: string;
	let userId: string;

	beforeEach(async () => {
		h = createPaidSaasHarness();
		h.start();
		const owner = await h.signUpOwner();
		tenantId = owner.tenantId;
		const [user] = h.query<{ id: string }>(
			"SELECT id FROM users WHERE tenant_id = ? AND email = ?",
			tenantId,
			OWNER_EMAIL,
		);
		if (!user) throw new Error("owner user missing");
		userId = user.id;
	});

	afterEach(() => h.stop());

	const requestReset = async () => {
		const response = await h.call("POST", "/api/password-reset", {
			body: { email: OWNER_EMAIL },
		});
		expect(response.status).toBe(200);
		return h.codeIn(h.mails.at(-1)?.text ?? "");
	};

	const passwordResetRows = () =>
		h.query<{ tenant_id: string; user_id: string | null; action: string }>(
			"SELECT tenant_id, user_id, action FROM tenant_audit_logs WHERE action = ?",
			"passwordReset",
		);

	it("records the user whose password was reset after a correct code", async () => {
		const code = await requestReset();
		const response = await h.call("POST", "/api/password-reset/confirm", {
			body: { email: OWNER_EMAIL, code, newPassword: "a-new-password-2" },
		});
		expect(response.status).toBe(200);
		expect(passwordResetRows()).toEqual([
			{ tenant_id: tenantId, user_id: userId, action: "passwordReset" },
		]);
	});

	it("writes no row when the code is wrong", async () => {
		const code = await requestReset();
		const wrong = code === "000000" ? "111111" : "000000";
		const response = await h.call("POST", "/api/password-reset/confirm", {
			body: {
				email: OWNER_EMAIL,
				code: wrong,
				newPassword: "a-new-password-2",
			},
		});
		expect(response.status).toBeGreaterThanOrEqual(400);
		expect(passwordResetRows()).toEqual([]);
	});
});
