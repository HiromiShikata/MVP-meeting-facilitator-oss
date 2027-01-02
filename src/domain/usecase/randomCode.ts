const digits = "0123456789";
const backupAlphabet = "ABCDEFGHJKMNPQRSTVWXYZ23456789";

function randomIndex(alphabetLength: number): number {
	const limit = 256 - (256 % alphabetLength);
	for (;;) {
		const [value] = crypto.getRandomValues(new Uint8Array(1));
		if (value < limit) return value % alphabetLength;
	}
}

export function randomDigits(length: number): string {
	return Array.from({ length }, () => digits[randomIndex(digits.length)]).join(
		"",
	);
}

export function randomBackupCode(): string {
	return Array.from(
		{ length: 10 },
		() => backupAlphabet[randomIndex(backupAlphabet.length)],
	).join("");
}

export function randomBytes(length: number): Uint8Array {
	return crypto.getRandomValues(new Uint8Array(length));
}
