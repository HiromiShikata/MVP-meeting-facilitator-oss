export default function UserInviteDialog({
	roles,
	organizations,
	onSubmit,
	onCancel,
}: {
	roles: { id: string; name: string }[];
	organizations: { id: string; name: string }[];
	onSubmit: (value: {
		name: string;
		email: string;
		roleId: string;
		organizationId: string;
	}) => void;
	onCancel: () => void;
}) {
	return (
		<form
			className="user-invite-form"
			onSubmit={(event) => {
				event.preventDefault();
				const data = new FormData(event.currentTarget);
				onSubmit({
					name: String(data.get("name") ?? ""),
					email: String(data.get("email") ?? ""),
					roleId: String(data.get("roleId") ?? ""),
					organizationId: String(data.get("organizationId") ?? ""),
				});
			}}
		>
			<label style={{ display: "grid" }}>
				氏名
				<input name="name" />
			</label>
			<label style={{ display: "grid" }}>
				メール
				<input name="email" />
			</label>
			<label style={{ display: "grid" }}>
				ロール
				<select name="roleId" aria-label="ロール">
					{roles.map((role) => (
						<option key={role.id} value={role.id}>
							{role.name}
						</option>
					))}
				</select>
			</label>
			<label style={{ display: "grid" }}>
				見られる組織
				<select name="organizationId" aria-label="見られる組織">
					{organizations.map((organization) => (
						<option key={organization.id} value={organization.id}>
							{organization.name}
						</option>
					))}
				</select>
			</label>
			<button type="submit">招待</button>
			<button type="button" onClick={onCancel}>
				キャンセル
			</button>
		</form>
	);
}
