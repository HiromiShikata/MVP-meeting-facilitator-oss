import type { TenantStripeEvent } from "../../../domain/entity/TenantStripeEvent";

const invalid = () => new Error("stripeWebhookEventInvalid");

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const recordOf = (value: unknown): Record<string, unknown> => {
	if (!isRecord(value)) throw invalid();
	return value;
};

const textOf = (source: Record<string, unknown>, key: string): string => {
	const value = source[key];
	if (typeof value !== "string" || value === "") throw invalid();
	return value;
};

const textOrNull = (value: unknown): string | null =>
	typeof value === "string" && value !== "" ? value : null;

const integerOf = (source: Record<string, unknown>, key: string): number => {
	const value = source[key];
	if (typeof value !== "number" || !Number.isInteger(value)) throw invalid();
	return value;
};

const booleanOf = (source: Record<string, unknown>, key: string): boolean => {
	const value = source[key];
	if (typeof value !== "boolean") throw invalid();
	return value;
};

const isoOfSeconds = (seconds: number) =>
	new Date(seconds * 1000).toISOString();

const nullableIsoOfSeconds = (source: Record<string, unknown>, key: string) => {
	const value = source[key];
	return typeof value === "number" ? isoOfSeconds(value) : null;
};

const subscriptionPeriodEnd = (subscription: Record<string, unknown>) => {
	const items = subscription.items;
	if (isRecord(items) && Array.isArray(items.data)) {
		const first = items.data[0];
		if (isRecord(first) && typeof first.current_period_end === "number")
			return isoOfSeconds(first.current_period_end);
	}
	return nullableIsoOfSeconds(subscription, "current_period_end");
};

const firstLinePeriod = (invoice: Record<string, unknown>) => {
	const lines = recordOf(invoice.lines);
	if (!Array.isArray(lines.data)) throw invalid();
	const [first] = lines.data;
	const period = recordOf(recordOf(first).period);
	return {
		periodStartIso: isoOfSeconds(integerOf(period, "start")),
		periodEndIso: isoOfSeconds(integerOf(period, "end")),
	};
};

const bindingOfMetadata = (metadata: unknown) => {
	const source = isRecord(metadata) ? metadata : {};
	return {
		productKey: textOrNull(source.product),
		tenantId: textOrNull(source.tenant_id),
	};
};

const subscriptionDetailsOf = (
	invoice: Record<string, unknown>,
): Record<string, unknown> | null => {
	const parent = invoice.parent;
	if (!isRecord(parent) || parent.type !== "subscription_details") return null;
	return isRecord(parent.subscription_details)
		? parent.subscription_details
		: null;
};

export function parseStripeWebhookEvent(raw: unknown): TenantStripeEvent {
	const root = recordOf(raw);
	const id = textOf(root, "id");
	const type = textOf(root, "type");
	const createdAtIso = isoOfSeconds(integerOf(root, "created"));
	const object = recordOf(recordOf(root.data).object);
	const unhandled = { id, createdAtIso, type: "unhandled" } as const;
	switch (type) {
		case "checkout.session.completed":
			if (typeof object.subscription !== "string") return unhandled;
			return {
				id,
				createdAtIso,
				type,
				customerId: textOf(object, "customer"),
				stripeSessionId: textOf(object, "id"),
				subscriptionId: object.subscription,
				...bindingOfMetadata(object.metadata),
			};
		case "invoice.paid": {
			const details = subscriptionDetailsOf(object);
			if (details === null) return unhandled;
			return {
				id,
				createdAtIso,
				type,
				invoiceId: textOf(object, "id"),
				amountDueYen: integerOf(object, "amount_due"),
				...firstLinePeriod(object),
				subscriptionId: textOf(details, "subscription"),
				...bindingOfMetadata(details.metadata),
			};
		}
		case "invoice.payment_failed": {
			const details = subscriptionDetailsOf(object);
			if (details === null) return unhandled;
			return {
				id,
				createdAtIso,
				type,
				invoiceId: textOf(object, "id"),
				amountDueYen: integerOf(object, "amount_due"),
				subscriptionId: textOf(details, "subscription"),
				...bindingOfMetadata(details.metadata),
			};
		}
		case "customer.subscription.updated":
			return {
				id,
				createdAtIso,
				type,
				subscriptionId: textOf(object, "id"),
				cancelAtPeriodEnd: booleanOf(object, "cancel_at_period_end"),
				currentPeriodEndIso: subscriptionPeriodEnd(object),
				...bindingOfMetadata(object.metadata),
			};
		case "customer.subscription.deleted":
			return {
				id,
				createdAtIso,
				type,
				subscriptionId: textOf(object, "id"),
				currentPeriodEndIso: subscriptionPeriodEnd(object),
				...bindingOfMetadata(object.metadata),
			};
		default:
			return unhandled;
	}
}
