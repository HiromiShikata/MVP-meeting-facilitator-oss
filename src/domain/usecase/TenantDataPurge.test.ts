import { describe, expect, it } from "vitest";
import type { UserEmailVerification } from "../entity/UserEmailVerification";
import { TenantDataPurge } from "./TenantDataPurge";
import {
	FixedClock,
	InMemoryObjectStorage,
	InMemoryTenantData,
	InMemoryUserEmailVerificationRepository,
} from "./testDoubles";

const tables = () => ({
	tenants: [
		{ id: "tenant-b", company_name: "B" },
		{ id: "tenant-c", company_name: "C" },
		{ id: "tenant-keep", company_name: "Keep" },
	],
	users: [
		{ id: "u-b", tenant_id: "tenant-b" },
		{ id: "u-c", tenant_id: "tenant-c" },
		{ id: "u-keep", tenant_id: "tenant-keep" },
	],
	meetings: [
		{ id: "m-b", tenant_id: "tenant-b" },
		{ id: "m-keep", tenant_id: "tenant-keep" },
	],
	meeting_recordings: [
		{
			meeting_id: "m-b",
			object_key: "recordings/b.mp4",
			thumbnail_key: null,
			tenant_id: "tenant-b",
		},
		{
			meeting_id: "m-keep",
			object_key: "recordings/keep.mp4",
			thumbnail_key: null,
			tenant_id: "tenant-keep",
		},
	],
	tenant_data_exports: [
		{
			id: "e-b",
			tenant_id: "tenant-b",
			object_key: "tenant-exports/tenant-b/e-b.json",
		},
		{
			id: "e-keep",
			tenant_id: "tenant-keep",
			object_key: "tenant-exports/tenant-keep/e-keep.json",
		},
	],
});

const storedObjects = async () => {
	const storage = new InMemoryObjectStorage();
	for (const key of [
		"recordings/b.mp4",
		"recordings/keep.mp4",
		"tenant-exports/tenant-b/e-b.json",
		"tenant-exports/tenant-keep/e-keep.json",
	])
		await storage.put(
			key,
			new TextEncoder().encode("x").buffer,
			"application/octet-stream",
		);
	return storage;
};

const verificationRow = (
	id: string,
	email: string,
	signedUpAtIso: string | null = null,
): UserEmailVerification => ({
	id,
	email,
	codeHash: "code-hash",
	expiresAtIso: "2027-03-01T00:00:00.000Z",
	lastSentAtIso: "2027-02-28T23:50:00.000Z",
	failedAttemptCount: 0,
	usedAtIso: null,
	signedUpAtIso,
});

const emailTables = () => ({
	tenants: [
		{ id: "tenant-b", company_name: "B" },
		{ id: "tenant-c", company_name: "C" },
		{ id: "tenant-keep", company_name: "Keep" },
	],
	users: [
		{ id: "u-b", tenant_id: "tenant-b", email: "shared@example.test" },
		{ id: "u-b-only", tenant_id: "tenant-b", email: "b-only@example.test" },
		{ id: "u-c", tenant_id: "tenant-c", email: "Shared@Example.test" },
	],
});

class FailingAfterDeleteTenantData extends InMemoryTenantData {
	private failNextDelete = true;
	override async deleteAllRows(tenantId: string) {
		await super.deleteAllRows(tenantId);
		if (this.failNextDelete) {
			this.failNextDelete = false;
			throw new Error(`delete failed after the rows of ${tenantId}`);
		}
	}
}

