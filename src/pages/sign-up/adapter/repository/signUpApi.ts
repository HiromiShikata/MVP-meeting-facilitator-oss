import type { SignUpPlan, SignUpTermsVersion } from "../../domain/SignUp";

export class SignUpApiError extends Error {
	readonly reason: string;
	readonly status: number;

	constructor(reason: string, status: number) {
		super(reason);
		this.name = "SignUpApiError";
		this.reason = reason;
		this.status = status;
	}
}

export type SignUpTenantInput = {
	userEmailVerificationId: string;
	email: string;
	companyName: string;
	slug: string;
	name: string;
	password: string;
	agreedTermsDocumentVersionIds: string[];
};

async function failureReason(response: Response): Promise<string> {
	const body: unknown = await response.json().catch(() => null);
	if (
		typeof body === "object" &&
		body !== null &&
		"error" in body &&
		typeof body.error === "object" &&
		body.error !== null &&
		"code" in body.error &&
		typeof body.error.code === "string"
	)
		return body.error.code;
	return `http${response.status}`;
}

async function requestJson<T>(
	path: string,
	init: RequestInit = {},
): Promise<T> {
	const response = await fetch(`/api${path}`, {
		...init,
		credentials: "include",
		headers: { "content-type": "application/json" },
	});
	if (!response.ok)
		throw new SignUpApiError(await failureReason(response), response.status);
	return (await response.json()) as T;
}

export async function sendSignUpEmailCode(email: string): Promise<void> {
	await requestJson<{ ok: true }>("/sign-up/email", {
		method: "POST",
		body: JSON.stringify({ email }),
	});
}

export async function verifySignUpEmailCode(input: {
	email: string;
	code: string;
}): Promise<string> {
	const body = await requestJson<{ userEmailVerificationId: string }>(
		"/sign-up/email/verify",
		{ method: "POST", body: JSON.stringify(input) },
	);
	return body.userEmailVerificationId;
}

export async function createSignUpTenant(
	input: SignUpTenantInput,
): Promise<string> {
	const body = await requestJson<{ tenantId: string }>("/sign-up/tenant", {
		method: "POST",
		body: JSON.stringify(input),
	});
	return body.tenantId;
}

export async function readSignUpTerms(): Promise<SignUpTermsVersion[]> {
	const body = await requestJson<{ versions: SignUpTermsVersion[] }>(
		"/terms/current",
	);
	return body.versions;
}

export async function readSignUpPlan(): Promise<SignUpPlan> {
	const body = await requestJson<{ plan: SignUpPlan }>("/plan");
	return body.plan;
}

export async function createBillingCheckout(planId: string): Promise<string> {
	const body = await requestJson<{ url: string }>("/billing/checkout", {
		method: "POST",
		body: JSON.stringify({ planId }),
	});
	return body.url;
}
