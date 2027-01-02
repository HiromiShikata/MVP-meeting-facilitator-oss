import { parseExternalHttpsUrl } from "../../domain/entity/ExternalHttpsUrl";
import type {
	OpenIdConnectGateway,
	OpenIdConnectMetadata,
} from "../../domain/usecase/adapter-interface/identityPorts";
import {
	verifyOpenIdConnectIdToken,
	type JsonWebKeySet,
} from "./OpenIdConnectIdToken";

export type FetchFunction = (
	input: string,
	init: RequestInit,
) => Promise<Response>;

export class OpenIdConnectProtocolError extends Error {
	constructor(
		readonly step: "discovery" | "tokenExchange" | "jwks",
		readonly status: number | null,
	) {
		super(`OpenID Connect ${step} failed`);
	}
}

const requireExternalHttpsUrl = (value: unknown): string => {
	if (typeof value !== "string")
		throw new OpenIdConnectProtocolError("discovery", null);
	const parsed = parseExternalHttpsUrl(value);
	if (!parsed.ok) throw new OpenIdConnectProtocolError("discovery", null);
	return parsed.url;
};

export function createOpenIdConnectGateway(
	fetchFunction: FetchFunction,
): OpenIdConnectGateway {
	const getJson = async (
		url: string,
		step: "discovery" | "jwks",
	): Promise<unknown> => {
		const response = await fetchFunction(url, {
			method: "GET",
			headers: { accept: "application/json" },
			redirect: "error",
		});
		if (!response.ok)
			throw new OpenIdConnectProtocolError(step, response.status);
		return response.json();
	};

	return {
		async discover(issuer): Promise<OpenIdConnectMetadata> {
			const document = (await getJson(
				`${issuer.replace(/\/+$/, "")}/.well-known/openid-configuration`,
				"discovery",
			)) as Record<string, unknown>;
			if (document.issuer !== issuer)
				throw new OpenIdConnectProtocolError("discovery", null);
			return {
				authorizationEndpoint: requireExternalHttpsUrl(
					document.authorization_endpoint,
				),
				tokenEndpoint: requireExternalHttpsUrl(document.token_endpoint),
				jwksUri: requireExternalHttpsUrl(document.jwks_uri),
			};
		},

		async exchangeCode(input) {
			const response = await fetchFunction(input.tokenEndpoint, {
				method: "POST",
				headers: {
					accept: "application/json",
					"content-type": "application/x-www-form-urlencoded",
				},
				body: new URLSearchParams({
					grant_type: "authorization_code",
					code: input.code,
					redirect_uri: input.redirectUri,
					client_id: input.clientId,
					client_secret: input.clientSecret,
					code_verifier: input.codeVerifier,
				}).toString(),
				redirect: "error",
			});
			if (!response.ok)
				throw new OpenIdConnectProtocolError("tokenExchange", response.status);
			const body = (await response.json()) as Record<string, unknown>;
			if (typeof body.id_token !== "string")
				throw new OpenIdConnectProtocolError("tokenExchange", response.status);
			return { idToken: body.id_token };
		},

		async verifyIdToken(input) {
			const jwks = (await getJson(input.jwksUri, "jwks")) as JsonWebKeySet;
			return verifyOpenIdConnectIdToken({
				idToken: input.idToken,
				jwks,
				issuer: input.issuer,
				clientId: input.clientId,
				nowSeconds: input.nowSeconds,
			});
		},
	};
}
