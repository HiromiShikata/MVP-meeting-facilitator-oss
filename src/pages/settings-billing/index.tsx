import { useEffect, useState } from "react";
import { apiFailureMessage } from "../../adapter/presentation/apiFailureMessage";
import { useSingleAction } from "../../adapter/presentation/useSingleAction";
import { Alert, PageHeading, LoadingStatus } from "../../components/ui";
import { notifySessionChanged } from "../app-shell/domain/sessionChanged";
import BillingConfirmationPanel from "./adapter/presentation/BillingConfirmationPanel";
import BillingContractPanel from "./adapter/presentation/BillingContractPanel";
import {
	cancelBilling,
	openBillingPortal,
	startBillingCheckout,
	withdrawBillingCancel,
} from "./adapter/repository/billingRequests";
import { useBillingRead } from "./adapter/repository/useBillingRead";
import { checkoutReturnOf } from "./domain/BillingCheckoutReturn";
import { billingActionsOf } from "./domain/BillingView";
import { useDocumentTitle } from "../useDocumentTitle";

export default function SettingsBillingPage({
	tenantSlug,
}: {
	tenantSlug: string;
}) {
	useDocumentTitle("契約と支払い");
	const [checkoutReturn] = useState(() =>
		checkoutReturnOf(window.location.search),
	);
	const { billing, failure, reload, confirmation, recheck } = useBillingRead({
		confirming: checkoutReturn === "success",
	});
	const { busy, errorMessage, run } = useSingleAction();
	const [returnCleared, setReturnCleared] = useState(false);
	useEffect(() => {
		if (
			checkoutReturn !== "success" ||
			confirmation !== "off" ||
			billing === null
		)
			return;
		if (returnCleared) return;
		const url = new URL(window.location.href);
		url.searchParams.delete("checkout");
		window.history.replaceState(window.history.state, "", url);
		notifySessionChanged();
		setReturnCleared(true);
	}, [checkoutReturn, confirmation, billing, returnCleared]);
	if (confirmation === "polling" || confirmation === "timed-out")
		return (
			<BillingConfirmationPanel
				phase={confirmation}
				busy={busy}
				portalAvailable={
					billing !== null &&
					billing.contract !== null &&
					billingActionsOf(billing.contract.status).portal
				}
				onRecheck={() => run(() => recheck())}
				onOpenPortal={() =>
					run(() =>
						openBillingPortal().then((value) => {
							window.location.assign(value.url);
						}),
					)
				}
			/>
		);
	return (
		<>
			{!billing && <PageHeading title="契約と支払い" />}
			{errorMessage !== null && <Alert>{errorMessage}</Alert>}
			{failure !== null && (
				<Alert>
					{apiFailureMessage(failure)}
					<button type="button" onClick={() => void reload()}>
						再試行
					</button>
				</Alert>
			)}
			{!billing && failure === null && <LoadingStatus />}
			{billing && (
				<BillingContractPanel
					contract={billing.contract}
					payments={billing.payments}
					dataExportHref={`/${tenantSlug}/settings/data-export`}
					busy={busy}
					onCancel={() => run(() => cancelBilling().then(reload))}
					onWithdrawCancel={() =>
						run(() => withdrawBillingCancel().then(reload))
					}
					onOpenPortal={() =>
						run(() =>
							openBillingPortal().then((value) => {
								window.location.assign(value.url);
							}),
						)
					}
					onStartCheckout={(planId) =>
						run(() =>
							startBillingCheckout(planId).then((value) => {
								window.location.assign(value.url);
							}),
						)
					}
				/>
			)}
		</>
	);
}
