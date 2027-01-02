export async function facilitatorApiClient<T = unknown>(
	path: string,
	init?: RequestInit,
): Promise<T> {
	const response = await fetch(`/api${path}`, {
		...init,
		credentials: "include",
		headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
	});
	if (!response.ok) throw new Error(String(response.status));
	if (response.status === 204) return undefined as T;
	return response.json() as Promise<T>;
}
