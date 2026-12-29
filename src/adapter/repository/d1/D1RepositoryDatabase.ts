export type D1RepositoryStatement = {
	bind(...values: unknown[]): D1RepositoryStatement;
	all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
	first<T = Record<string, unknown>>(): Promise<T | null>;
	run(): Promise<unknown>;
};
export type D1RepositoryDatabase = {
	prepare(query: string): D1RepositoryStatement;
};
