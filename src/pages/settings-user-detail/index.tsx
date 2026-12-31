import { useEffect, useState } from "react";
import { Alert, Card, Select, Label } from "../../components/ui";
import UserDetailProfile from "./adapter/presentation/UserDetailProfile";
import UserDetailGrantsTable from "./adapter/presentation/UserDetailGrantsTable";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";
import { useDocumentTitle } from "../useDocumentTitle";

type Org = { id: string; name: string };
type Role = { id: string; name: string; fixed?: string | null };
type Grant = {
	roleId: string;
	roleName: string;
	organizationId?: string;
	organizationName?: string;
	organizations?: { organizationId: string; includeChildren: boolean }[];
	includeChildren: boolean;
};
type User = {
	name: string;
	email: string;
	organizationId: string | null;
	organizations?: Org[];
	grants?: Grant[];
};

export type SettingsUserDetailPageProps = {
	userId?: string;
	tenantSlug: string;
};

export default function SettingsUserDetailPage({
	userId = "",
}: SettingsUserDetailPageProps) {
	useDocumentTitle("ユーザー詳細");
	const [user, setUser] = useState<User>();
	const [orgs, setOrgs] = useState<Org[]>([]);
	const [roles, setRoles] = useState<Role[]>([]);
	const [grants, setGrants] = useState<Grant[]>([]);
	const [adding, setAdding] = useState(false);
	const [draftRoleId, setDraftRoleId] = useState("");
	const [draftOrganizationId, setDraftOrganizationId] = useState("");
	const [draftIncludeChildren, setDraftIncludeChildren] = useState(false);
	const [error, setError] = useState("");
	const [denied, setDenied] = useState(false);
	const [loadFailed, setLoadFailed] = useState(false);

	const load = () =>
		Promise.all([
			facilitatorApiClient<{ user: User }>(`/users/${userId}`),
			facilitatorApiClient<{ organizations: Org[] }>("/organizations"),
			facilitatorApiClient<{ roles: Role[] }>("/roles"),
		])
			.then(([u, o, r]) => {
				setUser(u.user);
				setOrgs(o.organizations);
				setGrants(
					(u.user.grants ?? []).map((grant) => {
						const organizations = grant.organizations ?? [];
						const organizationName = organizations
							.map(
								(organization) =>
									o.organizations.find(
										(candidate) => candidate.id === organization.organizationId,
									)?.name ?? "",
							)
							.filter(Boolean)
							.join(" / ");
						return {
							...grant,
							organizationId: organizations[0]?.organizationId,
							organizationName:
								organizationName ||
								grant.organizationName ||
								(grant.roleName === "SuperAdmin" ? "全テナント" : ""),
							includeChildren: organizations[0]?.includeChildren ?? false,
						};
					}),
				);
				const assignable = (r.roles || []).filter(
					(role) => role.fixed !== "superAdmin",
				);
				setRoles(assignable);
				setDraftRoleId((current) => current || assignable[0]?.id || "");
			})
			.catch((caught: unknown) => {
				const refused =
					caught instanceof Error && ["403", "404"].includes(caught.message);
				if (refused) setDenied(true);
				else setLoadFailed(true);
			});

	useEffect(() => {
		setDenied(false);
		setLoadFailed(false);
		void load();
	}, [userId]);

	const draftGrant = (): Grant | null => {
		const organization = orgs.find((org) => org.id === draftOrganizationId);
		if (!adding || !organization || !draftRoleId) return null;
		const role = roles.find((candidate) => candidate.id === draftRoleId);
		return {
			roleId: draftRoleId,
			roleName: role?.name ?? "—",
			organizationId: organization.id,
			organizationName: organization.name,
			includeChildren: draftIncludeChildren,
		};
	};

	const save = async () => {
		setError("");
		const pending = draftGrant();
		const toSave = pending ? [...grants, pending] : grants;
		try {
			await facilitatorApiClient(`/users/${userId}/grants`, {
				method: "PUT",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					grants: toSave.map((grant) => ({
						roleId: grant.roleId,
						organizations:
							grant.organizations ??
							(grant.organizationId
								? [
										{
											organizationId: grant.organizationId,
											includeChildren: grant.includeChildren,
										},
									]
								: []),
					})),
				}),
			});
			setAdding(false);
			setDraftOrganizationId("");
			setDraftIncludeChildren(false);
			await load();
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "requestFailed");
		}
	};

	const stop = async () => {
		setError("");
		try {
			await facilitatorApiClient(`/users/${userId}/status`, {
				method: "PUT",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ status: "suspended" }),
			});
			await load();
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "requestFailed");
		}
	};

	if (denied) {
		return (
			<>
				<h1>ユーザー詳細</h1>
				<Card>
					<p>このユーザーを表示する権限がありません</p>
				</Card>
			</>
		);
	}

	if (loadFailed) {
		return (
			<>
				<h1>ユーザー詳細</h1>
				<Alert>ユーザーを読み込めませんでした</Alert>
			</>
		);
	}

	return (
		<>
			<h1>ユーザー詳細</h1>
			<div>
				{user && (
					<UserDetailProfile
						name={user.name}
						email={user.email}
						organizationName={
							user.organizations?.map((o) => o.name).join(" / ") || ""
						}
					/>
				)}
				<h2>ロールと見られる組織</h2>
				<UserDetailGrantsTable
					grants={grants.map((grant) => ({
						...grant,
						roleName: grant.roleName,
						organizationName: grant.organizationName ?? "",
						includeChildren: grant.includeChildren,
					}))}
					onAdd={() => setAdding(true)}
					onSave={save}
					onStop={stop}
					onIncludeChildrenChange={(index, checked) =>
						setGrants((current) =>
							current.map((grant, position) =>
								position === index
									? {
											...grant,
											includeChildren: checked,
											organizations: grant.organizations?.map(
												(organization) => ({
													...organization,
													includeChildren: checked,
												}),
											),
										}
									: grant,
							),
						)
					}
					hideSuperAdminIncludeChildren
				/>
				{adding && (
					<>
						<Label>
							ロール
							<Select
								aria-label="ロール"
								value={draftRoleId}
								onChange={(event) => setDraftRoleId(event.target.value)}
							>
								{roles.map((role) => (
									<option key={role.id} value={role.id}>
										{role.name}
									</option>
								))}
							</Select>
						</Label>
						<Label>
							見られる組織
							<Select
								aria-label="見られる組織"
								value={draftOrganizationId}
								onChange={(event) => setDraftOrganizationId(event.target.value)}
							>
								<option value="">選択してください</option>
								{orgs.map((organization) => (
									<option key={organization.id} value={organization.id}>
										{organization.name}
									</option>
								))}
							</Select>
						</Label>
						<Label>
							<input
								type="checkbox"
								aria-label="配下を含む"
								checked={draftIncludeChildren}
								onChange={(event) =>
									setDraftIncludeChildren(event.target.checked)
								}
							/>
							配下を含む
						</Label>
					</>
				)}
				{error && <p role="alert">{error}</p>}
			</div>
		</>
	);
}
