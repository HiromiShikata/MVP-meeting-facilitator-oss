import { describe, expect, it } from "vitest";
import {
	auth,
	defaultTenantId,
	json,
	login,
	makeApp,
	request,
} from "./testApp";
import { InMemoryMeetingRecordRepository } from "../../../domain/usecase/testing/inMemoryRepositories";

const botHeaders = { authorization: "Bearer test-bot-token" };

function recordingMeeting(id: string, status = "recordingAndTranscribing") {
	return {
		id,
		tenantId: defaultTenantId,
		organizationId: "organization-root",
		calendarEventId: `${id}-event`,
		title: "Test meeting",
		startsAt: "2026-12-25T20:00:00Z",
		endsAt: "2026-12-25T21:00:00Z",
		meetUrl: "https://meet.google.com/test",
		status,
		facilitatorId: "facilitator",
	};
}

async function createUpload(
	app: ReturnType<typeof makeApp>,
	meetingId: string,
) {
	return request(app, `/api/bot/meetings/${meetingId}/recording/uploads`, {
		method: "POST",
		headers: { ...botHeaders, "content-type": "application/json" },
		body: JSON.stringify({
			sizeBytes: 25 * 1024 * 1024,
			contentType: "video/mp4",
		}),
	});
}

function streamedPartUpload(part: Uint8Array) {
	const init: RequestInit & { duplex: "half" } = {
		method: "PUT",
		headers: botHeaders,
		body: new ReadableStream({
			start(controller) {
				controller.enqueue(part);
				controller.close();
			},
		}),
		duplex: "half",
	};
	return init;
}

async function raceFixture(
	stage: "part" | "before-complete" | "after-complete" | "thumbnail",
) {
	const meetingId = `meeting-race-${stage}`;
	let status = "recordingAndTranscribing";
	let deleteRequest: (() => Promise<void>) | null = null;
	let hooked = false;
	const records = new InMemoryMeetingRecordRepository(() => status);
	const objects = new Map<string, Uint8Array>();
	const uploads = new Map<string, Map<number, Uint8Array>>();
	const storage = {
		put: async (key: string, body: ArrayBuffer | ReadableStream) => {
			const bytes = new Uint8Array(await new Response(body).arrayBuffer());
			objects.set(key, bytes);
			if (stage === "thumbnail" && !hooked) {
				hooked = true;
				status = "stoppedAndDeleted";
				await deleteRequest?.();
			}
			return { sizeBytes: bytes.byteLength };
		},
		get: async () => null,
		delete: async (key: string) => {
			objects.delete(key);
		},
		createMultipartUpload: async () => ({ uploadId: "upload-race" }),
		uploadPart: async (
			_key: string,
			uploadId: string,
			partNumber: number,
			body: ArrayBuffer,
		) => {
			if (stage === "part" && !hooked) {
				hooked = true;
				status = "stoppedAndDeleted";
				await deleteRequest?.();
			}
			if (!uploads.has(uploadId)) uploads.set(uploadId, new Map());
			uploads.get(uploadId)?.set(partNumber, new Uint8Array(body));
			return { etag: `etag-${partNumber}` };
		},
		completeMultipartUpload: async (
			key: string,
			uploadId: string,
			parts: { partNumber: number; etag: string }[],
		) => {
			if (stage === "before-complete" && !hooked) {
				hooked = true;
				status = "stoppedAndDeleted";
				await deleteRequest?.();
			}
			const bytes = parts.flatMap((part) => [
				...(uploads.get(uploadId)?.get(part.partNumber) ?? []),
			]);
			objects.set(key, new Uint8Array(bytes));
			if (stage === "after-complete" && !hooked) {
				hooked = true;
				status = "stoppedAndDeleted";
				await deleteRequest?.();
			}
			return { sizeBytes: bytes.length };
		},
		abortMultipartUpload: async (_key: string, uploadId: string) => {
			uploads.delete(uploadId);
		},
	};
	const app = makeApp(
		{ meetings: [recordingMeeting(meetingId)] },
		{ meetingRecords: records, objectStorage: storage },
	);
	const { cookie } = await login(app);
	deleteRequest = async () => {
		await request(app, `/api/meetings/${meetingId}/records`, {
			method: "DELETE",
			...auth(cookie),
		});
	};
	return { app, meetingId, objects, uploads, records, deleteRequest };
}

