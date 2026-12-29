import type { Meeting } from "../entity/Meeting";
import type {
	MeetingRepository,
	MeetingRecordRepository,
	ObjectStorage,
} from "./adapter-interface/repository";
import type { MeetingBotStopper } from "./adapter-interface/MeetingBotStarter";
import { MeetingRecordsDelete } from "./MeetingRecordsDelete";
import { MEETING_BOT_LAUNCH_WINDOW_MS } from "../entity/MeetingBotLaunchWindow";
export class MeetingRecordsWithBotDelete {
	constructor(
		private readonly deps: {
			meetings: Pick<MeetingRepository, "markStoppedAndDeleted">;
			meetingRecords: MeetingRecordRepository;
			objectStorage: ObjectStorage;
			bots: MeetingBotStopper;
		},
	) {}
	async run(meeting: Meeting, now: Date): Promise<void> {
		const botMayBeRunning =
			meeting.status !== "notJoining" &&
			!(
				meeting.status === "scheduled" &&
				Date.parse(meeting.startsAt) >
					now.getTime() + MEETING_BOT_LAUNCH_WINDOW_MS
			) &&
			!(
				meeting.status === "scheduled" &&
				Date.parse(meeting.endsAt) <= now.getTime()
			);
		if (botMayBeRunning)
			await this.deps.meetings.markStoppedAndDeleted(meeting.id);
		await MeetingRecordsDelete(this.deps, meeting.id);
		if (botMayBeRunning) await this.deps.bots.stop(meeting.id);
	}
}
