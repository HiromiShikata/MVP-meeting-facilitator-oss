export default function TenantCreateForm({
	onSubmit,
}: {
	onSubmit: (value: {
		companyName: string;
		slug: string;
		ownerName: string;
		ownerEmail: string;
	}) => void;
}) {
	return (
		<form
			className="tenant-create-form"
			onSubmit={(event) => {
				event.preventDefault();
				const data = new FormData(event.currentTarget);
				onSubmit({
					companyName: String(data.get("companyName") ?? ""),
					slug: String(data.get("slug") ?? ""),
					ownerName: String(data.get("ownerName") ?? ""),
					ownerEmail: String(data.get("ownerEmail") ?? ""),
				});
			}}
		>
			<label style={{ display: "grid" }}>
				会社名
				<input name="companyName" />
			</label>
			<label style={{ display: "grid" }}>
				英字名
				<input name="slug" />
			</label>
			<label style={{ display: "grid" }}>
				Owner の氏名
				<input name="ownerName" />
			</label>
			<label style={{ display: "grid" }}>
				Owner のメール
				<input name="ownerEmail" />
			</label>
			<button type="submit">保存</button>
		</form>
	);
}
