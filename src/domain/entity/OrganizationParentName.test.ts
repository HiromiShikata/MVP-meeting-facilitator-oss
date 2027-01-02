import { describe, expect, it } from "vitest";
import { organizationParentName } from "./OrganizationParentName";

const root = { id: "root", name: "本社", parentId: null };
const child = { id: "child", name: "開発", parentId: "root" };

describe("organizationParentName", () => {
	it.each([
		{ organization: root, visible: [root, child], name: "" },
		{ organization: child, visible: [root, child], name: "本社" },
		{ organization: child, visible: [child], name: "表示できない組織" },
	])(
		"answers '$name' for $organization.name",
		({ organization, visible, name }) => {
			expect(organizationParentName(organization, visible)).toBe(name);
		},
	);
});
