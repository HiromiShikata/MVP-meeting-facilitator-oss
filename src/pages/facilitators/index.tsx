import { useEffect, useState } from "react";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";
import FacilitatorsPresentation from "./adapter/presentation/FacilitatorsPresentation";
import { useDocumentTitle } from "../useDocumentTitle";
type Row = {
	id: string;
	name: string;
	purpose: string;
	inviteEmail: string;
	joinedMeetingCount: number;
	iconUrl: string | null;
};
export default function FacilitatorsPage({
	tenantSlug,
}: {
	tenantSlug: string;
}) {
	useDocumentTitle("ファシリテーター");
	const [rows, setRows] = useState<Row[]>([]);
	const load = () =>
		void facilitatorApiClient<{ facilitators: Row[] }>("/facilitators").then(
			(value) => setRows(value.facilitators),
		);
	useEffect(load, []);
	const add = async (value: {
		name: string;
		purpose: string;
		inviteEmail: string;
	}) => {
		await facilitatorApiClient("/facilitators", {
			method: "POST",
			body: JSON.stringify(value),
		});
		load();
	};
	return (
		<FacilitatorsPresentation tenantSlug={tenantSlug} rows={rows} onAdd={add} />
	);
}
