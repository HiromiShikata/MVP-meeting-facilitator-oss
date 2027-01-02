export class SignInAuditRecordFailure extends Error {
	constructor(cause: unknown) {
		super("signInAuditRecordFailed", { cause });
		this.name = "SignInAuditRecordFailure";
	}

	getResponse(): Response {
		return Response.json(
			{ error: { code: "auditRecordFailed" } },
			{ status: 500 },
		);
	}
}
