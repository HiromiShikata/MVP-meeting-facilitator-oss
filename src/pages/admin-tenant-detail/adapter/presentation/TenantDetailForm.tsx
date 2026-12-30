export default function TenantDetailForm({
	companyName,
	slug,
	ownerName,
	owners = [],
	onSubmit,
	onStop,
}: {
	companyName: string;
	slug: string;
	ownerName: string;
	owners?: { id: string; name: string; email: string }[];
	onSubmit: (companyName: string, slug: string, ownerUserId?: string) => void;
	onStop: () => void;
}) {
	return (
		<form
			className="tenant-detail-form"
			onSubmit={(event) => {
				event.preventDefault();
				const form = new FormData(event.currentTarget);
				const ownerUserId = String(form.get("ownerUserId") ?? "");
				onSubmit(
					String(form.get("companyName") ?? ""),
					String(form.get("slug") ?? ""),
					...(ownerUserId ? [ownerUserId] : []),
				);
			}}
		>
			<div>{companyName}</div>
			<label style={{ display: "grid" }}>
				会社名
				<input name="companyName" defaultValue={companyName} />
			</label>
			<label style={{ display: "grid" }}>
				英字名
				<input name="slug" defaultValue={slug} />
			</label>
			<label htmlFor="owner-user-id" style={{ display: "grid" }}>
				Owner
				{owners.length ? (
					<select
						id="owner-user-id"
						name="ownerUserId"
						defaultValue={owners[0]?.id ?? ""}
					>
						{owners.map((owner) => (
							<option key={owner.id} value={owner.id}>
								{owner.name}
								{owner.email ? ` (${owner.email})` : ""}
							</option>
						))}
					</select>
				) : (
					<input
						id="owner-user-id"
						name="ownerName"
						value={ownerName}
						readOnly
					/>
				)}
			</label>
			<div className="actions">
				<button type="submit">保存</button>
				<button type="button" onClick={onStop}>
					利用を停止
				</button>
			</div>
		</form>
	);
}