describe("TenantDataPurge", () => {
	it("deletes rows and stored objects of due tenants only, and a second run is harmless", async () => {
		const data = new InMemoryTenantData(tables());
		const storage = await storedObjects();
		const clock = new FixedClock("2027-03-28T00:00:00.000Z");
		const dueAt: string[] = [];
		const deps = {
			listTenantIdsDueForDeletion: async (nowIso: string) => {
				dueAt.push(nowIso);
				return ["tenant-b"];
			},
			tenantData: data,
			objectStorage: storage,
			userEmailVerifications: new InMemoryUserEmailVerificationRepository(),
			clock,
		};

		expect(await TenantDataPurge(deps)).toEqual({
			purgedTenantIds: ["tenant-b"],
		});
		expect(dueAt).toEqual(["2027-03-28T00:00:00.000Z"]);
		expect(data.rowsOf("users").map((row) => row.id)).toEqual([
			"u-c",
			"u-keep",
		]);
		expect(
			data.rowsOf("meeting_recordings").map((row) => row.meeting_id),
		).toEqual(["m-keep"]);
		expect(data.rowsOf("tenants").map((row) => row.id)).toEqual([
			"tenant-c",
			"tenant-keep",
		]);
		expect([...storage.objects.keys()].sort()).toEqual([
			"recordings/keep.mp4",
			"tenant-exports/tenant-keep/e-keep.json",
		]);

		expect(await TenantDataPurge(deps)).toEqual({
			purgedTenantIds: ["tenant-b"],
		});
		expect(data.rowsOf("users").map((row) => row.id)).toEqual([
			"u-c",
			"u-keep",
		]);
	});

	it("keeps purging other tenants after one fails, then throws all failures together", async () => {
		const failing = new InMemoryTenantData(tables(), "tenant-b");
		const storage = await storedObjects();
		const deps = {
			listTenantIdsDueForDeletion: async () => ["tenant-b", "tenant-c"],
			tenantData: failing,
			objectStorage: storage,
			userEmailVerifications: new InMemoryUserEmailVerificationRepository(),
			clock: new FixedClock("2027-03-28T00:00:00.000Z"),
		};

		const error = await TenantDataPurge(deps).catch(
			(caught: unknown) => caught,
		);
		expect(error).toBeInstanceOf(AggregateError);
		expect(
			(error as AggregateError).errors.map((item: Error) => item.message),
		).toEqual(["delete failed for tenant-b"]);
		expect(failing.deletedTenantIds).toEqual(["tenant-c"]);
		expect(failing.rowsOf("users").map((row) => row.id)).toEqual([
			"u-b",
			"u-keep",
		]);
	});

	it("deletes the other stored objects of a tenant and keeps its rows until every object is gone", async () => {
		const data = new InMemoryTenantData(tables());
		const storage = await storedObjects();
		storage.failingKeys.add("recordings/b.mp4");
		let due = ["tenant-b", "tenant-c"];
		const deps = {
			listTenantIdsDueForDeletion: async () => due,
			tenantData: data,
			objectStorage: storage,
			userEmailVerifications: new InMemoryUserEmailVerificationRepository(),
			clock: new FixedClock("2027-03-28T00:00:00.000Z"),
		};

		const error = await TenantDataPurge(deps).catch(
			(caught: unknown) => caught,
		);
		expect(error).toBeInstanceOf(AggregateError);
		expect(
			(error as AggregateError).errors.map((item: Error) => item.message),
		).toEqual(["delete failed for recordings/b.mp4"]);
		expect([...storage.objects.keys()].sort()).toEqual([
			"recordings/b.mp4",
			"recordings/keep.mp4",
			"tenant-exports/tenant-keep/e-keep.json",
		]);
		expect(data.rowsOf("users").map((row) => row.id)).toEqual([
			"u-b",
			"u-keep",
		]);
		expect(data.deletedTenantIds).toEqual(["tenant-c"]);

		storage.failingKeys.clear();
		due = ["tenant-b"];
		expect(await TenantDataPurge(deps)).toEqual({
			purgedTenantIds: ["tenant-b"],
		});
		expect(data.rowsOf("users").map((row) => row.id)).toEqual(["u-keep"]);
		expect([...storage.objects.keys()].sort()).toEqual([
			"recordings/keep.mp4",
			"tenant-exports/tenant-keep/e-keep.json",
		]);
	});

	it("deletes the verification rows of a purged tenant's user emails, ignoring case and sign-up state, and keeps the other rows", async () => {
		const data = new InMemoryTenantData({
			tenants: [
				{ id: "tenant-b", company_name: "B" },
				{ id: "tenant-keep", company_name: "Keep" },
			],
			users: [
				{
					id: "u-b",
					tenant_id: "tenant-b",
					email: "First.Person@Example.test",
				},
				{ id: "u-b-only", tenant_id: "tenant-b", email: "only-b@example.test" },
				{ id: "u-keep", tenant_id: "tenant-keep", email: "keep@example.test" },
			],
		});
		const verifications = new InMemoryUserEmailVerificationRepository([
			verificationRow(
				"signed-up",
				"first.person@example.test",
				"2027-03-01T00:00:00.000Z",
			),
			verificationRow("mixed-case", "FIRST.person@EXAMPLE.test"),
			verificationRow("b-only", "Only-B@example.test"),
			verificationRow("kept-tenant", "keep@example.test"),
			verificationRow("stranger", "stranger@example.test"),
		]);

		expect(
			await TenantDataPurge({
				listTenantIdsDueForDeletion: async () => ["tenant-b"],
				tenantData: data,
				objectStorage: new InMemoryObjectStorage(),
				userEmailVerifications: verifications,
				clock: new FixedClock("2027-03-28T00:00:00.000Z"),
			}),
		).toEqual({ purgedTenantIds: ["tenant-b"] });
		expect(verifications.rows.map((row) => row.id)).toEqual([
			"kept-tenant",
			"stranger",
		]);
	});

	it("keeps the verification rows of an email that a user of a tenant not purged still holds", async () => {
		const data = new InMemoryTenantData(emailTables());
		const verifications = new InMemoryUserEmailVerificationRepository([
			verificationRow("shared", "shared@example.test"),
			verificationRow("b-only", "b-only@example.test"),
		]);

		expect(
			await TenantDataPurge({
				listTenantIdsDueForDeletion: async () => ["tenant-b"],
				tenantData: data,
				objectStorage: new InMemoryObjectStorage(),
				userEmailVerifications: verifications,
				clock: new FixedClock("2027-03-28T00:00:00.000Z"),
			}),
		).toEqual({ purgedTenantIds: ["tenant-b"] });
		expect(verifications.rows.map((row) => row.id)).toEqual(["shared"]);
	});

	it("deletes a shared email's verification rows once every tenant holding that email is purged in the same run", async () => {
		const data = new InMemoryTenantData(emailTables());
		const verifications = new InMemoryUserEmailVerificationRepository([
			verificationRow("shared", "shared@example.test"),
			verificationRow("b-only", "b-only@example.test"),
			verificationRow("stranger", "stranger@example.test"),
		]);

		expect(
			await TenantDataPurge({
				listTenantIdsDueForDeletion: async () => ["tenant-b", "tenant-c"],
				tenantData: data,
				objectStorage: new InMemoryObjectStorage(),
				userEmailVerifications: verifications,
				clock: new FixedClock("2027-03-28T00:00:00.000Z"),
			}),
		).toEqual({ purgedTenantIds: ["tenant-b", "tenant-c"] });
		expect(verifications.rows.map((row) => row.id)).toEqual(["stranger"]);
	});

	it("collects a failed verification-row purge with the other failures, keeps the tenant's rows, and still purges the other tenants", async () => {
		const data = new InMemoryTenantData({
			tenants: [
				{ id: "tenant-b", company_name: "B" },
				{ id: "tenant-c", company_name: "C" },
			],
			users: [
				{ id: "u-b", tenant_id: "tenant-b", email: "fails@example.test" },
				{ id: "u-c", tenant_id: "tenant-c", email: "ok-c@example.test" },
			],
		});
		const verifications = new InMemoryUserEmailVerificationRepository(
			[
				verificationRow("fails", "fails@example.test"),
				verificationRow("ok-c", "ok-c@example.test"),
			],
			["fails@example.test"],
		);

		const error = await TenantDataPurge({
			listTenantIdsDueForDeletion: async () => ["tenant-b", "tenant-c"],
			tenantData: data,
			objectStorage: new InMemoryObjectStorage(),
			userEmailVerifications: verifications,
			clock: new FixedClock("2027-03-28T00:00:00.000Z"),
		}).catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(AggregateError);
		expect(
			(error as AggregateError).errors.map((item: Error) => item.message),
		).toEqual(["delete failed for fails@example.test"]);
		expect(data.deletedTenantIds).toEqual(["tenant-c"]);
		expect(data.rowsOf("users").map((row) => row.id)).toEqual(["u-b"]);
		expect(verifications.rows.map((row) => row.id)).toEqual(["fails"]);
	});

	it("keeps the email rows findable when the tenant's rows fail after its users were deleted, so the next run still deletes them", async () => {
		const data = new FailingAfterDeleteTenantData({
			tenants: [{ id: "tenant-b", company_name: "B" }],
			users: [{ id: "u-b", tenant_id: "tenant-b", email: "b@example.test" }],
		});
		const verifications = new InMemoryUserEmailVerificationRepository([
			verificationRow("b", "b@example.test", "2027-03-01T00:00:00.000Z"),
			verificationRow("stranger", "stranger@example.test"),
		]);
		const deps = {
			listTenantIdsDueForDeletion: async () => ["tenant-b"],
			tenantData: data,
			objectStorage: new InMemoryObjectStorage(),
			userEmailVerifications: verifications,
			clock: new FixedClock("2027-03-28T00:00:00.000Z"),
		};

		await expect(TenantDataPurge(deps)).rejects.toBeInstanceOf(AggregateError);
		expect(data.rowsOf("users")).toEqual([]);

		expect(await TenantDataPurge(deps)).toEqual({
			purgedTenantIds: ["tenant-b"],
		});
		expect(verifications.rows.map((row) => row.id)).toEqual(["stranger"]);
	});
});

