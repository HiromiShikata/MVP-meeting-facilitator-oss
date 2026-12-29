export interface MeetingBotStarter {
	start(input: { meetingId: string; endsAt: string }): Promise<void>;
}
export interface MeetingBotStopper {
	stop(meetingId: string): Promise<void>;
}
