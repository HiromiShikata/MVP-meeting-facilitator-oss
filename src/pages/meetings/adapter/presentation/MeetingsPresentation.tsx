import { usePaidSignUpEnabled } from "../../../../components/ui/paidSignUpFlag";
import { useViewportWidthAtMost } from "../../../../components/ui/useViewportWidthAtMost";
import { MeetingStatusLabelGet } from "../../../../domain/entity/MeetingStatus";
type Row = {
	id: string;
	title: string;
	startsAt: string;
	endsAt: string;
	status: string;
	facilitatorId: string | null;
	facilitatorName: string | null;
	thumbnailUrl: string | null;
};
type Props = {
	tenantSlug: string;
	rows: Row[];
	organizations: { id: string; name: string }[];
	facilitators: { id: string; name: string }[];
	canChangeFacilitator: boolean;
	q: string;
	status: string;
	organization: string;
	onFilterChange: (key: string, value: string) => void;
	onFacilitatorChange: (id: string, facilitatorId: string) => void;
};
const localDate = (value: string) =>
	new Intl.DateTimeFormat("ja-JP", {
		timeZone: "Asia/Tokyo",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		hour12: false,
	}).format(new Date(value));
const range = (row: Row) =>
	`${localDate(row.startsAt)}–${new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(row.endsAt))}`;
export default function MeetingsPresentation({
	tenantSlug,
	rows,
	organizations,
	facilitators,
	canChangeFacilitator,
	q,
	status,
	organization,
	onFilterChange,
	onFacilitatorChange,
}: Props) {
	const paidSignUpEnabled = usePaidSignUpEnabled();
	const emptyMessageShown = paidSignUpEnabled && rows.length === 0;
	const mobile = useViewportWidthAtMost(900, paidSignUpEnabled);
	const editor = (row: Row) =>
		canChangeFacilitator && row.status !== "notJoining" ? (
			<select
				aria-label="ファシリテーター"
				className="ui-select"
				value={row.facilitatorId ?? ""}
				onChange={(event) => onFacilitatorChange(row.id, event.target.value)}
			>
				<option value="">—</option>
				{facilitators.map((item) => (
					<option key={item.id} value={item.id}>
						{item.name}
					</option>
				))}
			</select>
		) : (
			(row.facilitatorName ?? "—")
		);
	return (
		<main className="meetings-page">
			<h1>会議</h1>
			<div className="meeting-filters">
				<input
					aria-label="検索"
					placeholder="検索"
					value={q}
					onChange={(event) => onFilterChange("q", event.target.value)}
				/>
				<select
					aria-label="すべての状態"
					className="ui-select"
					value={status}
					onChange={(event) => onFilterChange("status", event.target.value)}
				>
					<option value="">すべての状態</option>
					{[
						"scheduled",
						"waitingAdmission",
						"askingConsent",
						"recordingAndTranscribing",
						"transcribing",
						"completedRecordingAndTranscript",
						"completedTranscriptOnly",
						"refused",
						"consentUnconfirmed",
						"stoppedAndDeleted",
						"notAdmitted",
						"notHeld",
						"failed",
						"notJoining",
					].map((item) => (
						<option key={item} value={item}>
							{MeetingStatusLabelGet(item as never)}
						</option>
					))}
				</select>
				<select
					aria-label="すべての組織"
					className="ui-select"
					value={organization}
					onChange={(event) =>
						onFilterChange("organization", event.target.value)
					}
				>
					<option value="">すべての組織</option>
					{organizations.map((item) => (
						<option key={item.id} value={item.id}>
							{item.name}
						</option>
					))}
				</select>
			</div>
			{emptyMessageShown && <p>会議はありません</p>}
			{!emptyMessageShown && !mobile && (
				<div className="meeting-desktop-list">
					<table className="meeting-table">
						<thead>
							<tr>
								<th>録画</th>
								<th>日時</th>
								<th>題名</th>
								<th>ファシリテーター</th>
								<th>状態</th>
							</tr>
						</thead>
						<tbody>
							{rows.map((row) => (
								<tr key={row.id}>
									<td>
										{row.thumbnailUrl ? (
											<img src={row.thumbnailUrl} alt="録画サムネイル" />
										) : (
											""
										)}
									</td>
									<td>{range(row)}</td>
									<td>
										<a href={`/${tenantSlug}/meetings/${row.id}/minutes`}>
											{row.title}
										</a>
									</td>
									<td>{editor(row)}</td>
									<td>{MeetingStatusLabelGet(row.status as never)}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
			{!emptyMessageShown && mobile && (
				<div className="meeting-mobile-list">
					<div className="meeting-cards">
						{rows.map((row) => (
							<article className="meeting-card" key={row.id}>
								{row.thumbnailUrl ? (
									<img src={row.thumbnailUrl} alt="録画サムネイル" />
								) : (
									<span />
								)}
								<span>{range(row)}</span>
								<a href={`/${tenantSlug}/meetings/${row.id}/minutes`}>
									{row.title}
								</a>
								{editor(row)}
								<span>{MeetingStatusLabelGet(row.status as never)}</span>
							</article>
						))}
					</div>
				</div>
			)}
		</main>
	);
}
