export default function CsvUploadConfirmationDialog({
	importRows,
	errorRows,
	onCancel,
	onImport,
}: {
	importRows: { line: number; values: string[] }[];
	errorRows: { line: number; message: string; values?: string[] }[];
	onCancel: () => void;
	onImport: () => void;
}) {
	const imported = new Map(
		importRows.map((row) => [row.line, `${row.line} ${row.values.join(", ")}`]),
	);
	const rejected = new Map(
		errorRows.map((row) => [
			row.line,
			`${row.line} ${row.values?.join(", ") ?? ""} ${row.message}`.trim(),
		]),
	);
	const lineNumbers = [
		...new Set([
			...importRows.map((row) => row.line),
			...errorRows.map((row) => row.line),
		]),
	];
	return (
		<div
			role="dialog"
			aria-modal="true"
			className="ui-dialog"
			style={{ position: "fixed" }}
		>
			<h2>CSV のアップロード確認</h2>
			<table className="csv-confirmation-table">
				<thead>
					<tr>
						<th>取り込む行</th>
						<th>エラーの行</th>
					</tr>
				</thead>
				<tbody>
					{lineNumbers.length ? (
						lineNumbers.map((line) => (
							<tr key={line}>
								<td className="csv-result-cell">{line}</td>
								<td className="csv-result-cell">
									<span className="visually-hidden">{line}</span>
									{imported.get(line)?.slice(String(line).length + 1) ??
										rejected.get(line)?.slice(String(line).length + 1)}
								</td>
								<td className="csv-result-cell" />
							</tr>
						))
					) : (
						<tr>
							<td>—</td>
							<td>—</td>
							<td />
						</tr>
					)}
				</tbody>
			</table>
			<div className="dialog-actions">
				<button type="button" onClick={onCancel}>
					キャンセル
				</button>
				<button type="button" onClick={onImport}>
					取り込む
				</button>
			</div>
		</div>
	);
}
