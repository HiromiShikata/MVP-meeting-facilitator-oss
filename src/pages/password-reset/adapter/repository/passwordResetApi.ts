import { facilitatorApiClient } from "../../../../adapter/repository/http/facilitatorApiClient";

export const requestPasswordReset = (email: string) =>
	facilitatorApiClient<{ ok: true }>("/password-reset", {
		method: "POST",
		body: JSON.stringify({ email }),
	});

export const confirmPasswordReset = (input: {
	email: string;
	code: string;
	newPassword: string;
}) =>
	facilitatorApiClient<{ ok: true }>("/password-reset/confirm", {
		method: "POST",
		body: JSON.stringify(input),
	});
