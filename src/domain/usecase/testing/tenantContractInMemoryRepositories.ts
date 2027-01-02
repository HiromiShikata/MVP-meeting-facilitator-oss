import type { TenantCheckoutSession } from "../../entity/TenantCheckoutSession";
import type { TenantContract } from "../../entity/TenantContract";
import type { TenantPayment } from "../../entity/TenantPayment";
import type { TenantMeetingMinuteReservation } from "../../entity/TenantMeetingMinuteReservation";
import type { TenantStripeEventRecord } from "../../entity/TenantStripeEvent";
import type { TenantUsage } from "../../entity/TenantUsage";
import type { TenantCheckoutSessionRepository } from "../adapter-interface/repository/TenantCheckoutSessionRepository";
import type { TenantContractRepository } from "../adapter-interface/repository/TenantContractRepository";
import type { TenantPaymentRepository } from "../adapter-interface/repository/TenantPaymentRepository";
import type { TenantStripeEventRepository } from "../adapter-interface/repository/TenantStripeEventRepository";
import type { TenantMeetingMinuteReservationRepository } from "../adapter-interface/repository/TenantMeetingMinuteReservationRepository";
import type { TenantUsageRepository } from "../adapter-interface/repository/TenantUsageRepository";

export class InMemoryTenantContractRepository
	implements TenantContractRepository
{
	readonly rows = new Map<string, TenantContract>();
	constructor(contracts: TenantContract[] = []) {
		for (const contract of contracts)
			this.rows.set(contract.tenantId, contract);
	}
	async findByTenantId(tenantId: string) {
		return this.rows.get(tenantId) ?? null;
	}
	async listTenantIdsDueForDeletion(nowIso: string) {
		return [...this.rows.values()]
			.filter(
				(contract) =>
					contract.status === "ended" &&
					contract.deletionScheduledAtIso !== null &&
					contract.deletionScheduledAtIso <= nowIso,
			)
			.map((contract) => contract.tenantId)
			.sort();
	}
	async save(contract: TenantContract) {
		this.rows.set(contract.tenantId, contract);
	}
	async insertIfAbsent(contract: TenantContract) {
		if (this.rows.has(contract.tenantId)) return false;
		this.rows.set(contract.tenantId, contract);
		return true;
	}
	async saveIfLastStripeEventIs(
		contract: TenantContract,
		expectedLastStripeEventAtIso: string | null,
	) {
		const current = this.rows.get(contract.tenantId);
		if (
			current === undefined ||
			current.lastStripeEventAtIso !== expectedLastStripeEventAtIso ||
			(current.revision ?? 0) !== (contract.revision ?? 0)
		)
			return false;
		this.rows.set(contract.tenantId, {
			...contract,
			revision: (current.revision ?? 0) + 1,
		});
		return true;
	}
}

export class InMemoryTenantCheckoutSessionRepository
	implements TenantCheckoutSessionRepository
{
	readonly rows = new Map<string, TenantCheckoutSession>();
	async findByTenantId(tenantId: string) {
		return this.rows.get(tenantId) ?? null;
	}
	async reserve(input: {
		tenantId: string;
		expected: { attemptId: string; stripeSessionId: string | null } | null;
		next: { planId: string; attemptId: string; startedAtIso: string };
	}) {
		const current = this.rows.get(input.tenantId);
		if (input.expected === null) {
			if (current !== undefined) return false;
		} else if (
			current?.attemptId !== input.expected.attemptId ||
			current.stripeSessionId !== input.expected.stripeSessionId
		)
			return false;
		this.rows.set(input.tenantId, {
			tenantId: input.tenantId,
			planId: input.next.planId,
			attemptId: input.next.attemptId,
			stripeSessionId: null,
			startedAtIso: input.next.startedAtIso,
		});
		return true;
	}
	async settleStripeSession(input: {
		tenantId: string;
		stripeSessionId: string;
	}) {
		const current = this.rows.get(input.tenantId);
		if (current?.stripeSessionId !== input.stripeSessionId) return false;
		this.rows.delete(input.tenantId);
		return true;
	}
	async attachStripeSession(input: {
		tenantId: string;
		attemptId: string;
		stripeSessionId: string;
	}) {
		const current = this.rows.get(input.tenantId);
		if (current === undefined || current.attemptId !== input.attemptId)
			return false;
		this.rows.set(input.tenantId, {
			...current,
			stripeSessionId: input.stripeSessionId,
		});
		return true;
	}
}

