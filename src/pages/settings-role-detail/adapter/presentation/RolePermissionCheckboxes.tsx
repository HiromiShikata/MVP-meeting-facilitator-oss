export type PermissionItem = { key: string; label: string; checked: boolean };
export default function RolePermissionCheckboxes({
	permissions,
	disabled,
	onChange,
}: {
	permissions: PermissionItem[];
	disabled: boolean;
	onChange: (key: string, checked: boolean) => void;
}) {
	return (
		<div>
			{permissions.map((p) => (
				<label
					className="permission-row"
					key={p.key}
					style={{ display: "flex", alignItems: "center" }}
				>
					<input
						type="checkbox"
						aria-label={p.label}
						checked={p.checked}
						disabled={disabled}
						onChange={(event) => onChange(p.key, event.target.checked)}
					/>
					<span>{p.label}</span>
				</label>
			))}
		</div>
	);
}
