const BROWSER_PROTECTION_HEADERS: Record<string, string> = {
	"Content-Security-Policy": "frame-ancestors 'none'",
	"X-Frame-Options": "DENY",
	"X-Content-Type-Options": "nosniff",
	"Referrer-Policy": "strict-origin-when-cross-origin",
};

export function responseWithBrowserProtectionHeaders(
	requestUrl: string,
	response: Response,
): Response {
	if (response.status === 101) return response;
	const protectedResponse = new Response(response.body, response);
	for (const [name, value] of Object.entries(BROWSER_PROTECTION_HEADERS))
		protectedResponse.headers.set(name, value);
	if (new URL(requestUrl).protocol === "https:")
		protectedResponse.headers.set(
			"Strict-Transport-Security",
			"max-age=31536000",
		);
	return protectedResponse;
}
