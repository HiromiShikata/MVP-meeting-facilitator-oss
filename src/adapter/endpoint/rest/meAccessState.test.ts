import { describe, expect, it } from "vitest";
import type { TenantContract } from "../../../domain/entity/TenantContract";
import { InMemoryTenantContractRepository } from "../../../domain/usecase/testing/tenantContractInMemoryRepositories";
import type { FacilitatorExtraDeps } from "./featureDeps";
import {
	type ContractRole,
	auth,
	json,
	login,
	makeApp,
	request,
	root,
	aoyama,
	tenant,
	inMemoryAuditDeps,
} from "./testApp";

const auditorRole: ContractRole = {
	id: "role-auditor",
	tenantId: tenant.id,
	name: "Auditor",
	fixed: null,
	permissions: ["viewAuditLog"],
};

const auditorApp = (extra?: FacilitatorExtraDeps) =>
	makeApp(
		{
			users: [aoyama],
			roles: [auditorRole],
			grants: [
				{
					userId: aoyama.id,
					roleId: auditorRole.id,
					organizations: [{ organizationId: root.id, includeChildren: true }],
				},
			],
		},
		{ extra },
	);

const contractWith = (
	status: TenantContract["status"],
	deletionScheduledAtIso: string | null = null,
): TenantContract => ({
	tenantId: tenant.id,
	planId: "standard",
	status,
	currentPeriodStartIso: "2026-12-01T00:00:00.000Z",
	currentPeriodEndIso: "2027-01-01T00:00:00.000Z",
	cancelRequestedAtIso: null,
	deletionScheduledAtIso,
	stripeCustomerId: null,
	stripeSubscriptionId: null,
	lastStripeEventAtIso: null,
});

const extraWith = (
	contracts: TenantContract[],
	paidSignUpEnabled: boolean,
): FacilitatorExtraDeps =>
	({
		identity: {},
		accountSecurity: {},
		audit: inMemoryAuditDeps(),
		operatorErrors: {},
		paidSignUp: paidSignUpEnabled ? { signUp: {}, billing: {} } : null,
		contracts: new InMemoryTenantContractRepository(contracts),
		usages: {},
		plans: [],
	}) as never;

const meOf = async (app: ReturnType<typeof makeApp>) => {
	const session = await login(app);
	return json(await request(app, "/api/me", auth(session.cookie)));
};

describe("GET /api/me carries the caller's permissions", () => {
	it("returns the permission names the caller holds in the tenant", async () => {
		const me = await meOf(auditorApp(extraWith([], false)));
		expect(me.permissions).toEqual(["viewAuditLog"]);
	});
	it("returns no permission names to a caller holding no grant", async () => {
		const app = makeApp(
			{ users: [aoyama], roles: [auditorRole], grants: [] },
			{ extra: extraWith([], false) },
		);
		const me = await meOf(app);
		expect(me.permissions).toEqual([]);
	});
});

describe("GET /api/me reports whether paid sign-up is enabled", () => {
	it.each([
		[false, false],
		[true, true],
	])(
		"paidSignUpEnabled is %s when the paid flag state is %s",
		async (expected, enabled) => {
			const me = await meOf(auditorApp(extraWith([], enabled)));
			expect(me.paidSignUpEnabled).toBe(expected ? true : undefined);
		},
	);
});

describe("GET /api/me reports the tenant's access stop", () => {
	it.each([
		["no contract row", null, null],
		["active", contractWith("active"), null],
		["cancelScheduled", contractWith("cancelScheduled"), null],
		[
			"awaitingPayment",
			contractWith("awaitingPayment"),
			{ kind: "paymentFailed", deletionScheduledAtIso: null },
		],
		[
			"paymentFailed",
			contractWith("paymentFailed"),
			{ kind: "paymentFailed", deletionScheduledAtIso: null },
		],
		[
			"ended with a deletion date",
			contractWith("ended", "2027-02-01T00:00:00.000Z"),
			{ kind: "ended", deletionScheduledAtIso: "2027-02-01T00:00:00.000Z" },
		],
		[
			"ended without a deletion date",
			contractWith("ended"),
			{ kind: "ended", deletionScheduledAtIso: null },
		],
	] as const)("reports the stop for %s", async (_label, contract, expected) => {
		const me = await meOf(
			auditorApp(extraWith(contract ? [contract] : [], true)),
		);
		expect(me.tenantAccessStop).toEqual(expected);
	});
});
