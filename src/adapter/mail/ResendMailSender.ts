import type { MailSender } from "../../domain/usecase/adapter-interface/MailSender";
export class ResendMailSender implements MailSender {
	constructor(
		private readonly options: {
			fetch: typeof fetch;
			apiKey: string;
			fromAddress: string;
		},
	) {}
	async send(message: { to: string; subject: string; text: string }) {
		const response = await this.options.fetch("https://api.resend.com/emails", {
			method: "POST",
			headers: {
				authorization: `Bearer ${this.options.apiKey}`,
				"content-type": "application/json",
			},
			body: JSON.stringify({
				from: this.options.fromAddress,
				to: message.to,
				subject: message.subject,
				text: message.text,
			}),
		});
		if (!response.ok)
			throw new Error(
				`Resend mail sending failed with status ${response.status}`,
			);
	}
}
