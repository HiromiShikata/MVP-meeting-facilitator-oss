import { useEffect, useState } from "react";
import { Button, Dialog, DialogContent, Input } from "../../components/ui";
import OrganizationTree from "./adapter/presentation/OrganizationTree";
import CsvUploadConfirmationDialog from "./adapter/presentation/CsvUploadConfirmationDialog";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";
import { organizationParentName } from "../../domain/entity/OrganizationParentName";
import { useDocumentTitle } from "../useDocumentTitle";
type Organization = { id: string; name: string; parentId: string | null };
type CsvError = { line: number; message: string; values: string[] };
function Upload({
	onDone,
	existingNames,
}: {
	onDone: () => void;
	existingNames: Set<string>;
}) {
	useDocumentTitle("組織");
	const [open, setOpen] = useState(false);
	const [preview, setPreview] = useState<{
		errors: CsvError[];
		rows: { line: number; values: string[] }[];
		text: string;
	}>();
	const parse = (text: string) => {
		const lines = text.trim().split(/\r?\n/);
		const names = new Set(
			lines.slice(1).map((line) => line.split(",")[0].trim()),
		);
		const errors: CsvError[] = [];
		if (lines.length < 2)
			errors.push({ line: 1, message: "CSVが空です", values: [] });
		lines.slice(1).forEach((line, index) => {
			const parent = line.split(",")[1]?.trim();
			if (parent && !names.has(parent) && !existingNames.has(parent))
				errors.push({
					line: index + 2,
					message: "親組織が不明です",
					values: line.split(",").map((value) => value.trim()),
				});
		});
		setPreview({
			errors,
			rows: lines.slice(1).map((line, index) => ({
				line: index + 2,
				values: line.split(",").map((value) => value.trim()),
			})),
			text,
		});
	};
	return (
		<>
			<Button type="button" onClick={() => setOpen(true)}>
				CSV をアップロード
			</Button>
			<Input
				className="organization-upload-input"
				style={{ display: "none" }}
				type="file"
				accept=".csv,text/csv"
				onChange={async (event) => {
					const file = event.target.files?.[0];
					if (file) parse(await file.text());
				}}
			/>
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent>
					{preview && (
						<CsvUploadConfirmationDialog
							importRows={preview.rows.filter(
								(row) =>
									!preview.errors.some((error) => error.line === row.line),
							)}
							errorRows={preview.errors}
							onCancel={() => {
								setOpen(false);
								setPreview(undefined);
							}}
							onImport={async () => {
								const invalid = new Set(
									preview.errors.map((error) => error.line),
								);
								const rows = preview.text
									.split(/\r?\n/)
									.slice(1)
									.filter((_line, index) => !invalid.has(index + 2));
								await facilitatorApiClient("/organizations/csv", {
									method: "POST",
									body: `組織名,親の組織名\n${rows.join("\n")}`,
								});
								setOpen(false);
								setPreview(undefined);
								onDone();
							}}
						/>
					)}
				</DialogContent>
			</Dialog>
		</>
	);
}
export type SettingsOrganizationsPageProps = { tenantSlug: string };
export default function SettingsOrganizationsPage({
	tenantSlug,
}: SettingsOrganizationsPageProps) {
	const [orgs, setOrgs] = useState<Organization[]>([]);
	const [memberCounts, setMemberCounts] = useState<Record<string, number>>({});
	const load = () =>
		Promise.all([
			facilitatorApiClient<{ organizations: Organization[] }>("/organizations"),
			facilitatorApiClient<{ users: { organizations?: Organization[] }[] }>(
				"/users",
			),
		]).then(([organizationData, userData]) => {
			setOrgs(organizationData.organizations || []);
			const counts: Record<string, number> = {};
			for (const user of userData.users) {
				for (const organization of user.organizations || []) {
					counts[organization.id] = (counts[organization.id] || 0) + 1;
				}
			}
			setMemberCounts(counts);
		});
	useEffect(() => {
		void load();
	}, []);
	return (
		<>
			<div className="page-heading">
				<h1>組織</h1>
				<div className="actions">
					<Upload
						onDone={load}
						existingNames={
							new Set([
								...orgs.map((organization) => organization.name),
								tenantSlug,
							])
						}
					/>
					<Button
						type="button"
						onClick={() => {
							const csv = `組織名,親の組織名\n${orgs.map((organization) => `${organization.name},${organizationParentName(organization, orgs)}`).join("\n")}`;
							const link = document.createElement("a");
							link.href = URL.createObjectURL(
								new Blob([csv], { type: "text/csv" }),
							);
							link.download = "organizations.csv";
							link.click();
							URL.revokeObjectURL(link.href);
						}}
					>
						CSV をダウンロード
					</Button>
				</div>
			</div>
			<OrganizationTree
				rows={[...orgs]
					.sort((left, right) => {
						if (!left.parentId && right.parentId) return -1;
						if (left.parentId && !right.parentId) return 1;
						return left.name.localeCompare(right.name, "ja");
					})
					.map((organization) => ({
						id: organization.id,
						name: organization.name,
						depth: organization.parentId ? 1 : 0,
						memberCount: memberCounts[organization.id] || 0,
					}))}
				showActions={false}
			/>
		</>
	);
}
