import { describe, expect, it } from "vitest";
import {
	PAID_SERVICE_PERMISSION_KEYS,
	PERMISSION_KEYS,
} from "../../../domain/entity/Permission";
import { InMemoryTenantContractRepository } from "../../../domain/usecase/testing/tenantContractInMemoryRepositories";
import type { FacilitatorExtraDeps } from "./featureDeps";
import {
	type ContractRole,
	aoyama,
	auth,
	authenticatedBody,
	inMemoryAuditDeps,
	json,
	login,
	makeApp,
	request,
	root,
	tenant,
} from "./testApp";

const paidKeys = [...PAID_SERVICE_PERMISSION_KEYS] as string[];
const nonPaidKeys = PERMISSION_KEYS.filter(
	(key) => !(PAID_SERVICE_PERMISSION_KEYS as readonly string[]).includes(key),
);

const adminRole: ContractRole = {
	id: "role-admin",
	tenantId: tenant.id,
	name: "Admin",
	fixed: null,
	permissions: [...PERMISSION_KEYS] as string[] as never,
};

const storedRole: ContractRole = {
	id: "role-stored",
	tenantId: tenant.id,
	name: "契約担当",
	fixed: null,
	permissions: ["manageContract", "viewMeetingRecords"] as never,
};

const extraWith = (paidSignUpEnabled: boolean): FacilitatorExtraDeps =>
	({
		identity: {},
		accountSecurity: {},
		audit: inMemoryAuditDeps(),
		operatorErrors: {},
		paidSignUp: paidSignUpEnabled ? { signUp: {}, billing: {} } : null,
		contracts: new InMemoryTenantContractRepository([]),
		usages: {},
		plans: [],
	}) as never;

const appWith = (paidSignUpEnabled: boolean, roles: ContractRole[]) =>
	makeApp(
		{
			roles,
			grants: [
				{
					userId: aoyama.id,
					roleId: adminRole.id,
					organizations: [{ organizationId: root.id, includeChildren: true }],
				},
			],
		},
		{ extra: extraWith(paidSignUpEnabled) },
	);

const cookieOf = async (app: ReturnType<typeof makeApp>) =>
	(await login(app)).cookie;

const createRole = async (
	app: ReturnType<typeof makeApp>,
	permissions: string[],
) => {
	const cookie = await cookieOf(app);
	const response = await request(app, "/api/roles", {
		...authenticatedBody(cookie, { name: "新しい役割", permissions }),
		method: "POST",
	});
	return { status: response.status, body: await response.json() };
};

const updateRole = async (
	app: ReturnType<typeof makeApp>,
	roleId: string,
	permissions: string[],
) => {
	const cookie = await cookieOf(app);
	const response = await request(app, `/api/roles/${roleId}`, {
		...authenticatedBody(cookie, { permissions }),
		method: "PUT",
	});
	return { status: response.status, body: await response.json() };
};

const storedPermissionsOf = async (
	app: ReturnType<typeof makeApp>,
	roleId: string,
): Promise<string[]> => {
	const cookie = await cookieOf(app);
	const response = await request(app, `/api/roles/${roleId}`, auth(cookie));
	return (await json(response)).role.permissions;
};

describe("paid permissions are refused while paid sign-up is off", () => {
	it.each(paidKeys.map((key) => ({ key })))(
		"refuses to create a role with $key with the response an unknown key gets",
		async ({ key }) => {
			const app = appWith(false, [adminRole, storedRole]);
			expect(await createRole(app, [key])).toEqual(
				await createRole(app, ["notAPermission"]),
			);
		},
	);

	it.each(paidKeys.map((key) => ({ key })))(
		"refuses to update a role to $key with the response an unknown key gets",
		async ({ key }) => {
			const app = appWith(false, [adminRole, storedRole]);
			expect(await updateRole(app, storedRole.id, [key])).toEqual(
				await updateRole(app, storedRole.id, ["notAPermission"]),
			);
		},
	);
});

describe("stored paid permissions survive while paid sign-up is off", () => {
	it("keeps a stored paid permission when a role is updated with other permissions", async () => {
		const app = appWith(false, [adminRole, storedRole]);
		const result = await updateRole(app, storedRole.id, ["editMinutes"]);
		expect(result.status).toBe(200);
		expect((await storedPermissionsOf(app, storedRole.id)).sort()).toEqual(
			["editMinutes", "manageContract"].sort(),
		);
	});

	it("keeps a stored paid permission when another role is created", async () => {
		const app = appWith(false, [adminRole, storedRole]);
		expect((await createRole(app, nonPaidKeys.slice(0, 1))).status).toBe(201);
		expect(await storedPermissionsOf(app, storedRole.id)).toContain(
			"manageContract",
		);
	});
});

describe("paid permissions are hidden from the caller while paid sign-up is off", () => {
	it("returns no paid permission in GET /api/me for a caller who holds them", async () => {
		const app = appWith(false, [adminRole]);
		const session = await login(app);
		const me = await json(await request(app, "/api/me", auth(session.cookie)));
		expect(me.permissions).toEqual(expect.arrayContaining(["manageRoles"]));
		for (const key of paidKeys) expect(me.permissions).not.toContain(key);
	});
});

describe("stored paid permissions work again once paid sign-up is on", () => {
	it("returns the stored paid permission in GET /api/me and accepts it in an update", async () => {
		const app = appWith(true, [adminRole, storedRole]);
		const session = await login(app);
		const me = await json(await request(app, "/api/me", auth(session.cookie)));
		expect(me.permissions).toContain("manageContract");
		expect(
			(await updateRole(app, storedRole.id, ["manageContract"])).status,
		).toBe(200);
	});
});
