import { expect, test } from "vitest";
import { PERMISSION_KEYS } from "./Permission";

test("foundation permissions are exactly the seven contract permissions", () => {
	expect(PERMISSION_KEYS).toEqual([
		"viewMeetingRecords",
		"editMinutes",
		"deleteMeetingRecords",
		"manageFacilitators",
		"manageOrganizationsAndUsers",
		"manageRoles",
		"manageTenantSettings",
	]);
});
