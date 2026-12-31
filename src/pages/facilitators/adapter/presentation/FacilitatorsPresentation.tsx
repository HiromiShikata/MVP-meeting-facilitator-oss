import { usePaidSignUpEnabled } from "../../../../components/ui/paidSignUpFlag";
import { useViewportWidthAtMost } from "../../../../components/ui/useViewportWidthAtMost";
import { useState } from "react";
type Row = {
	id: string;
	name: string;
	purpose: string;
	inviteEmail: string;
	joinedMeetingCount: number;
	iconUrl: string | null;
};
export default function FacilitatorsPresentation({
	tenantSlug,
	rows,
	onAdd,
}: {
	tenantSlug: string;
	rows: Row[];
	onAdd: (value: {
		name: string;
		purpose: string;
		inviteEmail: string;
	}) => void;
}) {
	const paidSignUpEnabled = usePaidSignUpEnabled();
	const emptyMessageShown = paidSignUpEnabled && rows.length === 0;
	const mobile = useViewportWidthAtMost(900, paidSignUpEnabled);
	const [open, setOpen] = useState(false);
	const [form, setForm] = useState({ name: "", purpose: "", inviteEmail: "" });
	const ordered = [...rows].sort((a, b) => {
		const order = [
			"商談",
			"ディスカッションのタイムキーピング",
			"ブレインストーミング",
		];
		return (
			(order.indexOf(a.purpose) === -1
				? order.length
				: order.indexOf(a.purpose)) -
			(order.indexOf(b.purpose) === -1
				? order.length
				: order.indexOf(b.purpose))
		);
	});
	const submit = () => {
		onAdd(form);
		setOpen(false);
		setForm({ name: "", purpose: "", inviteEmail: "" });
	};
	return (
		<main>
			<h1>ファシリテーター</h1>
			<div className="page-heading facilitator-list-heading">
				<button type="button" onClick={() => setOpen(true)}>
					＋ ファシリテーターを追加
				</button>
			</div>
			{emptyMessageShown && <p>ファシリテーターはありません</p>}
			{!emptyMessageShown && !mobile && (
				<div className="facilitator-desktop-list">
					<table className="facilitator-table">
						<thead>
							<tr>
								<th>アイコン</th>
								<th>名前</th>
								<th>用途</th>
								<th>招待用アドレス</th>
							</tr>
						</thead>
						<tbody>
							{ordered.map((row) => (
								<tr key={row.id}>
									<td>
										{row.iconUrl ? (
											<img src={row.iconUrl} alt="アイコン" />
										) : (
											row.name.slice(0, 1)
										)}
									</td>
									<td>
										<a href={`/${tenantSlug}/facilitators/${row.id}/basic`}>
											{row.name}
										</a>
									</td>
									<td>{row.purpose}</td>
									<td>
										{row.inviteEmail}
										<span className="visually-hidden">
											{row.joinedMeetingCount}
										</span>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
			<div className="facilitator-cards">
				{ordered.map((row) => (
					<article className="facilitator-card" key={row.id}>
						{row.iconUrl ? (
							<img src={row.iconUrl} alt="アイコン" />
						) : (
							<span role="img" aria-label="アイコン">
								{row.name.slice(0, 1)}
							</span>
						)}
						{mobile ? (
							<a href={`/${tenantSlug}/facilitators/${row.id}/basic`}>
								{row.name}
							</a>
						) : (
							<span>{row.name}</span>
						)}
						<span>{row.purpose}</span>
						<span>{row.inviteEmail}</span>
					</article>
				))}
			</div>
			{open && (
				<div className="ui-overlay">
					<div className="ui-dialog" role="dialog">
						<label>
							名前
							<input
								aria-label="名前"
								value={form.name}
								onChange={(e) => setForm({ ...form, name: e.target.value })}
							/>
						</label>
						<label>
							用途
							<input
								aria-label="用途"
								value={form.purpose}
								onChange={(e) => setForm({ ...form, purpose: e.target.value })}
							/>
						</label>
						<label>
							招待用アドレス
							<input
								aria-label="招待用アドレス"
								value={form.inviteEmail}
								onChange={(e) =>
									setForm({ ...form, inviteEmail: e.target.value })
								}
							/>
						</label>
						<button type="button" onClick={submit}>
							追加
						</button>
						<button type="button" onClick={() => setOpen(false)}>
							閉じる
						</button>
					</div>
				</div>
			)}
		</main>
	);
}
