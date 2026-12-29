import { describe, expect, it } from "vitest";
import {
	dataExportStateOf,
	type TenantDataExportItem,
} from "./TenantDataExportView";

const item = (
	overrides: Partial<TenantDataExportItem>,
): TenantDataExportItem => ({
	id: "export-1",
	status: "ready",
	requestedByUserId: "user-1",
	requestedAtIso: "2026-12-27T01:14:00Z",
	expiresAtIso: "2027-01-03T01:14:00Z",
	...overrides,
});

describe("dataExportStateOf", () => {
	it.each([
		{
			name: "ready before expiry",
			item: item({}),
			now: "2026-12-28T00:00:00Z",
			expected: "ready",
		},
		{
			name: "ready at expiry instant",
			item: item({}),
			now: "2027-01-03T01:14:00Z",
			expected: "expired",
		},
		{
			name: "ready after expiry",
			item: item({}),
			now: "2027-01-10T00:00:00Z",
			expected: "expired",
		},
		{
			name: "failed regardless of time",
			item: item({ status: "failed", expiresAtIso: null }),
			now: "2026-12-28T00:00:00Z",
			expected: "failed",
		},
	])("$name is $expected", ({ item, now, expected }) => {
		expect(dataExportStateOf(item, now)).toBe(expected);
	});
});
