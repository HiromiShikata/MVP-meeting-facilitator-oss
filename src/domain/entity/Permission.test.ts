import { expect, test } from "vitest";
import { PERMISSION_KEYS } from "./Permission";

test("permissions are the seven foundation permissions plus the four paid SaaS permissions", () => {
	expect(PERMISSION_KEYS).toEqual([
		"viewMeetingRecords",
		"editMinutes",
		"deleteMeetingRecords",
		"manageFacilitators",
		"manageOrganizationsAndUsers",
		"manageRoles",
		"manageTenantSettings",
		"manageContract",
		"exportTenantData",
		"manageIdentityProvider",
		"viewAuditLog",
	]);
});
