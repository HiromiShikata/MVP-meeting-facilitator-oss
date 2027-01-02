import { Fragment } from "react";
import {
	formatJapaneseDate,
	formatSlashDate,
	formatSlashDateTime,
} from "../../../../adapter/presentation/formatJapaneseDate";
import {
	Button,
	LabelValueList,
	SectionCard,
	Table,
} from "../../../../components/ui";
import {
	dataExportDownloadHref,
	dataExportFileHref,
	dataExportStateOf,
	fileSizeLabel,
	type TenantDataExportFileList,
	type TenantDataExportItem,
	type TenantDataExportState,
} from "../../domain/TenantDataExportView";
import "./DataExportPanel.css";

const stateLabel: Record<TenantDataExportState, string> = {
	ready: "完了",
	expired: "期限切れ",
	failed: "失敗",
};

function ExportFiles({
	exportId,
	list,
}: {
	exportId: string;
	list: TenantDataExportFileList;
}) {
	if (list.state === "loading") return <span>ファイルを読み込み中</span>;
	if (list.state === "failed") return <span role="alert">{list.message}</span>;
	if (list.files.length === 0) return <span>添付ファイルなし</span>;
	return (
		<ul aria-label="ファイル" className="data-export-files">
			{list.files.map((file) => (
				<li key={file.index}>
					<a href={dataExportFileHref(exportId, file.index)} download>
						{file.name}
					</a>
					{file.sizeBytes !== null && (
						<span>{fileSizeLabel(file.sizeBytes)}</span>
					)}
				</li>
			))}
		</ul>
	);
}

export default function DataExportPanel({
	tenantName,
	retentionDeadlineIso = null,
	items,
	fileLists = {},
	nowIso,
	creating,
	onCreate,
}: {
	tenantName: string;
	retentionDeadlineIso?: string | null;
	items: TenantDataExportItem[];
	fileLists?: Record<string, TenantDataExportFileList>;
	nowIso: string;
	creating: boolean;
	onCreate: () => void;
}) {
	return (
		<>
			<SectionCard title="契約データ">
				<LabelValueList
					items={[
						{ label: "テナント", value: tenantName },
						...(retentionDeadlineIso === null
							? []
							: [
									{
										label: "保持期限",
										value: `${formatJapaneseDate(retentionDeadlineIso)}まで`,
									},
								]),
						{ label: "形式", value: "JSON・添付ファイル" },
					]}
				/>
				<div className="data-export-actions">
					<Button disabled={creating} onClick={onCreate}>
						{creating ? "作成中" : "エクスポートを作成"}
					</Button>
				</div>
			</SectionCard>
			<div className="data-export-history">
				<SectionCard title="エクスポート履歴">
					{items.length === 0 && !creating ? (
						<p>エクスポート履歴はありません</p>
					) : (
						<Table>
							<thead>
								<tr>
									<th>作成日時</th>
									<th>対象</th>
									<th>状態</th>
									<th>期限</th>
									<th aria-label="ダウンロード" />
								</tr>
							</thead>
							<tbody>
								{creating && (
									<tr>
										<td>—</td>
										<td>全データ</td>
										<td role="status">作成中</td>
										<td>—</td>
										<td />
									</tr>
								)}
								{items.map((item) => {
									const state = dataExportStateOf(item, nowIso);
									const list = fileLists[item.id];
									return (
										<Fragment key={item.id}>
											<tr>
												<td>{formatSlashDateTime(item.requestedAtIso)}</td>
												<td>全データ</td>
												<td>{stateLabel[state]}</td>
												<td>
													{item.expiresAtIso !== null
														? formatSlashDate(item.expiresAtIso)
														: "—"}
												</td>
												<td>
													{state === "ready" && (
														<a
															className="data-export-download"
															href={dataExportDownloadHref(item.id)}
															download
														>
															ダウンロード
														</a>
													)}
												</td>
											</tr>
											{state === "ready" && list !== undefined && (
												<tr>
													<td colSpan={5}>
														<ExportFiles exportId={item.id} list={list} />
													</td>
												</tr>
											)}
										</Fragment>
									);
								})}
							</tbody>
						</Table>
					)}
				</SectionCard>
			</div>
		</>
	);
}
