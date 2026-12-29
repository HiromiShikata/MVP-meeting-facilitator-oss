import type { Clock, ObjectStorage } from "./adapter-interface/repository";
import type { TenantDataRepository } from "./adapter-interface/repository/TenantDataRepository";
import type { UserEmailVerificationRepository } from "./adapter-interface/repository/UserEmailVerificationRepository";

export async function TenantDataPurge(deps: {
	listTenantIdsDueForDeletion: (nowIso: string) => Promise<string[]>;
	tenantData: TenantDataRepository;
	objectStorage: ObjectStorage;
	userEmailVerifications: UserEmailVerificationRepository;
	clock: Clock;
}): Promise<{ purgedTenantIds: string[] }> {
	const tenantIds = await deps.listTenantIdsDueForDeletion(deps.clock.nowIso());
	const purgedTenantIds: string[] = [];
	const failures: unknown[] = [];
	for (const tenantId of tenantIds) {
		try {
			const objectFailures: unknown[] = [];
			for (const upload of await deps.tenantData.listUnfinishedRecordingUploads(
				tenantId,
			)) {
				try {
					await deps.objectStorage.abortMultipartUpload(
						upload.objectKey,
						upload.uploadId,
					);
				} catch (error) {
					objectFailures.push(error);
				}
			}
			for (const key of await deps.tenantData.listObjectKeys(tenantId)) {
				try {
					await deps.objectStorage.delete(key);
				} catch (error) {
					objectFailures.push(error);
				}
			}
			if (objectFailures.length > 0) {
				failures.push(...objectFailures);
				continue;
			}
			const emails = await deps.tenantData.listUserEmails(tenantId);
			const heldByOtherTenants = new Set(
				await deps.tenantData.listUserEmailsOfOtherTenants(tenantId, emails),
			);
			await deps.userEmailVerifications.deleteByEmails(
				emails.filter((email) => !heldByOtherTenants.has(email)),
			);
			await deps.tenantData.deleteAllRows(tenantId);
			purgedTenantIds.push(tenantId);
		} catch (error) {
			failures.push(error);
		}
	}
	if (failures.length > 0)
		throw new AggregateError(
			failures,
			`tenant data purge failed: ${failures.length} error(s)`,
		);
	return { purgedTenantIds };
}
