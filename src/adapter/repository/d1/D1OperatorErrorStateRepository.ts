import type { OperatorErrorDailyCount } from "../../../domain/entity/OperatorErrorDailyCount";
import type {
	OperatorErrorOccurrence,
	OperatorErrorStateRepository,
} from "../../../domain/usecase/adapter-interface/repository/OperatorErrorStateRepository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

export class D1OperatorErrorStateRepository
	implements OperatorErrorStateRepository
{
	constructor(private readonly db: D1RepositoryDatabase) {}

	async recordOccurrence(occurrence: OperatorErrorOccurrence) {
		const inserted = await this.db
			.prepare(
				"INSERT INTO operator_error_kinds (kind, first_occurred_at_iso) VALUES (?, ?) ON CONFLICT (kind) DO NOTHING RETURNING kind",
			)
			.bind(occurrence.kind, occurrence.occurredAtIso)
			.all<{ kind: string }>();
		await this.db
			.prepare(
				"INSERT INTO operator_error_daily_counts (kind, utc_date, count) VALUES (?, ?, 1) ON CONFLICT (kind, utc_date) DO UPDATE SET count = count + 1",
			)
			.bind(occurrence.kind, occurrence.utcDate)
			.run();
		return { isFirstOfKind: inserted.results.length === 1 };
	}

	async listCountsBefore(kind: string, utcDate: string) {
		const result = await this.db
			.prepare(
				"SELECT utc_date, count FROM operator_error_daily_counts WHERE kind = ? AND utc_date < ? ORDER BY utc_date",
			)
			.bind(kind, utcDate)
			.all<{ utc_date: string; count: number }>();
		return result.results.map(
			(row): OperatorErrorDailyCount => ({
				utcDate: row.utc_date,
				count: row.count,
			}),
		);
	}

	async subtractCount(kind: string, utcDate: string, count: number) {
		await this.db
			.prepare(
				"UPDATE operator_error_daily_counts SET count = count - ? WHERE kind = ? AND utc_date = ?",
			)
			.bind(count, kind, utcDate)
			.run();
		await this.db
			.prepare(
				"DELETE FROM operator_error_daily_counts WHERE kind = ? AND utc_date = ? AND count <= 0",
			)
			.bind(kind, utcDate)
			.run();
	}

	async listKinds() {
		const result = await this.db
			.prepare("SELECT kind FROM operator_error_kinds ORDER BY kind")
			.all<{ kind: string }>();
		return result.results.map((row) => row.kind);
	}
}
