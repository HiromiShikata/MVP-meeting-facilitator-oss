import type { Session } from "../../entity/Session";
import type { TenantIdentityProvider } from "../../entity/TenantIdentityProvider";
import type { TenantSignOnRequest } from "../../entity/TenantSignOnRequest";
import type { SessionRepository } from "../adapter-interface/repository";
import type { TenantIdentityProviderRepository } from "../adapter-interface/repository/TenantIdentityProviderRepository";
import type { TenantSignOnRequestRepository } from "../adapter-interface/repository/TenantSignOnRequestRepository";
import type { SecretCipher } from "../adapter-interface/identityPorts";
import type { UsedSamlAssertionRepository } from "../adapter-interface/repository/UsedSamlAssertionRepository";

export class InMemoryTenantIdentityProviderRepository
	implements TenantIdentityProviderRepository
{
	private readonly rows = new Map<string, TenantIdentityProvider>();

	async findByTenantId(tenantId: string) {
		return this.rows.get(tenantId) ?? null;
	}

	async save(identityProvider: TenantIdentityProvider) {
		this.rows.set(identityProvider.tenantId, identityProvider);
	}

	async deleteByTenantId(tenantId: string) {
		this.rows.delete(tenantId);
	}
}

export class InMemoryTenantSignOnRequestRepository
	implements TenantSignOnRequestRepository
{
	private readonly rows = new Map<string, TenantSignOnRequest>();

	async save(request: TenantSignOnRequest) {
		this.rows.set(request.stateHash, request);
	}

	async findByStateHash(stateHash: string) {
		return this.rows.get(stateHash) ?? null;
	}

	async markUsed(stateHash: string, usedAtIso: string) {
		const row = this.rows.get(stateHash);
		if (!row || row.usedAtIso !== null) return false;
		this.rows.set(stateHash, { ...row, usedAtIso });
		return true;
	}
}

const toHex = (value: string): string =>
	Array.from(new TextEncoder().encode(value), (byte) =>
		byte.toString(16).padStart(2, "0"),
	).join("");

const fromHex = (value: string): string | null => {
	if (!/^(?:[0-9a-f]{2})*$/.test(value)) return null;
	const bytes = new Uint8Array(value.length / 2);
	for (let index = 0; index < bytes.length; index += 1)
		bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
	return new TextDecoder().decode(bytes);
};

export class ReversibleFakeSecretCipher implements SecretCipher {
	async encrypt(plaintext: string, associatedData: string) {
		return `sealed:${toHex(JSON.stringify([associatedData, plaintext]))}`;
	}

	async decrypt(ciphertext: string, associatedData: string) {
		if (!ciphertext.startsWith("sealed:")) return null;
		const opened = fromHex(ciphertext.slice("sealed:".length));
		if (opened === null) return null;
		const [boundData, plaintext] = JSON.parse(opened) as [string, string];
		return boundData === associatedData ? plaintext : null;
	}
}

export class InMemoryIdentitySessionRepository implements SessionRepository {
	private readonly rows = new Map<string, Session>();

	async save(session: Session) {
		this.rows.set(session.tokenHash, session);
	}

	async findByTokenHash(tokenHash: string) {
		return this.rows.get(tokenHash) ?? null;
	}

	async deleteByTokenHash(tokenHash: string) {
		this.rows.delete(tokenHash);
	}

	async deleteOtherByUserId(userId: string, tokenHash: string) {
		for (const [key, session] of this.rows)
			if (session.userId === userId && key !== tokenHash) this.rows.delete(key);
	}
}

export class InMemoryUsedSamlAssertionRepository
	implements UsedSamlAssertionRepository
{
	private readonly rows = new Map<string, string>();

	async markUsed(input: {
		tenantId: string;
		assertionId: string;
		usedAtIso: string;
		notOnOrAfterIso: string;
	}) {
		const key = JSON.stringify([input.tenantId, input.assertionId]);
		if (this.rows.has(key)) return false;
		this.rows.set(key, input.usedAtIso);
		return true;
	}
}
