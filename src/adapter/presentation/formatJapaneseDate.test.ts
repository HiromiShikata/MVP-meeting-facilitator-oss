import { describe, expect, it } from "vitest";
import {
	formatJapaneseDate,
	formatJapaneseDateTime,
} from "./formatJapaneseDate";

describe("formatJapaneseDate", () => {
	it.each([
		{ iso: "2026-12-01T00:00:00Z", expected: "2026年12月1日" },
		{ iso: "2026-12-31T14:59:59Z", expected: "2026年12月31日" },
		{ iso: "2027-03-31T15:00:00Z", expected: "2027年4月1日" },
	])("formats $iso in Asia/Tokyo as $expected", ({ iso, expected }) => {
		expect(formatJapaneseDate(iso)).toBe(expected);
	});

	it.each([
		{ iso: "2026-12-27T01:14:00Z", expected: "2026年12月27日 10:14" },
		{ iso: "2026-01-02T23:05:00Z", expected: "2026年1月3日 08:05" },
	])("formats date and time $iso as $expected", ({ iso, expected }) => {
		expect(formatJapaneseDateTime(iso)).toBe(expected);
	});
});
