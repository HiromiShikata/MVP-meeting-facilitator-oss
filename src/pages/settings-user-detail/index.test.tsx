const paidSignUpFlag = vi.hoisted(() => ({ enabled: true }));
vi.mock("../../components/ui/paidSignUpFlag", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("../../components/ui/paidSignUpFlag")
	>()),
	usePaidSignUpEnabled: () => paidSignUpFlag.enabled,
}));
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SettingsUserDetailPage from "./index";

const api = vi.fn((path: string, _init?: RequestInit) =>
	Promise.resolve(
		path === "/organizations"
			? {
					organizations: [
						{ id: "organization-root", name: "架空商事株式会社" },
					],
				}
			: path === "/roles"
				? { roles: [] }
				: {
						user: {
							name: "青山花子",
							email: "aoyama.hanako@platform.example",
							organizationId: "organization-root",
							organizations: [
								{ id: "organization-root", name: "架空商事株式会社" },
							],
							grants: [],
						},
					},
	),
);

vi.mock("../../adapter/repository/http/facilitatorApiClient", () => ({
	facilitatorApiClient: (path: string, init?: RequestInit) => api(path, init),
}));

afterEach(() => {
	paidSignUpFlag.enabled = true;
});

describe("user detail screen contract", () => {
	it("has a page title and a single user-name subheading", async () => {
		const { container } = render(
			<SettingsUserDetailPage tenantSlug="kakuu" userId="user-aoyama" />,
		);
		const pageTitle = container.querySelector("h1");
		expect(pageTitle).not.toBeNull();
		expect(pageTitle).toHaveAccessibleName("ユーザー詳細");
		expect(pageTitle?.tagName).toBe("H1");
		await waitFor(() => {
			const userNameHeadings = Array.from(
				container.querySelectorAll("h2"),
			).filter((heading) => heading.getAttribute("aria-label") === "青山花子");
			expect(userNameHeadings).toHaveLength(1);
		});
		const organizationInput = container.querySelector(
			"#user-detail-organization",
		);
		expect(organizationInput).not.toBeNull();
		expect(organizationInput).toHaveAccessibleName("所属組織");
		expect(organizationInput).toHaveValue("架空商事株式会社");
	});

	it("offers the user suspension action", async () => {
		const { findByRole, getByRole } = render(
			<SettingsUserDetailPage tenantSlug="kakuu" userId="user-aoyama" />,
		);
		await expect(
			findByRole("heading", { name: "ユーザー詳細" }),
		).resolves.toBeInTheDocument();
		expect(getByRole("button", { name: "利用を停止" })).toBeInTheDocument();
	});

	it("does not show an include-children control for a SuperAdmin grant", async () => {
		api.mockImplementation((path: string) =>
			Promise.resolve(
				path === "/organizations"
					? {
							organizations: [
								{ id: "organization-root", name: "架空商事株式会社" },
							],
						}
					: path === "/roles"
						? {
								roles: [
									{
										id: "role-super-admin",
										name: "SuperAdmin",
										fixed: "superAdmin",
									},
								],
							}
						: {
								user: {
									name: "青山花子",
									email: "aoyama.hanako@platform.example",
									organizations: [
										{ id: "organization-root", name: "架空商事株式会社" },
									],
									grants: [
										{
											roleId: "role-super-admin",
											roleName: "SuperAdmin",
											organizationName: "架空商事株式会社",
											includeChildren: true,
										},
									],
								},
							},
			),
		);
		const { findByText, queryByRole } = render(
			<SettingsUserDetailPage tenantSlug="kakuu" userId="user-aoyama" />,
		);
		await expect(findByText("SuperAdmin")).resolves.toBeInTheDocument();
		expect(
			queryByRole("checkbox", { name: "配下を含む" }),
		).not.toBeInTheDocument();
	});

	it("preserves every grant organization scope when saving without changes", async () => {
		const requests: RequestInit[] = [];
		api.mockImplementation((path: string, init?: RequestInit) => {
			if (init) requests.push(init);
			if (path === "/organizations")
				return Promise.resolve({
					organizations: [{ id: "organization-development", name: "開発" }],
				});
			if (path === "/roles") return Promise.resolve({ roles: [] });
			return Promise.resolve({
				user: {
					name: "青山花子",
					email: "aoyama.hanako@platform.example",
					organizationId: "organization-development",
					organizations: [{ id: "organization-development", name: "開発" }],
					grants: [
						{
							roleId: "role-owner",
							roleName: "Owner",
							organizations: [
								{
									organizationId: "organization-development",
									includeChildren: true,
								},
							],
							includeChildren: true,
							organizationName: "開発",
						},
					],
				},
			});
		});
		render(
			<SettingsUserDetailPage tenantSlug="kakuu" userId="user-shiraishi" />,
		);
		await waitFor(() =>
			expect(screen.getByRole("button", { name: "保存" })).toBeInTheDocument(),
		);
		fireEvent.click(screen.getByRole("button", { name: "保存" }));
		await waitFor(() =>
			expect(requests).toContainEqual(
				expect.objectContaining({
					method: "PUT",
					body: JSON.stringify({
						grants: [
							{
								roleId: "role-owner",
								organizations: [
									{
										organizationId: "organization-development",
										includeChildren: true,
									},
								],
							},
						],
					}),
				}),
			),
		);
	});

	it("sends loaded organizations unchanged without toggling", async () => {
		let putBody: string | undefined;
		api.mockImplementation((path: string, init?: RequestInit) => {
			if (path.endsWith("/grants") && init?.method === "PUT") {
				putBody = init.body as string;
				return Promise.resolve({});
			}
			if (path === "/organizations")
				return Promise.resolve({
					organizations: [
						{ id: "organization-sales", name: "営業" },
						{ id: "organization-development", name: "開発" },
					],
				});
			if (path === "/roles") return Promise.resolve({ roles: [] });
			return Promise.resolve({
				user: {
					name: "青山花子",
					email: "aoyama.hanako@platform.example",
					organizations: [
						{ id: "organization-sales", name: "営業" },
						{ id: "organization-development", name: "開発" },
					],
					grants: [
						{
							roleId: "role-viewer",
							roleName: "Viewer",
							organizations: [
								{
									organizationId: "organization-sales",
									includeChildren: true,
								},
								{
									organizationId: "organization-development",
									includeChildren: false,
								},
							],
							includeChildren: true,
						},
					],
				},
			});
		});
		render(
			<SettingsUserDetailPage tenantSlug="kakuu" userId="user-shiraishi" />,
		);
		await waitFor(() =>
			expect(screen.getByRole("button", { name: "保存" })).toBeInTheDocument(),
		);
		fireEvent.click(screen.getByRole("button", { name: "保存" }));
		await waitFor(() => expect(putBody).toBeDefined());
		expect(JSON.parse(putBody as string)).toEqual({
			grants: [
				{
					roleId: "role-viewer",
					organizations: [
						{
							organizationId: "organization-sales",
							includeChildren: true,
						},
						{
							organizationId: "organization-development",
							includeChildren: false,
						},
					],
				},
			],
		});
	});

	it.each([
		{ initial: true, next: false, label: "unchecking" },
		{ initial: false, next: true, label: "checking" },
	])(
		"applies the include-children choice to every organization when $label a grant",
		async ({ initial, next }) => {
			let putBody: string | undefined;
			api.mockImplementation((path: string, init?: RequestInit) => {
				if (path.endsWith("/grants") && init?.method === "PUT") {
					putBody = init.body as string;
					return Promise.resolve({});
				}
				if (path === "/organizations")
					return Promise.resolve({
						organizations: [
							{ id: "organization-sales", name: "営業" },
							{ id: "organization-development", name: "開発" },
						],
					});
				if (path === "/roles") return Promise.resolve({ roles: [] });
				return Promise.resolve({
					user: {
						name: "青山花子",
						email: "aoyama.hanako@platform.example",
						organizations: [{ id: "organization-sales", name: "営業" }],
						grants: [
							{
								roleId: "role-viewer",
								roleName: "Viewer",
								organizations: [
									{
										organizationId: "organization-sales",
										includeChildren: initial,
									},
									{
										organizationId: "organization-development",
										includeChildren: initial,
									},
								],
								includeChildren: initial,
							},
							{
								roleId: "role-owner",
								roleName: "Owner",
								organizations: [
									{
										organizationId: "organization-sales",
										includeChildren: true,
									},
								],
								includeChildren: true,
							},
						],
					},
				});
			});
			const { findAllByRole, getByRole } = render(
				<SettingsUserDetailPage tenantSlug="kakuu" userId="user-shiraishi" />,
			);
			const includeChildrenCheckboxes = await findAllByRole("checkbox", {
				name: "配下を含む",
			});
			expect(includeChildrenCheckboxes).toHaveLength(2);
			fireEvent.click(includeChildrenCheckboxes[0]);
			fireEvent.click(getByRole("button", { name: "保存" }));
			await waitFor(() => expect(putBody).toBeDefined());
			expect(JSON.parse(putBody as string)).toEqual({
				grants: [
					{
						roleId: "role-viewer",
						organizations: [
							{
								organizationId: "organization-sales",
								includeChildren: next,
							},
							{
								organizationId: "organization-development",
								includeChildren: next,
							},
						],
					},
					{
						roleId: "role-owner",
						organizations: [
							{
								organizationId: "organization-sales",
								includeChildren: true,
							},
						],
					},
				],
			});
		},
	);

	it.each(
		[true, false].flatMap((paid) =>
			["403", "404"].map((status) => ({ paid, status })),
		),
	)(
		"denies a user detail answered with $status without rendering the edit form with paid sign-up $paid",
		async ({ paid, status }) => {
			paidSignUpFlag.enabled = paid;
			api.mockImplementation((path: string) => {
				if (path === "/users/user-out-of-scope")
					return Promise.reject(new Error(status));
				if (path === "/organizations")
					return Promise.resolve({
						organizations: [
							{ id: "organization-root", name: "架空商事株式会社" },
						],
					});
				return Promise.resolve({ roles: [] });
			});

			const { container } = render(
				<SettingsUserDetailPage
					tenantSlug="kakuu"
					userId="user-out-of-scope"
				/>,
			);

			expect(
				await screen.findByText("このユーザーを表示する権限がありません"),
			).toBeInTheDocument();
			expect(container.querySelector("input")).not.toBeInTheDocument();
			expect(
				screen.queryByRole("button", { name: "保存" }),
			).not.toBeInTheDocument();
			expect(
				screen.queryByRole("button", { name: "利用を停止" }),
			).not.toBeInTheDocument();
		},
	);

	it.each(
		[true, false].flatMap((paid) =>
			["500", "Failed to fetch"].map((failure) => ({ paid, failure })),
		),
	)(
		"tells that the user could not be loaded after $failure and shows no edit form with paid sign-up $paid",
		async ({ paid, failure }) => {
			paidSignUpFlag.enabled = paid;
			api.mockImplementation(() => Promise.reject(new Error(failure)));

			const { container } = render(
				<SettingsUserDetailPage tenantSlug="kakuu" userId="user-aoyama" />,
			);

			expect(await screen.findByRole("alert")).toHaveTextContent(
				"ユーザーを読み込めませんでした",
			);
			expect(
				screen.queryByText("このユーザーを表示する権限がありません"),
			).toBeNull();
			expect(container.querySelector("input")).toBeNull();
			expect(screen.queryByRole("button")).toBeNull();
		},
	);
});
