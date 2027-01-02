import type { Meeting } from "../entity/Meeting";
import { resolveViewableOrganizationIds } from "./UserRoleOrganizationVisibility";
export function MeetingVisibilityFilter(input: {
	userId: string;
	meetings: Meeting[];
	roles: Array<{
		id: string;
		fixed: "owner" | "superAdmin" | null;
		permissions: string[];
	}>;
	grants: Array<{
		userId: string;
		roleId: string;
		organizations: { organizationId: string; includeChildren: boolean }[];
	}>;
	organizations?: Array<{ id: string; parentId: string | null }>;
}) {
	const grants = input.grants.filter((g) => g.userId === input.userId);
	if (
		grants.some((g) =>
			input.roles.some(
				(r) =>
					r.id === g.roleId &&
					(r.fixed === "owner" || r.fixed === "superAdmin"),
			),
		)
	)
		return input.meetings;
	const ids = new Set(
		resolveViewableOrganizationIds(
			[],
			grants
				.filter((g) =>
					input.roles.some(
						(r) =>
							r.id === g.roleId && r.permissions.includes("viewMeetingRecords"),
					),
				)
				.flatMap((g) => g.organizations),
			input.organizations ?? [],
		),
	);
	return input.meetings.filter((m) => ids.has(m.organizationId));
}
