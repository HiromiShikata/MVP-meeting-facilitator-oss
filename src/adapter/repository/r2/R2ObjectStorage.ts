import type { R2Bucket } from "@cloudflare/workers-types";
import type { ObjectStorage } from "../../../domain/usecase/adapter-interface/repository";
export class R2ObjectStorage implements ObjectStorage {
	constructor(private readonly bucket: R2Bucket) {}
	async put(
		key: string,
		body: ArrayBuffer | ReadableStream,
		contentType: string,
	) {
		const bytes =
			body instanceof ArrayBuffer
				? body
				: await new Response(body).arrayBuffer();
		await this.bucket.put(key, bytes, { httpMetadata: { contentType } });
		return { sizeBytes: bytes.byteLength };
	}
	async get(
		key: string,
		range: { offset: number; length: number | null } | null,
	) {
		const object = await this.bucket.get(
			key,
			range
				? { range: { offset: range.offset, length: range.length ?? undefined } }
				: undefined,
		);
		if (!object) return null;
		const body = new Response(
			object.body as unknown as globalThis.ReadableStream,
		).body as ReadableStream;
		let resultBody = body;
		if (range) {
			const bytes = new Uint8Array(await new Response(body).arrayBuffer());
			const selected =
				bytes.length === object.size
					? bytes.slice(
							range.offset,
							range.length === null ? object.size : range.offset + range.length,
						)
					: bytes;
			resultBody = new ReadableStream({
				start(controller) {
					controller.enqueue(selected);
					controller.close();
				},
			});
		}
		return {
			body: resultBody,
			contentType:
				object.httpMetadata?.contentType ?? "application/octet-stream",
			sizeBytes: object.size,
		};
	}
	async delete(key: string) {
		await this.bucket.delete(key);
	}
}
