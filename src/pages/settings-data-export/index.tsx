import { apiFailureMessage } from "../../adapter/presentation/apiFailureMessage";
import { useSingleAction } from "../../adapter/presentation/useSingleAction";
import { ApiError } from "../../adapter/repository/http/apiRequest";
import { Alert, PageHeading, LoadingStatus } from "../../components/ui";
import { useAppShellMe } from "../app-shell/adapter/repository/useAppShellMe";
import { useBillingRead } from "../settings-billing/adapter/repository/useBillingRead";
import DataExportPanel from "./adapter/presentation/DataExportPanel";
import { requestDataExport } from "./adapter/repository/dataExportRequests";
import { useDataExportFilesRead } from "./adapter/repository/useDataExportFilesRead";
import { useDataExportRead } from "./adapter/repository/useDataExportRead";
import { dataExportStateOf } from "./domain/TenantDataExportView";
import { useDocumentTitle } from "../useDocumentTitle";

export default function SettingsDataExportPage() {
	useDocumentTitle("データのエクスポート");
	const { items, failure, reload } = useDataExportRead();
	const { billing, failure: billingFailure } = useBillingRead();
	const me = useAppShellMe();
	const { busy, errorMessage, run } = useSingleAction();
	const nowIso = new Date().toISOString();
	const fileLists = useDataExportFilesRead(
		(items ?? [])
			.filter((item) => dataExportStateOf(item, nowIso) === "ready")
			.map((item) => item.id),
	);
	const billingForbidden =
		billingFailure instanceof ApiError && billingFailure.status === 403;
	return (
		<>
			<PageHeading title="データのエクスポート" />
			{failure !== null && <Alert>{apiFailureMessage(failure)}</Alert>}
			{errorMessage !== null && <Alert>{errorMessage}</Alert>}
			{billingFailure !== null && !billingForbidden && (
				<Alert>保持期限: {apiFailureMessage(billingFailure)}</Alert>
			)}
			{(items === null || me === null) && failure === null && <LoadingStatus />}
			{items !== null && me !== null && (
				<DataExportPanel
					tenantName={me.tenantName}
					retentionDeadlineIso={
						billing?.contract?.deletionScheduledAtIso ?? null
					}
					items={items}
					fileLists={fileLists}
					nowIso={nowIso}
					creating={busy}
					onCreate={() => run(() => requestDataExport().then(reload))}
				/>
			)}
		</>
	);
}
