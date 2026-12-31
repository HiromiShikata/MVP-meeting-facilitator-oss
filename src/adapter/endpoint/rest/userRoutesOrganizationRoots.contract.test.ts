import { describe, expect, it } from "vitest";
import { InMemoryTenantContractRepository } from "../../../domain/usecase/testing/tenantContractInMemoryRepositories";
import type { FacilitatorExtraDeps } from "./featureDeps";
import {
	aoyama,
	auth,
	type ContractGrant,
	type ContractOrganization,
	type ContractUser,
	inMemoryAuditDeps,
	json,
	login,
	makeApp,
	owner,
	request,
	root,
	development,
	shiraishi,
	tenant,
} from "./testApp";

const managerRole = {
	id: "role-manager",
	tenantId: tenant.id,
	name: "Manager",
	fixed: null,
	permissions: ["inviteAndManageUsers"] as const,
};

const rootB: ContractOrganization = {
	id: "organization-root-b",
	tenantId: tenant.id,
	name: "第二商事株式会社",
	parentId: null,
};

const childB: ContractOrganization = {
	id: "organization-root-b-child",
	tenantId: tenant.id,
	name: "第二商事営業",
	parentId: rootB.id,
};

const childOfDevelopment: ContractOrganization = {
	id: "organization-development-child",
	tenantId: tenant.id,
	name: "開発子組織",
	parentId: development.id,
};

const manager: ContractUser = {
	...shiraishi,
	id: "user-manager",
	email: "manager@kakuu.example",
	organizationIds: [development.id],
};

const childUser: ContractUser = {
	...shiraishi,
	id: "user-child",
	email: "child@kakuu.example",
	organizationIds: [childOfDevelopment.id],
};

const userOfB: ContractUser = {
	...shiraishi,
	id: "user-of-b",
	email: "of-b@kakuu.example",
	name: "第二商事の社員",
	organizationIds: [childB.id],
};

const unorganizedUser: ContractUser = {
	...shiraishi,
	id: "user-unorganized",
	email: "unorganized@kakuu.example",
	name: "所属なし",
	organizationIds: [],
};

// The manager's grant rows: each row is one grant on the same role.
type ManagerGrantRow = {
	organizations: { organizationId: string; includeChildren: boolean }[];
};

const extraWithPaidSignUp = (enabled: boolean): FacilitatorExtraDeps =>
	({
		identity: {},
		accountSecurity: {},
		audit: inMemoryAuditDeps(),
		operatorErrors: {},
		paidSignUp: enabled ? { signUp: {}, billing: {} } : null,
		contracts: new InMemoryTenantContractRepository([]),
		usages: {},
		plans: [],
	}) as never;

const flagStates = [
	["unset (paid sign-up OFF)", false],
	['"true" (paid sign-up ON)', true],
] as const;

function scopedApp(
	paidSignUpEnabled: boolean,
	managerRows: ManagerGrantRow[],
	options: {
		organizations?: ContractOrganization[];
		users?: ContractUser[];
	} = {},
) {
	const managerGrants: ContractGrant[] = managerRows.map((row) => ({
		userId: manager.id,
		roleId: managerRole.id,
		organizations: row.organizations,
	}));
	return makeApp(
		{
			users: options.users ?? [
				aoyama,
				manager,
				shiraishi,
				childUser,
				userOfB,
				unorganizedUser,
			],
			roles: [owner, managerRole],
			organizations: options.organizations ?? [
				root,
				development,
				childOfDevelopment,
				rootB,
				childB,
			],
			grants: [
				{
					userId: aoyama.id,
					roleId: owner.id,
					organizations: [{ organizationId: root.id, includeChildren: true }],
				},
				...managerGrants,
			],
		},
		{ extra: extraWithPaidSignUp(paidSignUpEnabled) },
	);
}

async function listedUserIds(
	app: ReturnType<typeof makeApp>,
	email: string,
): Promise<string[]> {
	const { cookie } = await login(app, email);
	const response = await request(app, "/api/users", auth(cookie));
	expect(response.status).toBe(200);
	return (await json(response)).users
		.map((user: { id: string }) => user.id)
		.sort();
}

describe.each(flagStates)(
	"organization roots scope with PAID_SIGN_UP_ENABLED %s",
	(_label, paidSignUpEnabled) => {
		it("R1: a manager granted only one of two roots (with children) does not reach the other root", async () => {
			const app = scopedApp(paidSignUpEnabled, [
				{
					organizations: [{ organizationId: root.id, includeChildren: true }],
				},
			]);
			// Expected: rootA's subtree only (manager, shiraishi, childUser).
			expect(await listedUserIds(app, manager.email)).toEqual(
				[childUser.id, manager.id, shiraishi.id].sort(),
			);
			const { cookie } = await login(app, manager.email);
			const detail = await request(
				app,
				`/api/users/${userOfB.id}`,
				auth(cookie),
			);
			expect(detail.status).toBe(404);
		});

		it("R2: a manager granted every root with children keeps full reach", async () => {
			const app = scopedApp(paidSignUpEnabled, [
				{
					organizations: [{ organizationId: root.id, includeChildren: true }],
				},
				{
					organizations: [{ organizationId: rootB.id, includeChildren: true }],
				},
			]);
			expect(await listedUserIds(app, manager.email)).toEqual(
				[
					aoyama.id,
					childUser.id,
					manager.id,
					shiraishi.id,
					userOfB.id,
					unorganizedUser.id,
				].sort(),
			);
		});

		it.each([
			[
				"no-children grant first",
				[
					{
						organizations: [
							{ organizationId: development.id, includeChildren: false },
						],
					},
					{
						organizations: [
							{ organizationId: development.id, includeChildren: true },
						],
					},
				],
			],
			[
				"children grant first",
				[
					{
						organizations: [
							{ organizationId: development.id, includeChildren: true },
						],
					},
					{
						organizations: [
							{ organizationId: development.id, includeChildren: false },
						],
					},
				],
			],
		])(
			"R3: two grants on the same organization OR-combine includeChildren (%s)",
			async (_order, rows) => {
				const app = scopedApp(paidSignUpEnabled, rows);
				expect(await listedUserIds(app, manager.email)).toEqual(
					[childUser.id, manager.id, shiraishi.id].sort(),
				);
				const { cookie } = await login(app, manager.email);
				const detail = await request(
					app,
					`/api/users/${childUser.id}`,
					auth(cookie),
				);
				expect(detail.status).toBe(200);
			},
		);

		it("R4: with zero root organizations, includeChildren grants do not give full reach", async () => {
			const app = scopedApp(
				paidSignUpEnabled,
				[
					{
						organizations: [
							{ organizationId: development.id, includeChildren: true },
						],
					},
				],
				{
					organizations: [development, childOfDevelopment],
				},
			);
			expect(await listedUserIds(app, manager.email)).toEqual(
				[childUser.id, manager.id, shiraishi.id].sort(),
			);
		});
	},
);
