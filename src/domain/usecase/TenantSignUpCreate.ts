import { PERMISSION_KEYS } from "../entity/Permission";
import type { UserEmailVerification } from "../entity/UserEmailVerification";
import type { Clock, TenantRepository } from "./adapter-interface/repository";
import type { TermsDocumentVersionRepository } from "./adapter-interface/repository/TermsDocumentVersionRepository";
import type { UserEmailVerificationRepository } from "./adapter-interface/repository/UserEmailVerificationRepository";
import type { TenantSignUpWriter } from "./adapter-interface/repository/TenantSignUpWriter";
import { TenantCreateInputCheck } from "./TenantCreateInputCheck";
import { TenantDefaultFacilitatorsBuild } from "./TenantDefaultFacilitatorsBuild";
import { TermsAgreementIdsMatch } from "./TermsAgreementIdsMatch";
import { TermsCurrentVersionsFind } from "./TermsCurrentVersionsFind";

type Undo = () => Promise<void>;

const MIN_PASSWORD_LENGTH = 8;

function isVerifiedAndUnsignedUp(
	verification: UserEmailVerification | null,
	userEmailVerificationId: string,
): verification is UserEmailVerification {
	return (
		verification !== null &&
		verification.id === userEmailVerificationId &&
		verification.usedAtIso !== null &&
		verification.signedUpAtIso === null &&
		Date.parse(verification.usedAtIso) < Date.parse(verification.expiresAtIso)
	);
}

async function rollback(undo: Undo[], error: unknown): Promise<never> {
	const failures: unknown[] = [];
	for (const step of undo.reverse()) {
		try {
			await step();
		} catch (failure) {
			failures.push(failure);
		}
	}
	if (failures.length > 0)
		throw new AggregateError(
			[error, ...failures],
			"tenant sign-up rollback failed",
		);
	throw error;
}

export async function TenantSignUpCreate(
	deps: {
		verifications: UserEmailVerificationRepository;
		tenants: TenantRepository;
		termsDocumentVersions: TermsDocumentVersionRepository;
		signUpWriter: TenantSignUpWriter;
		contracts: { start: (tenantId: string) => Promise<void> };
		clock: Clock;
		newTenantId: () => string;
		newUserId: () => string;
		hashPassword: (password: string) => Promise<string>;
	},
	input: {
		userEmailVerificationId: string;
		email: string;
		companyName: string;
		slug: string;
		name: string;
		password: string;
		agreedTermsDocumentVersionIds: string[];
	},
) {
	const nowIso = deps.clock.nowIso();
	const verification = await deps.verifications.findLatestByEmail(input.email);
	if (!isVerifiedAndUnsignedUp(verification, input.userEmailVerificationId))
		return { ok: false as const, reason: "emailNotVerified" as const };
	if (input.password.length < MIN_PASSWORD_LENGTH)
		return { ok: false as const, reason: "passwordTooShort" as const };
	const inputCheck = await TenantCreateInputCheck(deps.tenants, input);
	if (!inputCheck.ok) return inputCheck;
	const currentVersions = await TermsCurrentVersionsFind(
		deps.termsDocumentVersions,
		nowIso,
	);
	if (
		!currentVersions ||
		!TermsAgreementIdsMatch(
			currentVersions,
			input.agreedTermsDocumentVersionIds,
		)
	)
		return { ok: false as const, reason: "termsNotAgreed" as const };
	const passwordHash = await deps.hashPassword(input.password);
	const tenantId = deps.newTenantId();
	const userId = deps.newUserId();
	const roleId = `role-owner-${tenantId}`;
	const organizationId = `organization-root-${tenantId}`;
	const undo: Undo[] = [];
	try {
		await deps.verifications.save({
			...verification,
			signedUpAtIso: nowIso,
		});
		undo.push(() => deps.verifications.save(verification));

		await deps.signUpWriter.write({
			tenant: {
				id: tenantId,
				slug: input.slug,
				companyName: input.companyName,
				mailDomain: input.email.split("@")[1]?.toLowerCase() ?? null,
				retentionDays: null,
				status: "active",
			},
			organization: {
				id: organizationId,
				tenantId,
				name: input.companyName,
				parentId: null,
			},
			facilitators: TenantDefaultFacilitatorsBuild({
				tenantId,
				slug: input.slug,
				companyName: input.companyName,
				neutral: true,
			}),
			ownerRole: {
				id: roleId,
				tenantId,
				name: "Owner",
				fixed: "owner",
				permissions: [...PERMISSION_KEYS],
			},
			user: {
				id: userId,
				tenantId,
				name: input.name,
				email: input.email,
				organizationId: null,
				status: "active",
				passwordHash,
			},
			userRoleGrant: {
				userId,
				roleId,
				viewableOrganizationIds: [organizationId],
				includeChildren: true,
			},
			agreements: currentVersions.map((version) => ({
				userId,
				termsDocumentVersionId: version.id,
				agreedAtIso: nowIso,
			})),
		});
		undo.push(() => deps.signUpWriter.remove(tenantId, userId));

		await deps.contracts.start(tenantId);
	} catch (error) {
		await rollback(undo, error);
	}
	return { ok: true as const, tenantId };
}
