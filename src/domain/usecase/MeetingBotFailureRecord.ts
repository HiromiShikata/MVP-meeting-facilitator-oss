import type { MeetingRepository } from "./adapter-interface/repository";
export class MeetingBotFailureRecord {
	constructor(
		private readonly deps: {
			meetings: Pick<MeetingRepository, "markFailed">;
		},
	) {}
	async run(meetingId: string): Promise<void> {
		await this.deps.meetings.markFailed(meetingId);
	}
}
