import { describe, expect, it } from "vitest";
import { passwordResetConfirmError } from "./passwordResetConfirmValidation";

describe("passwordResetConfirmError", () => {
	it("accepts a matching password of at least eight characters and reports the first failing rule otherwise", () => {
		const cases: Array<{
			newPassword: string;
			confirmation: string;
			expected: "passwordTooShort" | "passwordMismatch" | null;
		}> = [
			{
				newPassword: "1234567",
				confirmation: "1234567",
				expected: "passwordTooShort",
			},
			{ newPassword: "12345678", confirmation: "12345678", expected: null },
			{
				newPassword: "12345678",
				confirmation: "12345679",
				expected: "passwordMismatch",
			},
			{ newPassword: "", confirmation: "", expected: "passwordTooShort" },
		];
		for (const { newPassword, confirmation, expected } of cases) {
			expect(passwordResetConfirmError({ newPassword, confirmation })).toBe(
				expected,
			);
		}
	});
});
