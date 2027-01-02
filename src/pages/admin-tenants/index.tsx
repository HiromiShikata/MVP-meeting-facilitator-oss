import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "../../components/ui";
import TenantListTable from "./adapter/presentation/TenantListTable";
import TenantCreateForm from "./adapter/presentation/TenantCreateForm";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";
import { useDocumentTitle } from "../useDocumentTitle";
type Tenant = { slug: string; companyName: string; status: string };
export type AdminTenantsPageProps = { tenantSlug: string };
export default function AdminTenantsPage(_props: AdminTenantsPageProps) {
	useDocumentTitle("テナント一覧");
	const [tenants, setTenants] = useState<Tenant[]>([]);
	const [open, setOpen] = useState(false);
	const [created, setCreated] = useState<Tenant>();
	const load = () =>
		facilitatorApiClient<{ tenants: Tenant[] }>("/admin/tenants").then((d) =>
			setTenants(d.tenants || []),
		);
	useEffect(() => {
		void load();
	}, []);
	return (
		<>
			<div className="page-heading">
				<h1>テナント一覧</h1>
				<button type="button" onClick={() => setOpen(true)}>
					テナントを追加
				</button>
			</div>
			{created && (
				<div>
					<p>招待リンク</p>
					<p>{created.slug}</p>
				</div>
			)}
			<TenantListTable
				tenants={
					created && !tenants.some((tenant) => tenant.slug === created.slug)
						? [...tenants, created]
						: tenants
				}
				onSelect={(slug) => {
					location.href = `/admin/tenants/${slug}`;
				}}
			/>
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent>
					<DialogTitle>テナントを作成</DialogTitle>
					<TenantCreateForm
						onSubmit={async (value) => {
							await facilitatorApiClient<Tenant>("/admin/tenants", {
								method: "POST",
								headers: { "content-type": "application/json" },
								body: JSON.stringify({
									companyName: value.companyName,
									slug: value.slug,
									ownerName: value.ownerName,
									ownerEmail: value.ownerEmail,
								}),
							});
							setCreated({
								slug: value.slug,
								companyName: value.companyName,
								status: "active",
							});
							setOpen(false);
							void load();
						}}
					/>
				</DialogContent>
			</Dialog>
		</>
	);
}
