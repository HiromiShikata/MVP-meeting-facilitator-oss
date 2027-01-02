import { describe, expect, it } from "vitest";
import { UserPasswordResetRequest } from "./UserPasswordResetRequest";
import {
	FixedClock,
	InMemoryUserPasswordResetRepository,
	InMemoryUserRepository,
} from "./testing/inMemoryRepositories";
import type { User } from "../entity/User";
import type { MailSender } from "./adapter-interface/MailSender";

const activeUser = (overrides: Partial<User> = {}): User => ({
	id: "u1",
	tenantId: "t1",
	name: "青山花子",
	email: "aoyama.hanako@platform.example",
	organizationId: null,
	status: "active",
	passwordHash: "hash:old",
	...overrides,
});

const setup = (users: User[]) => {
	const sent: Array<{ to: string; subject: string; text: string }> = [];
	const mailSender: MailSender = {
		send: async (input) => {
			sent.push(input);
		},
	};
	const passwordResets = new InMemoryUserPasswordResetRepository();
	return {
		sent,
		passwordResets,
		deps: {
			users: new InMemoryUserRepository(users),
			passwordResets,
			mailSender,
			clock: new FixedClock("2026-01-01T00:00:00.000Z"),
			newResetCode: () => "123456",
			hashToken: async (value: string) => `hash:${value}`,
		},
	};
};

describe("UserPasswordResetRequest", () => {
	it("sends a six digit code to the only active user with a password", async () => {
		const { deps, sent, passwordResets } = setup([activeUser()]);
		const result = await UserPasswordResetRequest(deps, {
			email: "aoyama.hanako@platform.example",
		});
		expect(result).toEqual({ ok: true });
		expect(sent).toHaveLength(1);
		expect(sent[0].to).toBe("aoyama.hanako@platform.example");
		expect(sent[0].text).toContain("123456");
		expect(await passwordResets.findByUserId("u1")).toEqual({
			userId: "u1",
			codeHash: "hash:u1:123456",
			expiresAtIso: "2026-01-01T00:10:00.000Z",
			failedAttempts: 0,
			usedAtIso: null,
		});
	});

	it.each([
		["an unregistered email", "nobody@example.com", [activeUser()]],
		[
			"a suspended user",
			"aoyama.hanako@platform.example",
			[activeUser({ status: "suspended" })],
		],
		[
			"a user without a password",
			"aoyama.hanako@platform.example",
			[activeUser({ passwordHash: null })],
		],
		[
			"one email registered in two tenants",
			"aoyama.hanako@platform.example",
			[activeUser(), activeUser({ id: "u2", tenantId: "t2" })],
		],
	])(
		"returns the same ok response and sends nothing for %s",
		async (_label, email, users) => {
			const { deps, sent, passwordResets } = setup(users);
			expect(await UserPasswordResetRequest(deps, { email })).toEqual({
				ok: true,
			});
			expect(sent).toEqual([]);
			expect(await passwordResets.findByUserId("u1")).toBeNull();
		},
	);
});
