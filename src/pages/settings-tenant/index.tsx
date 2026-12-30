import { useEffect, useState } from "react";
import TenantSettingsForm from "./adapter/presentation/TenantSettingsForm";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";
import { useDocumentTitle } from "../useDocumentTitle";
type Tenant = { companyName: string; retentionDays: number | null };
export type SettingsTenantPageProps = { tenantSlug: string };
export default function SettingsTenantPage(_props: SettingsTenantPageProps) {
	useDocumentTitle("テナント設定");
	const [tenant, setTenant] = useState<Tenant>();
	useEffect(() => {
		facilitatorApiClient<Tenant>("/tenant").then(setTenant);
	}, []);
	return (
		<>
			<h1>テナント設定</h1>
			{tenant && (
				<TenantSettingsForm
					companyName={tenant.companyName}
					retentionDays={tenant.retentionDays}
					onSubmit={(value) => {
						void facilitatorApiClient("/tenant", {
							method: "PUT",
							headers: { "content-type": "application/json" },
							body: JSON.stringify(value),
						});
					}}
				/>
			)}
		</>
	);
}
