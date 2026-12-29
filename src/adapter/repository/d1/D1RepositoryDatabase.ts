export type D1RepositoryStatement = {
	bind(...values: unknown[]): D1RepositoryStatement;
	all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
	first<T = Record<string, unknown>>(): Promise<T | null>;
	run(): Promise<unknown>;
};
export type D1RepositoryDatabase = {
	prepare(query: string): D1RepositoryStatement;
};

export const D1_IN_LIST_VALUES_PER_STATEMENT = 90;

export const chunkValues = <T>(values: T[], size: number): T[][] => {
	const chunks: T[][] = [];
	for (let start = 0; start < values.length; start += size)
		chunks.push(values.slice(start, start + size));
	return chunks;
};

export const inListPlaceholders = (count: number): string =>
	Array.from({ length: count }, () => "?").join(", ");
