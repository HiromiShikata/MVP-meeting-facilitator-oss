export type FakeD1Row = Record<string, unknown>;

export type FakeD1Call = {
	sql: string;
	args: unknown[];
};

type TableRows = Record<string, FakeD1Row[]>;

export class FakeD1Database {
	readonly calls: FakeD1Call[] = [];
	private readonly tables: TableRows;

	constructor(tables: TableRows = {}) {
		this.tables = Object.fromEntries(
			Object.entries(tables).map(([name, rows]) => [name, [...rows]]),
		);
	}

	prepare(sql: string) {
		const database = this;
		return {
			bind(...args: unknown[]) {
				database.calls.push({ sql, args });
				return {
					async all<T extends FakeD1Row = FakeD1Row>() {
						return { results: database.select<T>(sql, args), success: true };
					},
					async first<T extends FakeD1Row = FakeD1Row>() {
						return database.select<T>(sql, args)[0] ?? null;
					},
					async run() {
						return { success: true, meta: { changes: 1 } };
					},
				};
			},
		};
	}

	private select<T extends FakeD1Row>(sql: string, args: unknown[]): T[] {
		const table =
			sql.match(/\bfrom\s+["`]?([\w]+)["`]?/i)?.[1] ??
			sql.match(/\binto\s+["`]?([\w]+)["`]?/i)?.[1];
		const rows = table
			? (this.tables[table] ?? [])
			: Object.values(this.tables).flat();
		const tenantId = args.find(
			(arg) => typeof arg === "string" && /^tenant[-_]/.test(arg),
		);
		if (/\bslug\s*=\s*\?/i.test(sql)) {
			const slug = args.find(
				(arg) => typeof arg === "string" && !/^tenant[-_]/.test(arg),
			);
			if (slug) return rows.filter((row) => row.slug === slug) as T[];
		}
		if (/\b(?:lower\()?email\)?\s*=\s*\?/i.test(sql)) {
			const email = args.find(
				(arg) => typeof arg === "string" && arg.includes("@"),
			);
			const ignoreCase = /\blower\(/i.test(sql);
			if (email)
				return rows.filter((row) =>
					ignoreCase
						? String(row.email).toLowerCase() === email
						: row.email === email,
				) as T[];
		}
		if (/\buser_id\s*=\s*\?/i.test(sql)) {
			const userId = args.find(
				(arg) => typeof arg === "string" && /^u[-_]/.test(arg),
			);
			if (userId)
				return rows.filter(
					(row) =>
						row.user_id === userId && (!tenantId || row.tenant_id === tenantId),
				) as T[];
		}
		if (/\b(token_hash|token)\s*=\s*\?/i.test(sql)) {
			const token = args.find(
				(arg) => typeof arg === "string" && !/^tenant[-_]/.test(arg),
			);
			if (token)
				return rows.filter(
					(row) => row.token_hash === token || row.token === token,
				) as T[];
		}
		if (!tenantId || !/tenant_id/i.test(sql)) return rows as T[];
		return rows.filter((row) => row.tenant_id === tenantId) as T[];
	}
}
