export interface MailSender {
	send(message: { to: string; subject: string; text: string }): Promise<void>;
}
