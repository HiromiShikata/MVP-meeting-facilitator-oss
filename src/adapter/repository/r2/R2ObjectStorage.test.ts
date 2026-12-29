import { describe, expect, it } from "vitest";
import { R2ObjectStorage } from "./R2ObjectStorage";

describe("R2 object storage adapter", () => {
	it("round-trips an object, honors a byte range, and deletes it", async () => {
		const objects = new Map<string, R2Object>();
		const bucket = {
			put: async (key: string, value: ArrayBuffer) => {
				objects.set(key, {
					key,
					body: value,
					size: value.byteLength,
					httpMetadata: { contentType: "video/mp4" },
				} as never);
			},
			get: async (key: string) => objects.get(key) ?? null,
			delete: async (key: string) => {
				objects.delete(key);
			},
		} as unknown as R2Bucket;
		const storage = new R2ObjectStorage(bucket);
		expect(
			await storage.put(
				"recordings/a6.mp4",
				new TextEncoder().encode("abcdef").buffer,
				"video/mp4",
			),
		).toEqual({ sizeBytes: 6 });
		const result = await storage.get("recordings/a6.mp4", {
			offset: 2,
			length: 3,
		});
		expect(result?.contentType).toBe("video/mp4");
		expect(
			new Uint8Array(await new Response(result?.body).arrayBuffer()),
		).toEqual(new Uint8Array([99, 100, 101]));
		await storage.delete("recordings/a6.mp4");
		expect(await storage.get("recordings/a6.mp4", null)).toBeNull();
	});

	it("passes a requested range to a bucket that applies ranges itself", async () => {
		let receivedRange: { offset: number; length: number } | null = null;
		const bucket = {
			get: async (
				_key: string,
				options?: { range?: { offset: number; length: number } },
			) => {
				receivedRange = options?.range ?? null;
				return {
					body: new ReadableStream({
						start(controller) {
							controller.enqueue(new TextEncoder().encode("cde"));
							controller.close();
						},
					}),
					size: 6,
					httpMetadata: { contentType: "video/mp4" },
				};
			},
		} as unknown as R2Bucket;
		const result = await new R2ObjectStorage(bucket).get("recordings/a6.mp4", {
			offset: 2,
			length: 3,
		});
		expect(receivedRange).toEqual({ offset: 2, length: 3 });
		expect(result?.sizeBytes).toBe(6);
		expect(
			new TextDecoder().decode(await new Response(result?.body).arrayBuffer()),
		).toBe("cde");
	});
});
