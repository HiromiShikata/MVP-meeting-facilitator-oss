import type { MeetingRepository } from "./adapter-interface/repository";
import type { MeetingBotFailureReason } from "../entity/MeetingBotFailureReason";
export class MeetingBotFailureRecord {
	constructor(
		private readonly deps: {
			meetings: Pick<MeetingRepository, "markFailed">;
		},
	) {}
	async run(
		meetingId: string,
		reason: MeetingBotFailureReason | null,
	): Promise<void> {
		await this.deps.meetings.markFailed(meetingId, reason);
	}
}
