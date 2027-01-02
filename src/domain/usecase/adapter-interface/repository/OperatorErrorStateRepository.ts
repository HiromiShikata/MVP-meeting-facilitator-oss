import type { OperatorErrorDailyCount } from "../../../entity/OperatorErrorDailyCount";

export type OperatorErrorOccurrence = {
	kind: string;
	occurredAtIso: string;
	utcDate: string;
};

export interface OperatorErrorStateRepository {
	recordOccurrence(
		occurrence: OperatorErrorOccurrence,
	): Promise<{ isFirstOfKind: boolean }>;
	listCountsBefore(
		kind: string,
		utcDate: string,
	): Promise<OperatorErrorDailyCount[]>;
	subtractCount(kind: string, utcDate: string, count: number): Promise<void>;
	listKinds(): Promise<string[]>;
}
