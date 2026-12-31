import { describe, expect, it } from "vitest";
import { ScheduledDailyWork } from "./ScheduledDailyWork";

describe("ScheduledDailyWork", () => {
	it("runs every part, reports each failed part by name, and runs the summary last", async () => {
		const events: string[] = [];
		const failure = new Error("boom");
		await expect(
			ScheduledDailyWork({
				parts: [
					{
						name: "first",
						run: async () => {
							events.push("first");
							throw failure;
						},
					},
					{
						name: "second",
						run: async () => {
							events.push("second");
						},
					},
					{
						name: "third",
						run: async () => {
							events.push("third");
							throw new Error("again");
						},
					},
				],
				reportPartFailure: async (partName) => {
					events.push(`report ${partName}`);
				},
				summary: async () => {
					events.push("summary");
				},
			}),
		).rejects.toBeInstanceOf(AggregateError);
		expect(events).toEqual([
			"first",
			"report first",
			"second",
			"third",
			"report third",
			"summary",
		]);
	});

	it("still runs the summary when a part and the report of it fail", async () => {
		const events: string[] = [];
		const error = await ScheduledDailyWork({
			parts: [
				{
					name: "only",
					run: async () => {
						throw new Error("part");
					},
				},
			],
			reportPartFailure: async () => {
				throw new Error("mail");
			},
			summary: async () => {
				events.push("summary");
			},
		}).catch((caught: unknown) => caught);
		expect(events).toEqual(["summary"]);
		expect(error).toBeInstanceOf(AggregateError);
		expect(
			(error as AggregateError).errors.map((item: Error) => item.message),
		).toEqual(["part", "mail"]);
	});

	it("rethrows the raw error when only one part fails", async () => {
		const failure = new Error("purge");
		const reported: string[] = [];
		await expect(
			ScheduledDailyWork({
				parts: [
					{
						name: "purge",
						run: async () => {
							throw failure;
						},
					},
				],
				reportPartFailure: async (partName) => {
					reported.push(partName);
				},
				summary: async () => {},
			}),
		).rejects.toBe(failure);
		expect(reported).toEqual(["purge"]);
	});

	it("rethrows the raw error when only the summary fails", async () => {
		const failure = new Error("summary");
		await expect(
			ScheduledDailyWork({
				parts: [],
				reportPartFailure: async () => {},
				summary: async () => {
					throw failure;
				},
			}),
		).rejects.toBe(failure);
	});

	it("resolves when every part and the summary succeed", async () => {
		const events: string[] = [];
		await ScheduledDailyWork({
			parts: [{ name: "only", run: async () => events.push("only") }],
			reportPartFailure: async () => {
				events.push("report");
			},
			summary: async () => {
				events.push("summary");
			},
		});
		expect(events).toEqual(["only", "summary"]);
	});
});
