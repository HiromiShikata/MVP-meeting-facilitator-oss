import type { R2Bucket } from "@cloudflare/workers-types";
import type { ObjectStorage } from "../../../domain/usecase/adapter-interface/repository";
export class R2ObjectStorage implements ObjectStorage {
	constructor(private readonly bucket: R2Bucket) {}
	private isMissingUpload(error: unknown) {
		return (
			error instanceof Error &&
			error.message.toLowerCase().includes("multipart upload") &&
			error.message.toLowerCase().includes("does not exist")
		);
	}
	async createMultipartUpload(key: string, contentType: string) {
		const upload = await this.bucket.createMultipartUpload(key, {
			httpMetadata: { contentType },
		});
		return { uploadId: upload.uploadId };
	}
	async uploadPart(
		key: string,
		uploadId: string,
		partNumber: number,
		body: ArrayBuffer,
	) {
		try {
			const upload = await this.bucket.resumeMultipartUpload(key, uploadId);
			const part = await upload.uploadPart(partNumber, body);
			return { etag: part.etag };
		} catch (error) {
			if (this.isMissingUpload(error)) return null;
			throw error;
		}
	}
	async completeMultipartUpload(
		key: string,
		uploadId: string,
		parts: { partNumber: number; etag: string }[],
	) {
		try {
			const upload = await this.bucket.resumeMultipartUpload(key, uploadId);
			const object = await upload.complete(parts);
			return { sizeBytes: object.size };
		} catch (error) {
			if (this.isMissingUpload(error)) return null;
			throw error;
		}
	}
	async abortMultipartUpload(key: string, uploadId: string) {
		try {
			const upload = await this.bucket.resumeMultipartUpload(key, uploadId);
			await upload.abort();
		} catch (error) {
			if (!this.isMissingUpload(error)) throw error;
		}
	}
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
