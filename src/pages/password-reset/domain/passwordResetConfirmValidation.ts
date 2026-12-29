export const PASSWORD_MIN_LENGTH = 8;

export type PasswordResetConfirmError = "passwordTooShort" | "passwordMismatch";

export function passwordResetConfirmError(input: {
	newPassword: string;
	confirmation: string;
}): PasswordResetConfirmError | null {
	if (input.newPassword.length < PASSWORD_MIN_LENGTH) return "passwordTooShort";
	if (input.newPassword !== input.confirmation) return "passwordMismatch";
	return null;
}
