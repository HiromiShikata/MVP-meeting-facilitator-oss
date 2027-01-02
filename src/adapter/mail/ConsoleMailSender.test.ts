import { afterEach, describe, expect, it, vi } from "vitest";
import { ConsoleMailSender } from "./ConsoleMailSender";

afterEach(() => {
	vi.restoreAllMocks();
});

describe("ConsoleMailSender", () => {
	it("resolves without sending and records the recipient and subject", async () => {
		const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
		await expect(
			new ConsoleMailSender().send({
				to: "owner@example.com",
				subject: "確認コード",
				text: "確認コードは 123456 です。",
			}),
		).resolves.toBeUndefined();
		expect(info.mock.calls).toEqual([
			[
				"mail not sent (MAIL_SENDER=console): to=owner@example.com subject=確認コード",
			],
		]);
	});
});
