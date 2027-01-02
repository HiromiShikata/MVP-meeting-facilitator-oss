import type {
	MeetingRecordRepository,
	MeetingRepository,
	ObjectStorage,
	TenantRepository,
} from "./adapter-interface/repository";
export class MeetingRetentionPurge {
	constructor(
		private readonly deps: {
			meetings: MeetingRepository;
			tenant?: Pick<TenantRepository, "findById">;
			tenants?: Pick<TenantRepository, "findById" | "list">;
			meetingRecords: MeetingRecordRepository;
			objectStorage: ObjectStorage;
		},
	) {}
	async run(now: Date): Promise<{ deletedMeetingIds: string[] }> {
		const deletedMeetingIds: string[] = [];
		const tenantIds = new Set(
			(await this.deps.meetings.listByTenant("")).map(
				(meeting) => meeting.tenantId,
			),
		);
		const tenants = this.deps.tenants?.list
			? await this.deps.tenants.list()
			: await Promise.all(
					[...tenantIds].map((tenantId) =>
						(this.deps.tenants ?? this.deps.tenant)?.findById?.(tenantId),
					),
				);
		for (const tenant of tenants) {
			if (!tenant) continue;
			if (!tenant.retentionDays) continue;
			const cutoff = now.getTime() - tenant.retentionDays * 86400000;
			for (const meeting of await this.deps.meetings.listByTenant(tenant.id)) {
				if (Date.parse(meeting.startsAt) >= cutoff) continue;
				const upload = await this.deps.meetingRecords.findRecordingUpload(
					meeting.id,
				);
				if (upload) {
					await this.deps.objectStorage.abortMultipartUpload(
						upload.objectKey,
						upload.uploadId,
					);
					await this.deps.meetingRecords.deleteRecordingUpload(meeting.id);
					await this.deps.objectStorage.delete(upload.objectKey);
				}
				const recording = await this.deps.meetingRecords.findRecording(
					meeting.id,
				);
				if (recording) {
					await this.deps.objectStorage.delete(recording.objectKey);
					if (recording.thumbnailKey)
						await this.deps.objectStorage.delete(recording.thumbnailKey);
					await this.deps.meetingRecords.deleteRecording(meeting.id);
				}
				await this.deps.meetingRecords.deleteTranscriptAndMinutes(meeting.id);
				deletedMeetingIds.push(meeting.id);
			}
		}
		return { deletedMeetingIds };
	}
}
