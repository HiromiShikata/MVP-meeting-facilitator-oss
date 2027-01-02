import type { GoogleIdentityRepository } from "../../../domain/usecase/adapter-interface/repository";

export class GoogleOAuthIdentityRepository implements GoogleIdentityRepository {
	async exchangeCode(
		input: Parameters<GoogleIdentityRepository["exchangeCode"]>[0],
	) {
		const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
			method: "POST",
			headers: { "content-type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({
				code: input.code,
				client_id: input.clientId,
				client_secret: input.clientSecret,
				code_verifier: input.codeVerifier,
				grant_type: "authorization_code",
				redirect_uri: input.redirectUri,
			}).toString(),
		});
		if (!tokenResponse.ok) throw new Error("Google token exchange failed");
		const token = (await tokenResponse.json()) as { access_token?: string };
		if (!token.access_token) throw new Error("Google access token missing");
		const identityResponse = await fetch(
			"https://openidconnect.googleapis.com/v1/userinfo",
			{
				headers: { authorization: `Bearer ${token.access_token}` },
			},
		);
		if (!identityResponse.ok) throw new Error("Google identity lookup failed");
		const identity = (await identityResponse.json()) as {
			email?: string;
			email_verified?: boolean;
		};
		if (!identity.email) throw new Error("Google email missing");
		return {
			email: identity.email,
			emailVerified: identity.email_verified === true,
		};
	}
}
