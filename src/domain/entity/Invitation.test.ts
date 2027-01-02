import { describe, expect, test } from "vitest";
import { createInvitationToken, isInvitationExpired } from "./Invitation";

test("createInvitationToken creates distinct URL-safe tokens with at least 32 bytes of entropy", () => {
	const firstToken = createInvitationToken();
	const secondToken = createInvitationToken();
	expect(firstToken).not.toBe(secondToken);
	expect(firstToken.length).toBeGreaterThanOrEqual(43);
	expect(firstToken).toMatch(/^[A-Za-z0-9_-]+$/);
});

describe("isInvitationExpired", () => {
	const cases = [
		{
			name: "is false before expiry",
			expiresAtIso: "2026-12-25T12:00:00Z",
			nowIso: "2026-12-25T11:59:59Z",
			expected: false,
		},
		{
			name: "is false exactly at expiry",
			expiresAtIso: "2026-12-25T12:00:00Z",
			nowIso: "2026-12-25T12:00:00Z",
			expected: false,
		},
		{
			name: "is true strictly after expiry",
			expiresAtIso: "2026-12-25T12:00:00Z",
			nowIso: "2026-12-25T12:00:01Z",
			expected: true,
		},
	];

	for (const testCase of cases) {
		test(testCase.name, () => {
			expect(isInvitationExpired(testCase.expiresAtIso, testCase.nowIso)).toBe(
				testCase.expected,
			);
		});
	}
});
