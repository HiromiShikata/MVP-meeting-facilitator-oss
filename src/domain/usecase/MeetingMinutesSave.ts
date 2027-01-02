import type { MeetingMinutesRevision } from "../entity/MeetingMinutesRevision";
import type {
	MeetingRecordRepository,
	Clock,
} from "./adapter-interface/repository";
export async function MeetingMinutesSave(
	deps: { meetingRecords: MeetingRecordRepository; clock: Clock },
	input: {
		meetingId: string;
		content: MeetingMinutesRevision["content"];
		state: MeetingMinutesRevision["state"];
		userId: string | null;
	},
) {
	const revisions = await deps.meetingRecords.listMinutesRevisions(
		input.meetingId,
	);
	const revision: MeetingMinutesRevision = {
		id: crypto.randomUUID(),
		meetingId: input.meetingId,
		version: (revisions.at(-1)?.version ?? 0) + 1,
		state: input.state,
		content: input.content,
		createdAt: deps.clock.nowIso(),
		createdByUserId: input.userId,
	};
	await deps.meetingRecords.addMinutesRevision(revision);
	return revision;
}
