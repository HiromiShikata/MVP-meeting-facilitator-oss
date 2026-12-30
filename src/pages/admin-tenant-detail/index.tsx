import { useEffect, useState } from "react";
import TenantDetailForm from "./adapter/presentation/TenantDetailForm";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";
import { useDocumentTitle } from "../useDocumentTitle";
type Tenant = {
	companyName: string;
	slug: string;
	ownerName?: string;
	owners?: { id: string; name: string; email: string }[];
};
export type AdminTenantDetailPageProps = { slug?: string; tenantSlug: string };
export default function AdminTenantDetailPage({
	slug = "",
}: AdminTenantDetailPageProps) {
	useDocumentTitle("テナント詳細");
	const [tenant, setTenant] = useState<Tenant>();
	const [stopped, setStopped] = useState(false);
	useEffect(() => {
		facilitatorApiClient<Tenant>(`/admin/tenants/${slug}`).then(setTenant);
	}, [slug]);
	return (
		<>
			<h1>テナント詳細</h1>
			{tenant && (
				<TenantDetailForm
					companyName={tenant.companyName}
					slug={tenant.slug}
					ownerName={tenant.ownerName || ""}
					owners={tenant.owners}
					onSubmit={(companyName, updatedSlug, ownerUserId) => {
						void facilitatorApiClient(`/admin/tenants/${slug}`, {
							method: "PUT",
							headers: { "content-type": "application/json" },
							body: JSON.stringify({
								companyName,
								slug: updatedSlug,
								ownerUserId,
							}),
						});
					}}
					onStop={() => {
						void facilitatorApiClient(`/admin/tenants/${slug}/status`, {
							method: "PUT",
						});
						setStopped(true);
					}}
				/>
			)}
			{stopped && <p>停止中</p>}
		</>
	);
}
