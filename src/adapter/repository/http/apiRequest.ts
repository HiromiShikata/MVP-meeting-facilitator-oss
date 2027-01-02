export class ApiError extends Error {
	constructor(
		readonly status: number,
		readonly code: string | null,
	) {
		super(String(status));
		this.name = "ApiError";
	}
}

const errorCodeOf = (body: unknown): string | null => {
	if (typeof body !== "object" || body === null || !("error" in body))
		return null;
	const { error } = body;
	if (typeof error !== "object" || error === null || !("code" in error))
		return null;
	return typeof error.code === "string" ? error.code : null;
};

export async function apiRequest<T>(
	path: string,
	init?: RequestInit,
): Promise<T> {
	const response = await fetch(`/api${path}`, {
		...init,
		credentials: "include",
		headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
	});
	if (!response.ok) {
		const body: unknown = await response.json().catch(() => null);
		throw new ApiError(response.status, errorCodeOf(body));
	}
	return response.json() as Promise<T>;
}
