import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { TenantIdentityProvider } from "../../../domain/entity/TenantIdentityProvider";
import type { TenantSignOnRequest } from "../../../domain/entity/TenantSignOnRequest";
import { D1TenantIdentityProviderRepository } from "./D1TenantIdentityProviderRepository";
import { D1TenantSignOnRequestRepository } from "./D1TenantSignOnRequestRepository";
import { D1UsedSamlAssertionRepository } from "./D1UsedSamlAssertionRepository";
import type {
	D1RepositoryDatabase,
	D1RepositoryStatement,
} from "./D1RepositoryDatabase";

class SqliteD1Database implements D1RepositoryDatabase {
	constructor(private readonly database: DatabaseSync) {}

	prepare(query: string): D1RepositoryStatement {
		const statement = this.database.prepare(query);
		let values: unknown[] = [];
		const bound: D1RepositoryStatement = {
			bind: (...args: unknown[]) => {
				values = args;
				return bound;
			},
			all: async <T = Record<string, unknown>>() => ({
				results: statement.all(...values) as T[],
			}),
			first: async <T = Record<string, unknown>>() =>
				(statement.get(...values) as T | undefined) ?? null,
			run: async () => statement.run(...values),
		};
		return bound;
	}
}

const createDatabase = () => {
	const database = new DatabaseSync(":memory:");
	for (const migration of readdirSync(resolve(process.cwd(), "migrations"))
		.filter((file) => file.endsWith(".sql"))
		.sort())
		database.exec(
			readFileSync(resolve(process.cwd(), "migrations", migration), "utf8"),
		);
	return { database, db: new SqliteD1Database(database) };
};

const oidcProvider: TenantIdentityProvider = {
	tenantId: "tenant-a",
	enabled: true,
	updatedAtIso: "2026-12-28T00:00:00.000Z",
	provider: {
		protocol: "openIdConnect",
		issuer: "https://idp.example.com",
		clientId: "client-1",
		encryptedClientSecret: "sealed:secret",
	},
};

const samlProvider: TenantIdentityProvider = {
	tenantId: "tenant-a",
	enabled: false,
	updatedAtIso: "2026-12-28T01:00:00.000Z",
	provider: {
		protocol: "saml",
		entityId: "https://idp.example.com/saml",
		ssoUrl: "https://idp.example.com/sso",
		certificatePem:
			"-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----",
	},
};

const oidcRequest: TenantSignOnRequest = {
	stateHash: "h:state-1",
	tenantId: "tenant-a",
	nonceHash: "h:nonce-1",
	encryptedPkceVerifier: "sealed:verifier",
	expiresAtIso: "2026-12-28T00:10:00.000Z",
	usedAtIso: null,
};

const samlRequest: TenantSignOnRequest = {
	protocol: "saml",
	stateHash: "h:state-2",
	tenantId: "tenant-a",
	encryptedRequestId: "sealed:request-id",
	expiresAtIso: "2026-12-28T00:10:00.000Z",
	usedAtIso: null,
};

describe("D1 tenant identity repositories", () => {
	it("round-trips an OpenID Connect and a SAML provider, replacing the stored protocol", async () => {
		const { database, db } = createDatabase();
		try {
			const repository = new D1TenantIdentityProviderRepository(db);
			await expect(repository.findByTenantId("tenant-a")).resolves.toBeNull();
			await repository.save(oidcProvider);
			await expect(repository.findByTenantId("tenant-a")).resolves.toEqual(
				oidcProvider,
			);
			await repository.save(samlProvider);
			await expect(repository.findByTenantId("tenant-a")).resolves.toEqual(
				samlProvider,
			);
			await repository.deleteByTenantId("tenant-a");
			await expect(repository.findByTenantId("tenant-a")).resolves.toBeNull();
		} finally {
			database.close();
		}
	});

	it("rejects a provider row whose protocol columns do not match", () => {
		const { database } = createDatabase();
		try {
			expect(() =>
				database.exec(
					"INSERT INTO tenant_identity_providers (tenant_id, protocol, enabled, updated_at_iso, saml_entity_id) VALUES ('t', 'saml', 1, 'x', 'e')",
				),
			).toThrow();
		} finally {
			database.close();
		}
	});

	it("round-trips both kinds of sign-on request and marks each one used once", async () => {
		const { database, db } = createDatabase();
		try {
			const repository = new D1TenantSignOnRequestRepository(db);
			await repository.save(oidcRequest);
			await repository.save(samlRequest);
			await expect(repository.findByStateHash("h:state-1")).resolves.toEqual(
				oidcRequest,
			);
			await expect(repository.findByStateHash("h:state-2")).resolves.toEqual(
				samlRequest,
			);
			await expect(
				repository.markUsed("h:state-2", "2026-12-28T00:01:00.000Z"),
			).resolves.toBe(true);
			await expect(
				repository.markUsed("h:state-2", "2026-12-28T00:02:00.000Z"),
			).resolves.toBe(false);
			await expect(
				repository.markUsed("h:missing", "2026-12-28T00:02:00.000Z"),
			).resolves.toBe(false);
			await expect(repository.findByStateHash("h:state-2")).resolves.toEqual({
				...samlRequest,
				usedAtIso: "2026-12-28T00:01:00.000Z",
			});
		} finally {
			database.close();
		}
	});

	it("accepts each SAML assertion ID once per tenant", async () => {
		const { database, db } = createDatabase();
		try {
			const repository = new D1UsedSamlAssertionRepository(db);
			const input = {
				tenantId: "tenant-a",
				assertionId: "assertion-1",
				usedAtIso: "2026-12-28T00:01:00.000Z",
				notOnOrAfterIso: "2026-12-28T00:05:00.000Z",
			};
			await expect(repository.markUsed(input)).resolves.toBe(true);
			await expect(repository.markUsed(input)).resolves.toBe(false);
			await expect(
				repository.markUsed({ ...input, tenantId: "tenant-b" }),
			).resolves.toBe(true);
		} finally {
			database.close();
		}
	});
});
