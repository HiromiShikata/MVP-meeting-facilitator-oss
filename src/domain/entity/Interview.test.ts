import { describe, expect, it } from "vitest";
import {
	type InterviewWindowState,
	interviewWindowState,
	isUtcInstant,
} from "./Interview";

const startsAtIso = "2027-01-19T10:00:00.000Z";

describe("interviewWindowState", () => {
	const rows: {
		name: string;
		nowIso: string;
		expected: InterviewWindowState;
	}[] = [
		{
			name: "just before the window opens 10 minutes before start",
			nowIso: "2027-01-19T09:49:59.999Z",
			expected: "beforeOpen",
		},
		{
			name: "at the moment the window opens",
			nowIso: "2027-01-19T09:50:00.000Z",
			expected: "open",
		},
		{
			name: "at the scheduled start",
			nowIso: "2027-01-19T10:00:00.000Z",
			expected: "open",
		},
		{
			name: "at 40 minutes after start, still open",
			nowIso: "2027-01-19T10:40:00.000Z",
			expected: "open",
		},
		{
			name: "one millisecond after 40 minutes, closed",
			nowIso: "2027-01-19T10:40:00.001Z",
			expected: "closed",
		},
	];
	it.each(rows)("$name", ({ nowIso, expected }) => {
		expect(interviewWindowState(startsAtIso, nowIso)).toBe(expected);
	});
});

describe("isUtcInstant", () => {
	const rows: { value: string; expected: boolean }[] = [
		{ value: "2027-01-19T10:00:00Z", expected: true },
		{ value: "2027-01-19T10:00:00.250Z", expected: true },
		{ value: "2027-01-19 10:00:00", expected: false },
		{ value: "2027-01-19T10:00:00+09:00", expected: false },
		{ value: "2027-02-30T10:00:00Z", expected: false },
		{ value: "not a time", expected: false },
	];
	it.each(rows)("accepts only UTC instants: $value", ({ value, expected }) => {
		expect(isUtcInstant(value)).toBe(expected);
	});
});