export class InMemoryTenantPaymentRepository
	implements TenantPaymentRepository
{
	readonly rows: TenantPayment[] = [];
	async save(payment: TenantPayment) {
		const exists = this.rows.some(
			(row) =>
				row.stripeInvoiceId === payment.stripeInvoiceId &&
				row.result === payment.result,
		);
		if (!exists) this.rows.push(payment);
	}
	async listByTenant(tenantId: string) {
		return this.rows.filter((row) => row.tenantId === tenantId);
	}
}

export class InMemoryTenantUsageRepository implements TenantUsageRepository {
	readonly rows: TenantUsage[] = [];
	async add(usage: TenantUsage) {
		const exists = this.rows.some(
			(row) =>
				row.tenantId === usage.tenantId &&
				row.periodStartIso === usage.periodStartIso &&
				row.meetingId === usage.meetingId,
		);
		if (exists) return false;
		this.rows.push(usage);
		return true;
	}
	async listByPeriod(tenantId: string, periodStartIso: string) {
		return this.rows.filter(
			(row) =>
				row.tenantId === tenantId && row.periodStartIso === periodStartIso,
		);
	}
}

export class InMemoryTenantStripeEventRepository
	implements TenantStripeEventRepository
{
	readonly rows = new Map<string, TenantStripeEventRecord>();
	async hasProcessed(eventId: string) {
		return this.rows.has(eventId);
	}
	async markProcessed(record: TenantStripeEventRecord) {
		if (this.rows.has(record.eventId)) return false;
		this.rows.set(record.eventId, record);
		return true;
	}
}

export class InMemoryTenantMeetingMinuteReservationRepository
	implements TenantMeetingMinuteReservationRepository
{
	readonly rows: TenantMeetingMinuteReservation[] = [];
	constructor(private readonly usages: TenantUsageRepository) {}
	async reserve(
		reservation: TenantMeetingMinuteReservation,
		includedMinutes: number,
		nowIso: string,
	) {
		const usedMinutes = (
			await this.usages.listByPeriod(
				reservation.tenantId,
				reservation.periodStartIso,
			)
		).reduce((total, usage) => total + usage.usedMinutes, 0);
		const reservedByOthers = this.rows
			.filter(
				(row) =>
					row.tenantId === reservation.tenantId &&
					row.periodStartIso === reservation.periodStartIso &&
					row.meetingId !== reservation.meetingId &&
					row.expiresAtIso > nowIso,
			)
			.reduce((total, row) => total + row.reservedMinutes, 0);
		if (usedMinutes + reservedByOthers >= includedMinutes) return false;
		const index = this.rows.findIndex(
			(row) =>
				row.tenantId === reservation.tenantId &&
				row.periodStartIso === reservation.periodStartIso &&
				row.meetingId === reservation.meetingId,
		);
		if (index === -1) this.rows.push({ ...reservation });
		else this.rows[index] = { ...reservation };
		return true;
	}
	async release(meetingId: string) {
		for (let index = this.rows.length - 1; index >= 0; index--)
			if (this.rows[index]?.meetingId === meetingId) this.rows.splice(index, 1);
	}
	async listByPeriod(tenantId: string, periodStartIso: string) {
		return this.rows
			.filter(
				(row) =>
					row.tenantId === tenantId && row.periodStartIso === periodStartIso,
			)
			.map((row) => ({ ...row }));
	}
}
