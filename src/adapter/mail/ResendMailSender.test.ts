import { describe, expect, it } from "vitest";
import { ResendMailSender } from "./ResendMailSender";

const message = {
	to: "owner@example.com",
	subject: "確認コード",
	text: "確認コードは 123456 です。",
};

const recordingFetch = (status: number) => {
	const calls: { url: string; init: RequestInit | undefined }[] = [];
	const fetchStub = (async (
		url: string | URL | Request,
		init?: RequestInit,
	) => {
		calls.push({ url: String(url), init });
		return new Response("{}", { status });
	}) as typeof fetch;
	return { fetchStub, calls };
};

describe("ResendMailSender", () => {
	it("posts the message to the Resend emails endpoint with the bearer key and sender", async () => {
		const { fetchStub, calls } = recordingFetch(200);
		const sender = new ResendMailSender({
			fetch: fetchStub,
			apiKey: "re_test_key",
			fromAddress: "noreply@example.com",
		});
		await sender.send(message);
		expect(calls).toHaveLength(1);
		expect(calls[0]?.url).toBe("https://api.resend.com/emails");
		expect(calls[0]?.init?.method).toBe("POST");
		expect(calls[0]?.init?.headers).toEqual({
			authorization: "Bearer re_test_key",
			"content-type": "application/json",
		});
		expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({
			from: "noreply@example.com",
			to: "owner@example.com",
			subject: "確認コード",
			text: "確認コードは 123456 です。",
		});
	});

	it("resolves when Resend accepts the message", async () => {
		const { fetchStub } = recordingFetch(200);
		const sender = new ResendMailSender({
			fetch: fetchStub,
			apiKey: "re_test_key",
			fromAddress: "noreply@example.com",
		});
		await expect(sender.send(message)).resolves.toBeUndefined();
	});

	it("throws with the status and without the key when Resend refuses the message", async () => {
		const { fetchStub } = recordingFetch(422);
		const sender = new ResendMailSender({
			fetch: fetchStub,
			apiKey: "re_test_key",
			fromAddress: "noreply@example.com",
		});
		const failure = sender.send(message);
		await expect(failure).rejects.toThrow(
			"Resend mail sending failed with status 422",
		);
		await expect(failure).rejects.not.toThrow("re_test_key");
	});
});
