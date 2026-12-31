import { useEffect, useState } from "react";
import {
	Dialog,
	DialogContent,
	DialogTitle,
	Input,
	Label,
} from "../../components/ui";
import UserListTable from "./adapter/presentation/UserListTable";
import UserInviteDialog from "./adapter/presentation/UserInviteDialog";
import CsvUploadConfirmationDialog from "../settings-organizations/adapter/presentation/CsvUploadConfirmationDialog";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";
import { useDocumentTitle } from "../useDocumentTitle";
import { usePaidSignUpEnabled } from "../../components/ui/paidSignUpFlag";
type Org = { id: string; name: string; parentId: string | null };
type Role = { id: string; name: string; fixed?: string | null };
type User = {
	id: string;
	name: string;
	email: string;
	organizationId: string | null;
	roleNames: string[];
	status: string;
	organizations?: Org[];
};
const parseCsv = (text: string) =>
	text
		.trim()
		.split(/\r?\n/)
		.slice(1)
		.map((line, index) => ({
			line: index + 2,
			values: line.split(","),
		}));
export type SettingsUsersPageProps = { tenantSlug: string };
export default function SettingsUsersPage({
	tenantSlug,
}: SettingsUsersPageProps) {
	useDocumentTitle("ユーザー");
	const paidSignUpEnabled = usePaidSignUpEnabled();
	const [users, setUsers] = useState<User[]>([]);
	const [orgs, setOrgs] = useState<Org[]>([]);
	const [roles, setRoles] = useState<Role[]>([]);
	const [invite, setInvite] = useState(false);
	const [link, setLink] = useState("");
	const [userUploadText, setUserUploadText] = useState<string>();
	const load = () => {
		const search = new URLSearchParams(location.search);
		const filters = new URLSearchParams();
		for (const key of ["q", "organization"]) {
			if (search.has(key)) filters.set(key, search.get(key) || "");
		}
		const userPath = filters.toString() ? `/users?${filters}` : "/users";
		const usersRequest = facilitatorApiClient<{ users: User[] }>(userPath);
		const organizationsRequest = facilitatorApiClient<{ organizations: Org[] }>(
			"/organizations",
		);
		if (!paidSignUpEnabled)
			return Promise.all([
				usersRequest,
				organizationsRequest,
				facilitatorApiClient<{ roles: Role[] }>("/roles"),
			]).then(([u, o, r]) => {
				setUsers(u.users || []);
				setOrgs(o.organizations || []);
				setRoles(r.roles || []);
			});
		void Promise.all([usersRequest, organizationsRequest]).then(([u, o]) => {
			setUsers(u.users || []);
			setOrgs(o.organizations || []);
		});
		void facilitatorApiClient<{ roles: Role[] }>("/roles")
			.then((r) => setRoles(r.roles || []))
			.catch(() => setRoles([]));
	};
	useEffect(() => {
		void load();
	}, []);
	useEffect(() => {
		if (link) setInvite(false);
	}, [link]);
	const headerButtons = (
		<>
			<button type="button" onClick={() => setInvite(true)}>
				招待
			</button>
			<button
				type="button"
				onClick={() => document.getElementById("user-csv")?.click()}
			>
				CSV をアップロード
			</button>
		</>
	);
	return (
		<>
			<div className="page-heading">
				<h1>ユーザー</h1>
				{paidSignUpEnabled ? (
					<div className="actions">{headerButtons}</div>
				) : (
					headerButtons
				)}
				<input
					id="user-csv"
					type="file"
					accept=".csv,text/csv"
					hidden
					onChange={async (event) => {
						const file = event.target.files?.[0];
						if (file) setUserUploadText(await file.text());
					}}
				/>
			</div>
			<UserListTable
				tenantSlug={tenantSlug}
				rows={users.map((user) => ({
					...user,
					organizationName:
						user.organizations?.map((o) => o.name).join(" / ") ||
						orgs.find((o) => o.id === user.organizationId)?.name ||
						orgs.find((o) => !o.parentId)?.name ||
						"—",
					roleNames: user.roleNames || [],
					status: user.status,
				}))}
				onSelect={(id) => {
					location.href = `/${tenantSlug}/settings/users/${id}`;
				}}
			/>
			<Dialog open={invite} onOpenChange={setInvite}>
				<DialogContent>
					<DialogTitle>ユーザーを招待</DialogTitle>
					<UserInviteDialog
						roles={roles.filter(
							(role) => role.fixed !== "owner" && role.fixed !== "superAdmin",
						)}
						organizations={orgs}
						onCancel={() => setInvite(false)}
						onSubmit={async (value) => {
							const data = await facilitatorApiClient<{
								invitationToken?: string;
								invitationTokens?: string[];
								invitationPath?: string;
							}>("/users", {
								method: "POST",
								headers: { "content-type": "application/json" },
								body: JSON.stringify({
									name: value.name,
									email: value.email,
									organizationIds: value.organizationId
										? [value.organizationId]
										: [],
									grants: value.roleId
										? [
												{
													roleId: value.roleId,
													organizations: value.organizationId
														? [
																{
																	organizationId: value.organizationId,
																	includeChildren: true,
																},
															]
														: [],
												},
											]
										: [],
									expiresInHours: 24,
								}),
							});
							const invitationToken =
								data.invitationToken ?? data.invitationTokens?.[0];
							setLink(
								data.invitationPath ??
									(invitationToken ? `/invitations/${invitationToken}` : ""),
							);
							setInvite(false);
							void load();
						}}
					/>
				</DialogContent>
			</Dialog>
			{link && (
				<>
					<Label htmlFor="invitation-link">招待リンク</Label>
					<Input
						id="invitation-link"
						aria-label="招待リンク"
						value={link}
						readOnly
					/>
				</>
			)}
			{userUploadText && (
				<CsvUploadConfirmationDialog
					importRows={parseCsv(userUploadText)}
					errorRows={parseCsv(userUploadText)
						.filter(
							(row) =>
								row.values[2] &&
								!orgs.some((org) => org.name === row.values[2]),
						)
						.map((row) => ({
							line: row.line,
							message: `${row.values.join(", ")} 組織が存在しません`,
						}))}
					onCancel={() => setUserUploadText(undefined)}
					onImport={async () => {
						const data = await facilitatorApiClient<{
							invitationToken?: string;
							invitationTokens?: string[];
							invitationPath?: string;
						}>("/users/csv", {
							method: "POST",
							body: userUploadText,
						});
						const invitationToken =
							data.invitationToken ?? data.invitationTokens?.[0];
						setLink(
							data.invitationPath ??
								(invitationToken ? `/invitations/${invitationToken}` : ""),
						);
						setUserUploadText(undefined);
						void load();
					}}
				/>
			)}
		</>
	);
}
