import { beforeAll, describe, expect, test } from "vitest";
import { hashPassword, verifyPassword } from "./UserPassword";

const plain = "correct horse battery staple";

describe("password hashing", () => {
	let stored: string;

	beforeAll(async () => {
		stored = await hashPassword(plain);
	});

	test("does not keep the password in the hash", () => {
		expect(stored).not.toContain(plain);
	});

	test.each([
		{ name: "accepts the same password", other: plain, expected: true },
		{
			name: "rejects a different password",
			other: "wrong password",
			expected: false,
		},
	])("$name", async ({ other, expected }) => {
		expect(await verifyPassword(other, stored)).toBe(expected);
	});
});
