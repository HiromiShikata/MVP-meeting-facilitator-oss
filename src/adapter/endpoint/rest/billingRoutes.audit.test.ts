import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { TenantContract } from "../../../domain/entity/TenantContract";
import {
	InMemoryTenantContractRepository,
	InMemoryTenantPaymentRepository,
	InMemoryTenantUsageRepository,
} from "../../../domain/usecase/testing/tenantContractInMemoryRepositories";
import { createBillingRoutes, type BillingRouteDeps } from "./billingRoutes";
import type { TenantAuditEntry } from "./tenantAuditRecorder";

const contractOf = (status: TenantContract["status"]): TenantContract => ({
	tenantId: "tenant-a",
	planId: "standard",
	status,
	currentPeriodStartIso: "2026-01-01T00:00:00.000Z",
	currentPeriodEndIso: "2026-02-01T00:00:00.000Z",
	cancelRequestedAtIso: null,
	deletionScheduledAtIso: null,
	stripeCustomerId: "cus_a",
	stripeSubscriptionId: "sub_a",
	lastStripeEventAtIso: null,
});

const setup = (status: TenantContract["status"]) => {
	const entries: TenantAuditEntry[] = [];
	const deps = {
		contracts: new InMemoryTenantContractRepository([contractOf(status)]),
		payments: new InMemoryTenantPaymentRepository(),
		usages: new InMemoryTenantUsageRepository(),
		plans: [],
		stripe: {
			setSubscriptionCancelAtPeriodEnd: async () => {},
		},
		clock: { nowIso: () => "2026-01-15T00:00:00.000Z" },
		newId: () => "key-1",
		userHasAgreedCurrentTerms: async () => true,
		requirePermission: async () => true,
		appBaseUrl: "https://app.example.test",
		tenantAudit: async (entry: TenantAuditEntry) => {
			entries.push(entry);
		},
	} as unknown as BillingRouteDeps;
	const auth = {
		requireAuth: async () => ({
			tenant: { id: "tenant-a", slug: "kakuu" },
			user: { id: "u-1" },
		}),
	};
	return {
		entries,
		app: new Hono().route("/", createBillingRoutes(deps, auth)),
	};
};

describe("billing cancel and withdraw record the contract change by the user", () => {
	it.each([
		{
			label: "cancelling an active contract",
			status: "active" as const,
			path: "/billing/cancel",
			action: "contractCancel",
		},
		{
			label: "withdrawing a scheduled cancellation",
			status: "cancelScheduled" as const,
			path: "/billing/cancel/withdraw",
			action: "contractWithdraw",
		},
	])("records $label", async ({ status, path, action }) => {
		const { app, entries } = setup(status);
		const response = await app.request(path, { method: "POST" });
		expect(response.status).toBe(200);
		expect(entries).toEqual([
			{
				tenantId: "tenant-a",
				userId: "u-1",
				action,
				targetType: "contract",
				targetId: "tenant-a",
				clientIp: null,
			},
		]);
	});

	it("records nothing when the contract already has the requested state", async () => {
		const { app, entries } = setup("cancelScheduled");
		const response = await app.request("/billing/cancel", { method: "POST" });
		expect(response.status).toBe(200);
		expect(entries).toEqual([]);
	});
});
