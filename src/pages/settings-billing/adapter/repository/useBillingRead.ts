import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../../../../adapter/repository/http/apiRequest";
import {
	CONFIRMATION_LIMIT_MS,
	CONFIRMATION_POLL_INTERVAL_MS,
	isPaymentPending,
} from "../../domain/BillingCheckoutReturn";
import type { BillingResponse } from "../../domain/BillingView";

export type BillingConfirmation = "off" | "polling" | "timed-out";

export function useBillingRead({
	confirming = false,
}: {
	confirming?: boolean;
} = {}) {
	const [billing, setBilling] = useState<BillingResponse | null>(null);
	const [failure, setFailure] = useState<unknown>(null);
	const [confirmation, setConfirmation] = useState<BillingConfirmation>(
		confirming ? "polling" : "off",
	);
	const reload = useCallback(
		() =>
			apiRequest<BillingResponse>("/billing")
				.then((value) => {
					setBilling(value);
					setFailure(null);
				})
				.catch((reason: unknown) => setFailure(reason)),
		[],
	);
	const recheck = useCallback(
		() =>
			apiRequest<BillingResponse>("/billing")
				.then((value) => {
					setBilling(value);
					setFailure(null);
					if (!isPaymentPending(value.contract)) setConfirmation("off");
				})
				.catch((reason: unknown) => setFailure(reason)),
		[],
	);
	useEffect(() => {
		if (confirmation !== "polling") return;
		let active = true;
		let pollTimer: ReturnType<typeof setTimeout> | undefined;
		const schedule = () => {
			pollTimer = setTimeout(poll, CONFIRMATION_POLL_INTERVAL_MS);
		};
		const poll = () => {
			apiRequest<BillingResponse>("/billing").then(
				(value) => {
					if (!active) return;
					setBilling(value);
					setFailure(null);
					if (isPaymentPending(value.contract)) schedule();
					else setConfirmation("off");
				},
				(reason: unknown) => {
					if (!active) return;
					setFailure(reason);
					schedule();
				},
			);
		};
		const limitTimer = setTimeout(() => {
			active = false;
			clearTimeout(pollTimer);
			setConfirmation("timed-out");
		}, CONFIRMATION_LIMIT_MS);
		poll();
		return () => {
			active = false;
			clearTimeout(pollTimer);
			clearTimeout(limitTimer);
		};
	}, [confirmation]);
	useEffect(() => {
		if (!confirming) void reload();
	}, [confirming, reload]);
	return { billing, failure, reload, confirmation, recheck };
}
