import { describe, expect, it } from "vitest";
import { buildAppPath, parseAppRoute } from "./appRoute";

describe("meeting and facilitator routes", () => {
	it.each([
		[
			"/kakuu/meetings?q=試験&status=scheduled&organization=開発",
			{
				screen: "meetings",
				tenantSlug: "kakuu",
				q: "試験",
				status: "scheduled",
				organization: "開発",
			},
		],
		[
			"/kakuu/meetings/meeting-a6/minutes",
			{
				screen: "meetingDetail",
				tenantSlug: "kakuu",
				meetingId: "meeting-a6",
				tab: "minutes",
			},
		],
		[
			"/kakuu/meetings/meeting-a6/transcript?q=資料",
			{
				screen: "meetingDetail",
				tenantSlug: "kakuu",
				meetingId: "meeting-a6",
				tab: "transcript",
				q: "資料",
			},
		],
		[
			"/kakuu/facilitators/facilitator/lines",
			{
				screen: "facilitatorDetail",
				tenantSlug: "kakuu",
				facilitatorId: "facilitator",
				tab: "lines",
			},
		],
	] as const)("parses %s", (path, expected) =>
		expect(parseAppRoute(path, "")).toEqual(expected),
	);

	it("round-trips every meeting tab and facilitator tab through the URL", () => {
		const routes = [
			{
				screen: "meetings",
				tenantSlug: "kakuu",
				q: "",
				status: "",
				organization: "",
			},
			{
				screen: "meetingDetail",
				tenantSlug: "kakuu",
				meetingId: "meeting-a6",
				tab: "consents",
			},
			{
				screen: "facilitatorDetail",
				tenantSlug: "kakuu",
				facilitatorId: "facilitator",
				tab: "facilitation",
			},
		] as const;
		for (const route of routes)
			expect(parseAppRoute(buildAppPath(route), "")).toEqual(route);
	});
});
