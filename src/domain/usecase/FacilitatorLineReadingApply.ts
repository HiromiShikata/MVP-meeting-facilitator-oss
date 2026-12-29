import type { FacilitatorLine } from "../entity/MeetingFacilitator";
export function FacilitatorLineReadingApply(line: FacilitatorLine): string {
	return line.reading
		? line.text.split(line.reading.term).join(line.reading.yomi)
		: line.text;
}
