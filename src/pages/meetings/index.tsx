import { useEffect, useState } from "react";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";
import MeetingsPresentation from "./adapter/presentation/MeetingsPresentation";
import { useDocumentTitle } from "../useDocumentTitle";
type Row = {
	id: string;
	title: string;
	startsAt: string;
	endsAt: string;
	status: string;
	organizationId: string;
	facilitatorId: string | null;
	facilitatorName: string | null;
	thumbnailUrl: string | null;
};
type Data = {
	meetings: Row[];
	organizations: { id: string; name: string }[];
	facilitators: { id: string; name: string }[];
	canChangeFacilitator: boolean;
};
export default function MeetingsPage({ tenantSlug }: { tenantSlug: string }) {
	useDocumentTitle("会議");
	const params = new URLSearchParams(location.search);
	const [q, setQ] = useState(params.get("q") ?? "");
	const [status, setStatus] = useState(params.get("status") ?? "");
	const [organization, setOrganization] = useState(
		params.get("organization") ?? "",
	);
	const [data, setData] = useState<Data>({
		meetings: [],
		organizations: [],
		facilitators: [],
		canChangeFacilitator: false,
	});
	useEffect(() => {
		void facilitatorApiClient<Data>(
			`/meetings?q=${encodeURIComponent(q)}&status=${encodeURIComponent(status)}&organization=${encodeURIComponent(organization)}`,
		).then(setData);
	}, [q, status, organization]);
	const filter = (key: string, value: string) => {
		const next = new URLSearchParams(location.search);
		value ? next.set(key, value) : next.delete(key);
		history.replaceState(null, "", `/${tenantSlug}/meetings?${next}`);
		if (key === "q") setQ(value);
		if (key === "status") setStatus(value);
		if (key === "organization") setOrganization(value);
	};
	const change = (id: string, facilitatorId: string) =>
		void facilitatorApiClient(`/meetings/${id}/facilitator`, {
			method: "PUT",
			body: JSON.stringify({ facilitatorId: facilitatorId || null }),
		});
	return (
		<MeetingsPresentation
			tenantSlug={tenantSlug}
			rows={data.meetings}
			organizations={data.organizations}
			facilitators={data.facilitators}
			canChangeFacilitator={data.canChangeFacilitator}
			q={q}
			status={status}
			organization={organization}
			onFilterChange={filter}
			onFacilitatorChange={change}
		/>
	);
}
