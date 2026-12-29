import { WorkerEntrypoint } from "cloudflare:workers";
import type { R2Bucket } from "@cloudflare/workers-types";
export const BOT_PROFILE_OBJECT_KEY = "bot-profile.tar.gz.enc";
export class BotProfileOutbound extends WorkerEntrypoint<{
	BOT_PROFILES: R2Bucket;
}> {
	async fetch(request: Request): Promise<Response> {
		if (request.method !== "GET") return new Response(null, { status: 405 });
		const object = await this.env.BOT_PROFILES.get(BOT_PROFILE_OBJECT_KEY);
		if (!object) return new Response(null, { status: 404 });
		return new Response(object.body as unknown as ReadableStream<Uint8Array>);
	}
}
