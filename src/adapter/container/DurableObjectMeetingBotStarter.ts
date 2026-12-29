import type {
	MeetingBotStarter,
	MeetingBotStopper,
} from "../../domain/usecase/adapter-interface/MeetingBotStarter";
export class DurableObjectMeetingBotStarter
	implements MeetingBotStarter, MeetingBotStopper
{
	constructor(
		private readonly namespace: {
			idFromName(name: string): unknown;
			get(id: unknown): {
				fetch(input: string, init?: RequestInit): Promise<Response>;
			};
		},
	) {}
	async start(input: { meetingId: string; endsAt: string }): Promise<void> {
		const object = this.namespace.get(
			this.namespace.idFromName(input.meetingId),
		);
		const response = await object.fetch("https://meeting-bot/start", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(input),
		});
		if (!response.ok)
			throw new Error(`Meeting bot start failed: ${response.status}`);
	}
	async stop(meetingId: string): Promise<void> {
		const object = this.namespace.get(this.namespace.idFromName(meetingId));
		const response = await object.fetch("https://meeting-bot/stop", {
			method: "POST",
		});
		if (!response.ok)
			throw new Error(`Meeting bot stop failed: ${response.status}`);
	}
}
