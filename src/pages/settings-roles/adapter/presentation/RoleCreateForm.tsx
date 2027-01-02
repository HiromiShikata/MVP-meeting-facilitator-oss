import { Alert } from "../../../../components/ui";

export default function RoleCreateForm({
	onSubmit,
	errorMessage = null,
}: {
	onSubmit: (value: { name: string }) => void | Promise<void>;
	errorMessage?: string | null;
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
			{errorMessage !== null && <Alert>{errorMessage}</Alert>}
			<button type="submit">保存</button>
		</form>
	);
}
