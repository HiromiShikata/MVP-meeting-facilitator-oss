export interface HumanInterviewScheduler {
	listOpenSlots(): Promise<string[]>;
	reserve(input: {
		bookingId: string;
		startsAtIso: string;
	}): Promise<{ startsAtIso: string } | "taken">;
}
