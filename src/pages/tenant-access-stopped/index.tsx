import type { ReactNode } from "react";
import { ApiError } from "../../adapter/repository/http/apiRequest";
import { apiFailureMessage } from "../../adapter/presentation/apiFailureMessage";
import { formatJapaneseDate } from "../../adapter/presentation/formatJapaneseDate";
import { useSingleAction } from "../../adapter/presentation/useSingleAction";
import { Alert, LoadingStatus } from "../../components/ui";
import type { PermissionKey } from "../../domain/entity/Permission";
import type { TenantAccessStop } from "../../domain/entity/TenantAccessStop";
import {
	openBillingPortal,
	startBillingCheckout,
} from "../settings-billing/adapter/repository/billingRequests";
import { useBillingRead } from "../settings-billing/adapter/repository/useBillingRead";
import TenantAccessStoppedScreen from "./adapter/presentation/TenantAccessStoppedScreen";
import { useDocumentTitle } from "../useDocumentTitle";

export default function TenantAccessStoppedPage({
	children,
	tenantName,
	tenantSlug,
	permissions,
	stop,
}: {
	children: ReactNode;
	tenantName: string;
	tenantSlug: string;
	permissions: readonly PermissionKey[];
	stop: TenantAccessStop | null;
}) {
	useDocumentTitle(
		stop === null
			? ""
			: stop.kind === "ended"
				? "契約期間が終了しました"
				: "お支払いを確認できません",
	);
	if (stop === null) return <>{children}</>;
	const deletionScheduledLabel =
		stop.deletionScheduledAtIso === null
			? null
			: formatJapaneseDate(stop.deletionScheduledAtIso);
	if (!permissions.includes("manageContract"))
		return (
			<TenantAccessStoppedScreen
				kind={stop.kind}
				tenantName={tenantName}
				deletionScheduledLabel={deletionScheduledLabel}
				canManageContract={false}
				dataExportHref={`/${tenantSlug}/settings/data-export`}
				planId={null}
			/>
		);
	return (
		<ManagedTenantAccessStoppedPage
			kind={stop.kind}
			tenantName={tenantName}
			tenantSlug={tenantSlug}
			deletionScheduledLabel={deletionScheduledLabel}
		/>
	);
}

function ManagedTenantAccessStoppedPage({
	kind,
	tenantName,
	tenantSlug,
	deletionScheduledLabel,
}: {
	kind: TenantAccessStop["kind"];
	tenantName: string;
	tenantSlug: string;
	deletionScheduledLabel: string | null;
}) {
	const { billing, failure } = useBillingRead();
	const { busy, errorMessage, run } = useSingleAction();
	if (failure !== null) return <Alert>{apiFailureMessage(failure)}</Alert>;
	if (billing === null) return <LoadingStatus />;
	const contract = billing.contract;
	const redirect = (request: Promise<{ url: string }>) =>
		request.then((value) => {
			window.location.assign(value.url);
		});
	const startCheckout = (planId: string) =>
		startBillingCheckout(planId).then(
			(value) => {
				window.location.assign(value.url);
			},
			(failure: unknown) => {
				if (
					failure instanceof ApiError &&
					failure.code === "checkoutPaymentConfirming"
				) {
					window.location.assign(
						`/${tenantSlug}/settings/billing?checkout=success`,
					);
					return;
				}
				throw failure;
			},
		);
	return (
		<TenantAccessStoppedScreen
			kind={kind}
			tenantName={tenantName}
			deletionScheduledLabel={deletionScheduledLabel}
			canManageContract={true}
			dataExportHref={`/${tenantSlug}/settings/data-export`}
			planId={contract?.planId ?? null}
			busy={busy}
			errorMessage={errorMessage}
			onOpenPortal={() =>
				run(() =>
					contract?.status === "awaitingPayment"
						? startCheckout(contract.planId)
						: redirect(openBillingPortal()),
				)
			}
			onStartCheckout={(planId) => run(() => startCheckout(planId))}
		/>
	);
}
