export default function TenantSettingsForm({
	companyName,
	retentionDays,
	onSubmit,
}: {
	companyName: string;
	retentionDays: number | null;
	onSubmit: (value: {
		companyName: string;
		retentionDays: number | null;
	}) => void;
}) {
	return (
		<form
			className="tenant-settings-form"
			onSubmit={(event) => {
				event.preventDefault();
				const data = new FormData(event.currentTarget);
				const raw = String(data.get("retentionDays") ?? "");
				onSubmit({
					companyName: String(data.get("companyName") ?? companyName),
					retentionDays: raw ? Number(raw) : null,
				});
			}}
		>
			<label className="ui-label" style={{ display: "grid" }}>
				会社名
				<input name="companyName" defaultValue={companyName} />
			</label>
			<label className="ui-label" style={{ display: "grid" }}>
				記録の保存期間
				<input name="retentionDays" defaultValue={retentionDays ?? ""} />
			</label>
			<button type="submit">保存</button>
		</form>
	);
}