class FailingAbortObjectStorage extends InMemoryObjectStorage {
	override async abortMultipartUpload(): Promise<void> {
		throw new Error("abort failed");
	}
}

describe("TenantDataPurge recording uploads", () => {
	const uploadTables = () => ({
		...tables(),
		meeting_recording_uploads: [
			{
				meeting_id: "m-b",
				tenant_id: "tenant-b",
				upload_id: "upload-b",
				object_key: "meetings/m-b/recording.mp4",
				size_bytes: 3,
				completed: 0,
			},
			{
				meeting_id: "m-keep",
				tenant_id: "tenant-keep",
				upload_id: "upload-keep",
				object_key: "meetings/m-keep/recording.mp4",
				size_bytes: 3,
				completed: 0,
			},
		],
	});
	const pendingUpload = (key: string) => ({
		key,
		parts: new Map<number, Uint8Array>([[1, new Uint8Array([1, 2, 3])]]),
	});
	const deps = (data: InMemoryTenantData, storage: InMemoryObjectStorage) => ({
		listTenantIdsDueForDeletion: async () => ["tenant-b"],
		tenantData: data,
		objectStorage: storage,
		userEmailVerifications: new InMemoryUserEmailVerificationRepository(),
		clock: new FixedClock("2027-03-28T00:00:00.000Z"),
	});

	it("aborts the unfinished uploads of a purged tenant and keeps the other tenants' uploads", async () => {
		const data = new InMemoryTenantData(uploadTables());
		const storage = new InMemoryObjectStorage();
		storage.multipartUploads.set(
			"upload-b",
			pendingUpload("meetings/m-b/recording.mp4"),
		);
		storage.multipartUploads.set(
			"upload-keep",
			pendingUpload("meetings/m-keep/recording.mp4"),
		);

		expect(await TenantDataPurge(deps(data, storage))).toEqual({
			purgedTenantIds: ["tenant-b"],
		});
		expect([...storage.multipartUploads.keys()]).toEqual(["upload-keep"]);
		expect(
			data.rowsOf("meeting_recording_uploads").map((row) => row.meeting_id),
		).toEqual(["m-keep"]);
	});

	it("keeps the rows of a tenant whose upload could not be aborted, and reports the failure", async () => {
		const data = new InMemoryTenantData(uploadTables());
		const storage = new FailingAbortObjectStorage();
		storage.multipartUploads.set(
			"upload-b",
			pendingUpload("meetings/m-b/recording.mp4"),
		);

		await expect(TenantDataPurge(deps(data, storage))).rejects.toThrow(
			"tenant data purge failed: 1 error(s)",
		);
		expect(data.rowsOf("users").map((row) => row.id)).toContain("u-b");
		expect(
			data.rowsOf("meeting_recording_uploads").map((row) => row.meeting_id),
		).toContain("m-b");
	});
});
