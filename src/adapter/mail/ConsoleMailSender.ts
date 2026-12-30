import type { MailSender } from "../../domain/usecase/adapter-interface/MailSender";

export class ConsoleMailSender implements MailSender {
	async send(message: { to: string; subject: string; text: string }) {
		console.info(
			`mail not sent (MAIL_SENDER=console): to=${message.to} subject=${message.subject}`,
		);
	}
}
