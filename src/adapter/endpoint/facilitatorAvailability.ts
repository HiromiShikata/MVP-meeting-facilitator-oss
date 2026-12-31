export function facilitatorDisabledResponse(pathname: string): Response {
	if (pathname.startsWith("/api/")) {
		return Response.json(
			{ error: { code: "facilitatorDisabled" } },
			{ status: 503 },
		);
	}

	return new Response(
		'<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>準備中です</title><style>html,body{height:100%;margin:0}body{display:grid;place-items:center;font-family:system-ui,sans-serif;font-size:clamp(1.25rem,4vw,2rem)}</style></head><body><h1>準備中です</h1></body></html>',
		{
			status: 503,
			headers: {
				"cache-control": "no-store",
				"content-type": "text/html; charset=utf-8",
			},
		},
	);
}