describe("multipart recording upload contract", () => {
	it("uploads a 25 MiB recording in three parts and reads back the exact file", async () => {
		const meetingId = "meeting-multipart";
		const records = new InMemoryMeetingRecordRepository();
		const uploads = new Map<string, Uint8Array[]>();
		const objects = new Map<string, Uint8Array[]>();
		const storage = {
			put: async (key: string, body: ArrayBuffer | ReadableStream) => {
				const bytes = new Uint8Array(await new Response(body).arrayBuffer());
				objects.set(key, [bytes]);
				return { sizeBytes: bytes.byteLength };
			},
			get: async (key: string) => {
				const parts = objects.get(key);
				if (!parts) return null;
				return {
					body: new ReadableStream({
						start(controller) {
							for (const part of parts) controller.enqueue(part);
							controller.close();
						},
					}),
					contentType: "video/mp4",
					sizeBytes: parts.reduce((size, part) => size + part.byteLength, 0),
				};
			},
			delete: async (key: string) => {
				objects.delete(key);
			},
			createMultipartUpload: async () => ({ uploadId: "upload-large" }),
			uploadPart: async (
				_key: string,
				uploadId: string,
				partNumber: number,
				body: ArrayBuffer,
			) => {
				const parts = uploads.get(uploadId) ?? [];
				parts[partNumber - 1] = new Uint8Array(body);
				uploads.set(uploadId, parts);
				return { etag: `etag-${partNumber}` };
			},
			completeMultipartUpload: async (key: string, uploadId: string) => {
				const parts = uploads.get(uploadId) ?? [];
				objects.set(key, parts);
				return {
					sizeBytes: parts.reduce((size, part) => size + part.byteLength, 0),
				};
			},
			abortMultipartUpload: async (_key: string, uploadId: string) => {
				uploads.delete(uploadId);
			},
		};
		const app = makeApp(
			{ meetings: [recordingMeeting(meetingId)] },
			{ meetingRecords: records, objectStorage: storage },
		);
		const partValues = [17, 34, 51];
		const partSizeBytes = 10 * 1024 * 1024;
		const content = Buffer.alloc(25 * 1024 * 1024);
		const contentParts = partValues.map((value, index) =>
			content
				.subarray(index * partSizeBytes, (index + 1) * partSizeBytes)
				.fill(value),
		);
		const created = await createUpload(app, meetingId);
		expect(created.status).toBe(201);
		const upload = await json(created);
		expect(upload).toMatchObject({
			partSizeBytes: 10 * 1024 * 1024,
			partCount: 3,
		});
		const partResponses = [];
		for (const partNumber of [1, 2, 3]) {
			const partBody = contentParts[partNumber - 1];
			partResponses.push(
				await request(
					app,
					`/api/bot/meetings/${meetingId}/recording/uploads/${upload.uploadId}/parts/${partNumber}`,
					streamedPartUpload(partBody),
				),
			);
		}
		expect(partResponses.map((response) => response.status)).toEqual([
			200, 200, 200,
		]);
		const parts = await Promise.all(
			partResponses.map((response) => json(response)),
		);
		const completed = await request(
			app,
			`/api/bot/meetings/${meetingId}/recording/uploads/${upload.uploadId}/complete`,
			{
				method: "POST",
				headers: { ...botHeaders, "content-type": "application/json" },
				body: JSON.stringify({ parts }),
			},
		);
		expect(completed.status).toBe(200);
		const { cookie } = await login(app);
		const recording = await request(
			app,
			`/api/meetings/${meetingId}/recording`,
			auth(cookie),
		);
		expect(recording.status).toBe(200);
		if (!recording.body) throw new Error("recording response has no body");
		let receivedBytes = 0;
		let mismatchedChunks = 0;
		for await (const chunk of recording.body) {
			const expected = content.subarray(
				receivedBytes,
				receivedBytes + chunk.byteLength,
			);
			if (!expected.equals(chunk)) mismatchedChunks += 1;
			receivedBytes += chunk.byteLength;
		}
		expect(receivedBytes).toBe(content.byteLength);
		expect(mismatchedChunks).toBe(0);
	});

	it.each([
		["missing bearer", {}],
		["another tenant", { tenantId: "tenant-other" }],
		["wrong status", { status: "completedRecordingAndTranscript" }],
	] as const)("rejects %s", async (_name, change) => {
		const meetingId = `meeting-reject-${_name.replaceAll(" ", "-")}`;
		const app = makeApp({
			meetings: [
				{
					...recordingMeeting(
						meetingId,
						change.status ?? "recordingAndTranscribing",
					),
					...(change.tenantId ? { tenantId: change.tenantId } : {}),
				},
			],
		});
		const response = await request(
			app,
			`/api/bot/meetings/${meetingId}/recording/uploads`,
			{
				method: "POST",
				...(_name !== "missing bearer"
					? { headers: { ...botHeaders, "content-type": "application/json" } }
					: {}),
				body: JSON.stringify({ sizeBytes: 1, contentType: "video/mp4" }),
			},
		);
		expect(response.status).toBe(
			change.tenantId ? 404 : change.status ? 409 : 401,
		);
	});

	it("rejects invalid size, content type, part number, and part length", async () => {
		const meetingId = "meeting-invalid-upload";
		const app = makeApp({ meetings: [recordingMeeting(meetingId)] });
		for (const value of [0, 1.5, 10485760001]) {
			const response = await request(
				app,
				`/api/bot/meetings/${meetingId}/recording/uploads`,
				{
					method: "POST",
					headers: { ...botHeaders, "content-type": "application/json" },
					body: JSON.stringify({ sizeBytes: value, contentType: "video/mp4" }),
				},
			);
			expect(response.status).toBe(400);
		}
		const wrongType = await request(
			app,
			`/api/bot/meetings/${meetingId}/recording/uploads`,
			{
				method: "POST",
				headers: { ...botHeaders, "content-type": "application/json" },
				body: JSON.stringify({ sizeBytes: 1, contentType: "video/webm" }),
			},
		);
		expect(wrongType.status).toBe(400);
	});

	it("re-sends a part and completes twice without deleting the recording", async () => {
		const meetingId = "meeting-idempotent-upload";
		const app = makeApp({ meetings: [recordingMeeting(meetingId)] });
		const created = await request(
			app,
			`/api/bot/meetings/${meetingId}/recording/uploads`,
			{
				method: "POST",
				headers: { ...botHeaders, "content-type": "application/json" },
				body: JSON.stringify({ sizeBytes: 3, contentType: "video/mp4" }),
			},
		);
		const upload = await json(created);
		const body = new Uint8Array([1, 2, 3]);
		const first = await request(
			app,
			`/api/bot/meetings/${meetingId}/recording/uploads/${upload.uploadId}/parts/1`,
			{ method: "PUT", headers: botHeaders, body },
		);
		const second = await request(
			app,
			`/api/bot/meetings/${meetingId}/recording/uploads/${upload.uploadId}/parts/1`,
			{ method: "PUT", headers: botHeaders, body },
		);
		expect(second.status).toBe(200);
		const part = await json(first);
		const completePath = `/api/bot/meetings/${meetingId}/recording/uploads/${upload.uploadId}/complete`;
		const completeBody = {
			method: "POST",
			headers: { ...botHeaders, "content-type": "application/json" },
			body: JSON.stringify({ parts: [part] }),
		};
		expect((await request(app, completePath, completeBody)).status).toBe(200);
		expect((await request(app, completePath, completeBody)).status).toBe(200);
	});

	it("deletes a pending upload idempotently and rejects an unknown upload", async () => {
		const meetingId = "meeting-delete-upload";
		const app = makeApp({ meetings: [recordingMeeting(meetingId)] });
		const created = await createUpload(app, meetingId);
		const upload = await json(created);
		const path = `/api/bot/meetings/${meetingId}/recording/uploads/${upload.uploadId}`;
		expect(
			(await request(app, path, { method: "DELETE", headers: botHeaders }))
				.status,
		).toBe(204);
		expect(
			(await request(app, path, { method: "DELETE", headers: botHeaders }))
				.status,
		).toBe(204);
		expect(
			(
				await request(app, `${path}/complete`, {
					method: "POST",
					headers: { ...botHeaders, "content-type": "application/json" },
					body: JSON.stringify({ parts: [] }),
				})
			).status,
		).toBe(404);
	});

	it("uses a conditional thumbnail write and keeps existing recording values", async () => {
		const meetingId = "meeting-thumbnail-conditional";
		const records = new InMemoryMeetingRecordRepository();
		await records.seedRecording({
			meetingId,
			objectKey: `meetings/${meetingId}/recording.mp4`,
			thumbnailKey: "old-thumbnail.jpg",
			durationSeconds: 42,
			sizeBytes: 99,
		});
		const app = makeApp(
			{ meetings: [recordingMeeting(meetingId)] },
			{ meetingRecords: records },
		);
		const response = await request(
			app,
			`/api/bot/meetings/${meetingId}/thumbnail`,
			{
				method: "PUT",
				headers: { ...botHeaders, "content-type": "image/jpeg" },
				body: new Uint8Array([9, 8, 7]),
			},
		);
		expect(response.status).toBe(200);
		expect(await records.findRecording(meetingId)).toEqual({
			meetingId,
			objectKey: `meetings/${meetingId}/recording.mp4`,
			thumbnailKey: `meetings/${meetingId}/thumbnail.jpg`,
			durationSeconds: 42,
			sizeBytes: 99,
		});
	});

	it("requires bearer authentication on upload, part, complete, and delete", async () => {
		const meetingId = "meeting-auth-all-upload-routes";
		const app = makeApp({ meetings: [recordingMeeting(meetingId)] });
		const paths = [
			[
				`/api/bot/meetings/${meetingId}/recording/uploads`,
				"POST",
				JSON.stringify({ sizeBytes: 1, contentType: "video/mp4" }),
			],
			[
				`/api/bot/meetings/${meetingId}/recording/uploads/missing/parts/1`,
				"PUT",
				new Uint8Array([1]),
			],
			[
				`/api/bot/meetings/${meetingId}/recording/uploads/missing/complete`,
				"POST",
				JSON.stringify({ parts: [] }),
			],
			[
				`/api/bot/meetings/${meetingId}/recording/uploads/missing`,
				"DELETE",
				undefined,
			],
		] as const;
		for (const [path, method, body] of paths) {
			const response = await request(app, path, {
				method,
				...(body === undefined ? {} : { body }),
			});
			expect(response.status).toBe(401);
		}
	});

	it("rejects a meeting from another tenant even when tenantSlug names that tenant", async () => {
		const meetingId = "meeting-foreign-upload";
		const app = makeApp({
			meetings: [{ ...recordingMeeting(meetingId), tenantId: "tenant-other" }],
		});
		const response = await request(
			app,
			`/api/bot/meetings/${meetingId}/recording/uploads?tenantSlug=other`,
			{
				method: "POST",
				headers: { ...botHeaders, "content-type": "application/json" },
				body: JSON.stringify({ sizeBytes: 1, contentType: "video/mp4" }),
			},
		);
		expect(response.status).toBe(404);
	});

	it("rejects all invalid part numbers and body lengths", async () => {
		const meetingId = "meeting-invalid-parts";
		const app = makeApp({ meetings: [recordingMeeting(meetingId)] });
		const created = await createUpload(app, meetingId);
		const upload = await json(created);
		for (const partNumber of [0, upload.partCount + 1, 1.5, "abc"]) {
			const response = await request(
				app,
				`/api/bot/meetings/${meetingId}/recording/uploads/${upload.uploadId}/parts/${partNumber}`,
				{ method: "PUT", headers: botHeaders, body: new Uint8Array([1]) },
			);
			expect(response.status).toBe(400);
		}
		const wrongLength = await request(
			app,
			`/api/bot/meetings/${meetingId}/recording/uploads/${upload.uploadId}/parts/1`,
			{ method: "PUT", headers: botHeaders, body: new Uint8Array([1]) },
		);
		expect(wrongLength.status).toBe(400);
	});

	it("rejects incomplete and duplicate part lists and wrong status on parts and complete", async () => {
		const meetingId = "meeting-complete-validation";
		const app = makeApp({ meetings: [recordingMeeting(meetingId)] });
		const created = await createUpload(app, meetingId);
		const upload = await json(created);
		const completePath = `/api/bot/meetings/${meetingId}/recording/uploads/${upload.uploadId}/complete`;
		for (const parts of [
			[],
			[{ partNumber: 1, etag: "etag" }],
			[
				{ partNumber: 1, etag: "etag" },
				{ partNumber: 1, etag: "etag" },
			],
		]) {
			const response = await request(app, completePath, {
				method: "POST",
				headers: { ...botHeaders, "content-type": "application/json" },
				body: JSON.stringify({ parts }),
			});
			expect(response.status).toBe(400);
		}
		const wrongStatusRecords = new InMemoryMeetingRecordRepository();
		wrongStatusRecords.recordingUploads.set(meetingId, {
			meetingId,
			uploadId: "upload-status",
			objectKey: `meetings/${meetingId}/recording.mp4`,
			sizeBytes: 1,
			completed: false,
		});
		const wrongStatusWithUpload = makeApp(
			{
				meetings: [
					recordingMeeting(meetingId, "completedRecordingAndTranscript"),
				],
			},
			{ meetingRecords: wrongStatusRecords },
		);
		const wrongStatus = await request(
			wrongStatusWithUpload,
			`/api/bot/meetings/${meetingId}/recording/uploads/upload-status/complete`,
			{
				method: "POST",
				headers: { ...botHeaders, "content-type": "application/json" },
				body: JSON.stringify({
					parts: [{ partNumber: 1, etag: "etag-status" }],
				}),
			},
		);
		expect(wrongStatus.status).toBe(409);
		const wrongStatusPart = await request(
			wrongStatusWithUpload,
			`/api/bot/meetings/${meetingId}/recording/uploads/upload-status/parts/1`,
			{ method: "PUT", headers: botHeaders, body: new Uint8Array([1]) },
		);
		expect(wrongStatusPart.status).toBe(409);
	});

	it.each(["part", "before-complete", "after-complete"] as const)(
		"does not resurrect a recording when DELETE runs %s",
		async (stage) => {
			const { app, meetingId, objects, uploads, records } =
				await raceFixture(stage);
			const created = await request(
				app,
				`/api/bot/meetings/${meetingId}/recording/uploads`,
				{
					method: "POST",
					headers: { ...botHeaders, "content-type": "application/json" },
					body: JSON.stringify({ sizeBytes: 3, contentType: "video/mp4" }),
				},
			);
			const upload = await json(created);
			const part = await request(
				app,
				`/api/bot/meetings/${meetingId}/recording/uploads/${upload.uploadId}/parts/1`,
				{ method: "PUT", headers: botHeaders, body: new Uint8Array([1, 2, 3]) },
			);
			const complete = await request(
				app,
				`/api/bot/meetings/${meetingId}/recording/uploads/${upload.uploadId}/complete`,
				{
					method: "POST",
					headers: { ...botHeaders, "content-type": "application/json" },
					body: JSON.stringify({ parts: [{ partNumber: 1, etag: "etag-1" }] }),
				},
			);
			expect(stage === "part" ? part.status : complete.status).toBe(409);
			expect(await records.findRecording(meetingId)).toBeNull();
			expect(await records.findRecordingUpload(meetingId)).toBeNull();
			expect(objects.size).toBe(0);
			expect(uploads.size).toBe(0);
		},
	);

	it("does not resurrect a thumbnail when DELETE runs during the thumbnail put", async () => {
		const { app, meetingId, objects, records } = await raceFixture("thumbnail");
		const response = await request(
			app,
			`/api/bot/meetings/${meetingId}/thumbnail`,
			{
				method: "PUT",
				headers: { ...botHeaders, "content-type": "image/jpeg" },
				body: new Uint8Array([4, 5]),
			},
		);
		expect(response.status).toBe(409);
		expect(await records.findRecording(meetingId)).toBeNull();
		expect(objects.size).toBe(0);
	});

	it("removes the old single-request recording endpoint", async () => {
		const app = makeApp({
			meetings: [recordingMeeting("meeting-removed-endpoint")],
		});
		const response = await request(
			app,
			"/api/bot/meetings/meeting-removed-endpoint/recording",
			{
				method: "PUT",
				headers: { ...botHeaders, "content-type": "video/mp4" },
				body: new Uint8Array([1]),
			},
		);
		expect(response.status).toBe(404);
	});

	it.each(["recordingAndTranscribing", "transcribing"] as const)(
		"stores result duration on an existing recording while %s",
		async (status) => {
			const meetingId = `meeting-duration-${status}`;
			const records = new InMemoryMeetingRecordRepository();
			await records.seedRecording({
				meetingId,
				objectKey: `meetings/${meetingId}/recording.mp4`,
				thumbnailKey: null,
				durationSeconds: null,
				sizeBytes: 3,
			});
			const app = makeApp(
				{ meetings: [recordingMeeting(meetingId, status)] },
				{ meetingRecords: records },
			);
			const response = await request(
				app,
				`/api/bot/meetings/${meetingId}/result`,
				{
					method: "PUT",
					headers: { ...botHeaders, "content-type": "application/json" },
					body: JSON.stringify({
						exitCode: 0,
						admitted: true,
						durationSeconds: 37,
						voiceConsentJsonl:
							JSON.stringify({
								question: "recording-and-transcription",
								state: { phase: "asking", askedAtMs: 1 },
							}) +
							"\n" +
							JSON.stringify({
								question: "recording-and-transcription",
								state: { phase: "granted", decidedAtMs: 2 },
								participant: "external",
								speakerName: "Guest",
							}),
						meetStreamJsonl: JSON.stringify({
							timestamp: "2026-12-25T20:01:00Z",
							speaker: "Guest",
							text: "recorded",
						}),
					}),
				},
			);
			expect(response.status).toBe(200);
			expect(await records.findRecording(meetingId)).toMatchObject({
				durationSeconds: 37,
			});
		},
	);

	it("does not write duration after DELETE runs between findRecording and duration update", async () => {
		const meetingId = "meeting-duration-race";
		let deleted = false;
		const records = new InMemoryMeetingRecordRepository();
		await records.seedRecording({
			meetingId,
			objectKey: `meetings/${meetingId}/recording.mp4`,
			thumbnailKey: null,
			durationSeconds: null,
			sizeBytes: 3,
		});
		const original = records.findRecording.bind(records);
		records.findRecording = async (id: string) => {
			const result = await original(id);
			if (result && !deleted) {
				deleted = true;
				await records.deleteRecording(id);
			}
			return result;
		};
		const app = makeApp(
			{ meetings: [recordingMeeting(meetingId)] },
			{ meetingRecords: records },
		);
		const response = await request(
			app,
			`/api/bot/meetings/${meetingId}/result`,
			{
				method: "PUT",
				headers: { ...botHeaders, "content-type": "application/json" },
				body: JSON.stringify({
					exitCode: 0,
					admitted: true,
					durationSeconds: 37,
					voiceConsentJsonl: JSON.stringify({
						question: "recording-and-transcription",
						state: { phase: "granted" },
						participant: "external",
					}),
					meetStreamJsonl: JSON.stringify({
						timestamp: "2026-12-25T20:01:00Z",
						speaker: "Guest",
						text: "recorded",
					}),
				}),
			},
		);
		expect(response.status).toBe(200);
		expect(await records.findRecording(meetingId)).toBeNull();
	});

	it("rejects every multipart recording operation after a terminal status", async () => {
		const meetingId = "meeting-terminal-upload";
		const records = new InMemoryMeetingRecordRepository();
		const app = makeApp(
			{ meetings: [recordingMeeting(meetingId)] },
			{ meetingRecords: records },
		);
		const created = await createUpload(app, meetingId);
		expect(created.status).toBe(201);
		const upload = await json(created);
		const status = await request(app, `/api/bot/meetings/${meetingId}/status`, {
			method: "PUT",
			headers: { ...botHeaders, "content-type": "application/json" },
			body: JSON.stringify({ status: "stoppedAndDeleted" }),
		});
		expect(status.status).toBe(200);
		const afterTerminalCreate = await createUpload(app, meetingId);
		const part = await request(
			app,
			`/api/bot/meetings/${meetingId}/recording/uploads/${upload.uploadId}/parts/1`,
			streamedPartUpload(new Uint8Array([1])),
		);
		const complete = await request(
			app,
			`/api/bot/meetings/${meetingId}/recording/uploads/${upload.uploadId}/complete`,
			{
				method: "POST",
				headers: { ...botHeaders, "content-type": "application/json" },
				body: JSON.stringify({ parts: [{ partNumber: 1, etag: "etag-1" }] }),
			},
		);
		const thumbnail = await request(
			app,
			`/api/bot/meetings/${meetingId}/thumbnail`,
			{
				method: "PUT",
				headers: { ...botHeaders, "content-type": "image/jpeg" },
				body: new Uint8Array([1]),
			},
		);
		expect([409, 404]).toContain(afterTerminalCreate.status);
		expect([409, 404]).toContain(part.status);
		expect([409, 404]).toContain(complete.status);
		expect(thumbnail.status).toBe(409);
		expect(await records.findRecording(meetingId)).toBeNull();
	});
});
