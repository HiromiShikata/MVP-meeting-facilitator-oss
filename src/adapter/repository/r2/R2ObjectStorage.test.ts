import { describe, expect, it } from "vitest";
import { R2ObjectStorage } from "./R2ObjectStorage";

describe("R2 object storage adapter", () => {
	it("maps multipart upload lifecycle and missing uploads", async () => {
		const calls: string[] = [];
		const multipart = {
			uploadPart: async (partNumber: number, body: ArrayBuffer) => {
				calls.push(`part:${partNumber}:${body.byteLength}`);
				return { partNumber, etag: "etag-1" };
			},
			complete: async (parts: { partNumber: number; etag: string }[]) => {
				calls.push(`complete:${parts.length}`);
				return { size: 3 };
			},
			abort: async () => {
				calls.push("abort");
			},
		};
		const bucket = {
			createMultipartUpload: async (
				key: string,
				options: { httpMetadata: { contentType: string } },
			) => {
				calls.push(`${key}:${options.httpMetadata.contentType}`);
				return { uploadId: "upload-1", key, ...multipart };
			},
			resumeMultipartUpload: () => multipart,
		} as unknown as R2Bucket;
		const storage = new R2ObjectStorage(bucket) as unknown as {
			createMultipartUpload(
				key: string,
				contentType: string,
			): Promise<{ uploadId: string }>;
			uploadPart(
				key: string,
				uploadId: string,
				partNumber: number,
				body: ArrayBuffer,
			): Promise<{ etag: string } | null>;
			completeMultipartUpload(
				key: string,
				uploadId: string,
				parts: { partNumber: number; etag: string }[],
			): Promise<{ sizeBytes: number } | null>;
			abortMultipartUpload(key: string, uploadId: string): Promise<void>;
		};
		expect(
			await storage.createMultipartUpload(
				"meetings/a/recording.mp4",
				"video/mp4",
			),
		).toEqual({ uploadId: "upload-1" });
		expect(
			await storage.uploadPart(
				"meetings/a/recording.mp4",
				"upload-1",
				1,
				new Uint8Array([1]).buffer,
			),
		).toEqual({ etag: "etag-1" });
		expect(
			await storage.completeMultipartUpload(
				"meetings/a/recording.mp4",
				"upload-1",
				[{ partNumber: 1, etag: "etag-1" }],
			),
		).toEqual({ sizeBytes: 3 });
		await storage.abortMultipartUpload("meetings/a/recording.mp4", "upload-1");
		expect(calls).toEqual([
			"meetings/a/recording.mp4:video/mp4",
			"part:1:1",
			"complete:1",
			"abort",
		]);
	});

	it("maps only missing multipart uploads to null", async () => {
		const missing = new Error(
			"The specified multipart upload does not exist. (10024)",
		);
		const bucket = {
			resumeMultipartUpload: () => ({
				uploadPart: async () => {
					throw missing;
				},
				complete: async () => {
					throw missing;
				},
				abort: async () => {
					throw missing;
				},
			}),
		} as unknown as R2Bucket;
		const storage = new R2ObjectStorage(bucket) as unknown as {
			uploadPart(
				key: string,
				uploadId: string,
				partNumber: number,
				body: ArrayBuffer,
			): Promise<{ etag: string } | null>;
			completeMultipartUpload(
				key: string,
				uploadId: string,
				parts: { partNumber: number; etag: string }[],
			): Promise<{ sizeBytes: number } | null>;
			abortMultipartUpload(key: string, uploadId: string): Promise<void>;
		};
		expect(
			await storage.uploadPart("key", "missing", 1, new ArrayBuffer(1)),
		).toBeNull();
		expect(
			await storage.completeMultipartUpload("key", "missing", []),
		).toBeNull();
		await expect(
			storage.abortMultipartUpload("key", "missing"),
		).resolves.toBeUndefined();
	});

	it("rethrows non-missing multipart errors", async () => {
		const error = new Error("permission denied");
		const bucket = {
			resumeMultipartUpload: () => ({
				uploadPart: async () => {
					throw error;
				},
				complete: async () => {
					throw error;
				},
				abort: async () => {
					throw error;
				},
			}),
		} as unknown as R2Bucket;
		const storage = new R2ObjectStorage(bucket) as unknown as {
			uploadPart(
				...args: [string, string, number, ArrayBuffer]
			): Promise<unknown>;
			completeMultipartUpload(
				...args: [string, string, { partNumber: number; etag: string }[]]
			): Promise<unknown>;
			abortMultipartUpload(...args: [string, string]): Promise<void>;
		};
		await expect(
			storage.uploadPart("key", "id", 1, new ArrayBuffer(1)),
		).rejects.toThrow(error);
		await expect(
			storage.completeMultipartUpload("key", "id", []),
		).rejects.toThrow(error);
		await expect(storage.abortMultipartUpload("key", "id")).rejects.toThrow(
			error,
		);
	});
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
