export default function RoleCreateForm({
	onSubmit,
}: {
	onSubmit: (value: { name: string }) => void;
}) {
	return (
		<form
			className="role-create-form"
			onSubmit={(event) => {
				event.preventDefault();
				onSubmit({
					name: String(new FormData(event.currentTarget).get("name") ?? ""),
				});
			}}
		>
			<label style={{ display: "grid" }}>
				名前
				<input name="name" />
			</label>
			<button type="submit">保存</button>
		</form>
	);
}
