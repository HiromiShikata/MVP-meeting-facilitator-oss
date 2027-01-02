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
	const rows: {
		line: number;
		content: string;
		values?: string[];
		result: string;
	}[] = [
		...importRows.map((row) => ({
			line: row.line,
			content: row.values.join(", "),
			values: row.values,
			result: "取り込む行",
		})),
		...errorRows.map((row) => ({
			line: row.line,
			content: row.values?.join(", ") ?? row.message,
			values: row.values,
			result: "エラーの行",
		})),
	];
	return (
		<div className="ui-overlay">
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
							<th>行</th>
							<th>内容</th>
							<th>結果</th>
						</tr>
					</thead>
					<tbody>
						{rows.length ? (
							rows.map((row) => (
								<tr key={`${row.line}-${row.result}`}>
									<td>{row.line}</td>
									<td className="csv-result-cell">
										{row.values
											? row.values.map((value, index) => (
													<span key={`${value}-${index}`}>{value} </span>
												))
											: row.result === "エラーの行"
												? `${row.line} ${row.content}`
												: row.content}
									</td>
									<td>
										<span
											className="csv-result-label"
											style={{ whiteSpace: "nowrap" }}
										>
											{row.result}
										</span>
									</td>
								</tr>
							))
						) : (
							<tr>
								<td colSpan={2}>—</td>
								<td>—</td>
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
		</div>
	);
}
