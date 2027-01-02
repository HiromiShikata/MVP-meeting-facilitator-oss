import { Hono, type Context } from "hono";
import { TenantIdentityProviderFind } from "../../../domain/usecase/TenantIdentityProviderFind";
import {
	TenantIdentityProviderSave,
	type TenantIdentityProviderSaveInput,
} from "../../../domain/usecase/TenantIdentityProviderSave";
import type { Clock } from "../../../domain/usecase/adapter-interface/repository";
import type { TenantIdentityProviderRepository } from "../../../domain/usecase/adapter-interface/repository/TenantIdentityProviderRepository";
import type { SecretCipher } from "../../../domain/usecase/adapter-interface/identityPorts";
import { errorResponse, readJson } from "./auth";

export type IdentityProviderRouteDeps = {
	identityProviders: TenantIdentityProviderRepository;
	secretCipher: SecretCipher;
	clock: Clock;
	requirePermission: (
		context: Context,
		permission: "manageIdentityProvider",
	) => Promise<
		| { ok: true; tenantId: string }
		| { ok: false; reason: "unauthenticated" | "forbidden" }
	>;
};

const str = (value: unknown) => (typeof value === "string" ? value : "");

export function createIdentityProviderRoutes(deps: IdentityProviderRouteDeps) {
	const routes = new Hono();

	const authorize = async (context: Context) => {
		const permitted = await deps.requirePermission(
			context,
			"manageIdentityProvider",
		);
		if (!permitted.ok)
			return permitted.reason === "unauthenticated"
				? errorResponse(context, "invalidCredentials", 401)
				: errorResponse(context, "permissionDenied", 403);
		return permitted.tenantId;
	};

	routes.get("/tenant/identity-provider", async (context) => {
		const tenantId = await authorize(context);
		if (typeof tenantId !== "string") return tenantId;
		const view = await TenantIdentityProviderFind(
			{ identityProviders: deps.identityProviders },
			{ tenantId },
		);
		if (view === null) return errorResponse(context, "notFound", 404);
		return context.json(view);
	});

	routes.put("/tenant/identity-provider", async (context) => {
		const tenantId = await authorize(context);
		if (typeof tenantId !== "string") return tenantId;
		const body = await readJson(context);
		const enabled = body.enabled === true;
		let input: TenantIdentityProviderSaveInput;
		if (body.protocol === "openIdConnect")
			input = {
				tenantId,
				protocol: "openIdConnect",
				enabled,
				issuer: str(body.issuer),
				clientId: str(body.clientId),
				clientSecret: str(body.clientSecret),
			};
		else if (body.protocol === "saml")
			input = {
				tenantId,
				protocol: "saml",
				enabled,
				entityId: str(body.entityId),
				ssoUrl: str(body.ssoUrl),
				certificatePem: str(body.certificatePem),
			};
		else return errorResponse(context, "invalidProtocol", 422);
		const result = await TenantIdentityProviderSave(
			{
				identityProviders: deps.identityProviders,
				secretCipher: deps.secretCipher,
				clock: deps.clock,
			},
			input,
		);
		if (!result.ok) return errorResponse(context, result.reason, 422);
		return context.json(result.identityProvider);
	});

	routes.delete("/tenant/identity-provider", async (context) => {
		const tenantId = await authorize(context);
		if (typeof tenantId !== "string") return tenantId;
		await deps.identityProviders.deleteByTenantId(tenantId);
		return context.body(null, 204);
	});

	return routes;
}
