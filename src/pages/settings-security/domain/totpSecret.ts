export function totpSecretFromOtpAuthUri(otpAuthUri: string): string | null {
	if (!otpAuthUri.startsWith("otpauth://totp/")) return null;
	const secret = new URL(otpAuthUri).searchParams.get("secret");
	return secret ? secret : null;
}
