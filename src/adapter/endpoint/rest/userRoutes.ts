import { Hono } from "hono";
import { UserInvite } from "../../../domain/usecase/UserInvite";
import { UserCsvImport } from "../../../domain/usecase/UserCsvImport";
import {
	listDescendantOrganizationIds,
	type OrganizationTreeNode,
} from "../../../domain/entity/Organization";
import { hasRootOrganizationFullReach } from "../../../domain/usecase/RootOrganizationFullReach";
import { UserRoleGrantReplace } from "../../../domain/usecase/UserRoleGrantReplace";
import { parseUserCsv } from "../../../domain/entity/UserCsvRow";
import { errorResponse, publicUser, readJson } from "./auth";
import {
	authorizeGrantWrite,
	grantActorOf,
	type AuthenticatedCurrent,
} from "./grantAuthorization";
import type { FacilitatorDeps } from "./restTypes";

type UserWithOrganizationIds = { organizationIds?: string[] };
type GrantWithOrganizations = {
	organizations?: { organizationId: string; includeChildren: boolean }[];
};

export function createUserRoutes(
	deps: FacilitatorDeps,
	auth: ReturnType<typeof import("./auth").createAuth>,
) {
	const routes = new Hono();
	const currentUser = async (context: Parameters<typeof auth.requireAuth>[0]) =>
		auth.requireAuth(context);
	const canManage = async (
		current: Awaited<ReturnType<typeof auth.authenticate>>,
	) => auth.permitted(current, "inviteAndManageUsers");
	const isFixedRoleReference = (value: string) =>
		/^(?:role-)?(?:owner|super-admin|superAdmin)$/i.test(value);
	const unknownRoleReason = (roleId: string) =>
		isFixedRoleReference(roleId) ? "forbidden" : "invalidReference";
	const grantRefusalResponse = (
		context: Parameters<typeof errorResponse>[0],
		reason: string,
	) =>
		reason === "lastOwner"
			? errorResponse(context, "lastOwner", 409)
			: errorResponse(context, "forbidden", 403);
	const grantWriteRefusal = async (
		current: AuthenticatedCurrent,
		targetUserId: string | null,
		nextRoleIds: readonly string[],
	) => {
		const authorization = await authorizeGrantWrite(
			deps,
			await grantActorOf(deps, auth, current),
			{ tenantId: current.tenant.id, targetUserId, nextRoleIds },
		);
		return authorization.ok ? null : authorization.reason;
	};
	const grantView = async (userId: string) =>
		(await deps.grants.listByUser(userId)).map((grant) => ({
			roleId: grant.roleId,
			organizations: (
				grant.viewableOrganizationIds ??
				(grant as GrantWithOrganizations).organizations?.map(
					(organization) => organization.organizationId,
				) ??
				[]
			).map((organizationId) => ({
				organizationId,
				includeChildren:
					grant.includeChildren ??
					(grant as GrantWithOrganizations).organizations?.find(
						(organization) => organization.organizationId === organizationId,
					)?.includeChildren ??
					false,
			})),
		}));
	const userOrganizationIds = (
		user: UserWithOrganizationIds & { organizationId?: string | null },
	) =>
		[user.organizationId, ...(user.organizationIds ?? [])].filter(
			(id): id is string => Boolean(id),
		);
	const managedOrganizationIds = (current: AuthenticatedCurrent) =>
		auth.permittedOrganizationIds(current, "inviteAndManageUsers");
	const userIsManaged = async (
		current: AuthenticatedCurrent,
		user: UserWithOrganizationIds & { organizationId?: string | null },
	) => {
		const managed = await managedOrganizationIds(current);
		return (
			managed === null ||
			userOrganizationIds(user).some((id) => managed.includes(id))
		);
	};
	const userHasTenantWideManagement = async (
		userId: string,
		tenantId: string,
	) => {
		const roles = await deps.roles.listByTenant(tenantId);
		const organizations = await deps.organizations.listByTenant(tenantId);
		const grants = await deps.grants.listByUser(userId);
		if (
			grants.some((grant) =>
				roles.some(
					(role) =>
						role.id === grant.roleId &&
						(role.fixed === "owner" || role.fixed === "superAdmin"),
				),
			)
		)
			return true;
		const managementGrants = grants.filter((grant) =>
			roles.some(
				(role) =>
					role.id === grant.roleId &&
					(role.permissions.includes("inviteAndManageUsers") ||
						role.permissions.includes("manageOrganizationsAndUsers")),
			),
		);
		return hasRootOrganizationFullReach(managementGrants, organizations);
	};
	const grantOrganizationIds = (grant: { viewableOrganizationIds: string[] }) =>
		grant.viewableOrganizationIds;
	const grantReachesUnmanagedChild = (
		grant: { viewableOrganizationIds: string[]; includeChildren: boolean },
		organizations: OrganizationTreeNode[],
		managed: string[],
	) =>
		grant.includeChildren &&
		grant.viewableOrganizationIds.some((id) =>
			listDescendantOrganizationIds(organizations, id).some(
				(childId) => !managed.includes(childId),
			),
		);
	const grantsRespectScope = (
		existing: {
			roleId: string;
			viewableOrganizationIds: string[];
			includeChildren: boolean;
		}[],
		next: {
			roleId: string;
			viewableOrganizationIds: string[];
			includeChildren: boolean;
		}[],
		managed: string[] | null,
		organizations: OrganizationTreeNode[],
	) => {
		if (managed === null) return true;
		if (
			next.some(
				(grant) =>
					grantOrganizationIds(grant).some((id) => !managed.includes(id)) ||
					grantReachesUnmanagedChild(grant, organizations, managed),
			)
		)
			return false;
		return existing
			.filter(
				(grant) =>
					grantOrganizationIds(grant).some((id) => !managed.includes(id)) ||
					grantOrganizationIds(grant).length === 0,
			)
			.every((grant) =>
				next.some(
					(candidate) =>
						candidate.roleId === grant.roleId &&
						candidate.includeChildren === grant.includeChildren &&
						candidate.viewableOrganizationIds.length ===
							grant.viewableOrganizationIds.length &&
						candidate.viewableOrganizationIds.every((id) =>
							grant.viewableOrganizationIds.includes(id),
						),
				),
			);
	};
	const detail = async (userId: string, tenantId: string) => {
		const user = await deps.users.findById(userId);
		if (!user || user.tenantId !== tenantId) return null;
		const organizations = await deps.organizations.listByTenant(tenantId);
		const grants = await grantView(user.id);
		const roles = await deps.roles.listByTenant(tenantId);
		const rolePriority = (roleId: string) => {
			const fixed = roles.find((role) => role.id === roleId)?.fixed;
			return fixed === "owner" ? 0 : fixed === "superAdmin" ? 1 : 2;
		};
		grants.sort(
			(left, right) => rolePriority(left.roleId) - rolePriority(right.roleId),
		);
		const organizationIds = [
			user.organizationId,
			...((user as UserWithOrganizationIds).organizationIds ?? []),
		].filter((id): id is string => Boolean(id));
		return {
			id: user.id,
			tenantId: user.tenantId,
			name: user.name,
			email: user.email,
			organizationId: user.organizationId,
			organizationIds,
			status: user.status,
			grants: grants.map((grant) => ({
				...grant,
				includeChildren: grant.organizations[0]?.includeChildren ?? false,
				roleName: roles.find((role) => role.id === grant.roleId)?.name ?? "—",
				organizationName:
					grant.organizations.length === 0
						? "全テナント"
						: (organizations.find(
								(organization) =>
									organization.id === grant.organizations[0]?.organizationId,
							)?.name ?? "—"),
			})),
			organizations: organizations
				.filter((organization) => organizationIds.includes(organization.id))
				.map((organization) => ({
					id: organization.id,
					name: organization.name,
				})),
			roleNames: await roleNames(user.id, tenantId),
		};
	};
	const roleNames = async (userId: string, tenantId: string) => {
		const grants = await deps.grants.listByUser(userId);
		const roles = await deps.roles.listByTenant(tenantId);
		return grants
			.map((grant) => roles.find((role) => role.id === grant.roleId)?.name)
			.filter((name): name is string => Boolean(name));
	};
	routes.get("/", async (context) => {
		const current = await currentUser(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		if (!(await canManage(current))) return errorResponse(context, "forbidden");
		const query = context.req.query();
		const all = await deps.users.listByTenant(current.tenant.id);
		const organizations = await deps.organizations.listByTenant(
			current.tenant.id,
		);
		const managed = await managedOrganizationIds(current);
		const filtered = (
			await Promise.all(
				all.map(async (user) => ({
					user,
					visible:
						managed === null ||
						(userOrganizationIds(user).some((id) => managed.includes(id)) &&
							!(await userHasTenantWideManagement(user.id, current.tenant.id))),
				})),
			)
		)
			.filter(({ visible }) => visible)
			.map(({ user }) => user)
			.filter(
				(user) =>
					(!query.q ||
						user.name.includes(query.q) ||
						user.email.includes(query.q)) &&
					((!query.organization && !query.organizationId) ||
						organizations.find(
							(organization) => organization.id === user.organizationId,
						)?.name === query.organization ||
						user.organizationId === query.organizationId),
			);
		if (
			query.organizationId &&
			managed !== null &&
			!managed.includes(query.organizationId)
		)
			return context.json({ total: 0, users: [] });
		const limit = Math.max(0, Number(query.limit ?? 50) || 50);
		const offset = Math.max(0, Number(query.offset ?? 0) || 0);
		return context.json({
			total: filtered.length,
			users: await Promise.all(
				filtered.slice(offset, offset + limit).map(async (user) => ({
					...publicUser(user),
					organizationIds: user.organizationId ? [user.organizationId] : [],
					organizations: organizations
						.filter((organization) => organization.id === user.organizationId)
						.map((organization) => ({
							id: organization.id,
							name: organization.name,
						})),
					roleNames: await roleNames(user.id, current.tenant.id),
				})),
			),
		});
	});
	routes.get("/:id", async (context) => {
		const current = await currentUser(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		if (!(await canManage(current))) return errorResponse(context, "forbidden");
		const target = await deps.users.findById(context.req.param("id"));
		if (
			!target ||
			target.tenantId !== current.tenant.id ||
			!(await userIsManaged(current, target))
		)
			return errorResponse(context, "notFound", 404);
		const user = await detail(target.id, current.tenant.id);
		if (!user) return errorResponse(context, "notFound", 404);
		return context.json({ user });
	});
	routes.post("/", async (context) => {
		const current = await currentUser(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		if (!(await canManage(current))) return errorResponse(context, "forbidden");
		const body = await readJson(context);
		const organizationIds = Array.isArray(body.organizationIds)
			? body.organizationIds.map(String)
			: typeof body.organizationId === "string"
				? [body.organizationId]
				: [];
		const grants = Array.isArray(body.grants) ? body.grants : [];
		const roles = await deps.roles.listByTenant(current.tenant.id);
		const requestedRoleIds = [
			...grants.map((grant) =>
				String((grant as Record<string, unknown>).roleId),
			),
			...(Array.isArray(body.roleIds) ? body.roleIds.map(String) : []),
		];
		for (const roleId of requestedRoleIds)
			if (!roles.some((role) => role.id === roleId)) {
				const reason = unknownRoleReason(roleId);
				return errorResponse(
					context,
					reason,
					reason === "forbidden" ? 403 : 422,
				);
			}
		const refusal = await grantWriteRefusal(current, null, requestedRoleIds);
		if (refusal) return grantRefusalResponse(context, refusal);
		const organizations = await deps.organizations.listByTenant(
			current.tenant.id,
		);
		const managed = await managedOrganizationIds(current);
		if (managed !== null && organizationIds.some((id) => !managed.includes(id)))
			return errorResponse(context, "forbidden");
		if (
			managed !== null &&
			grants.some((grant) => {
				const organizationValues = Array.isArray(
					(grant as Record<string, unknown>).organizations,
				)
					? ((grant as Record<string, unknown>).organizations as Record<
							string,
							unknown
						>[])
					: [];
				return grantReachesUnmanagedChild(
					{
						viewableOrganizationIds: organizationValues.map((organization) =>
							String(organization.organizationId),
						),
						includeChildren: Boolean(organizationValues[0]?.includeChildren),
					},
					organizations,
					managed,
				);
			})
		)
			return errorResponse(context, "forbidden");
		if (
			organizationIds.some(
				(id) => !organizations.some((organization) => organization.id === id),
			) ||
			grants.some(
				(grant) =>
					Array.isArray((grant as Record<string, unknown>).organizations) &&
					(
						(grant as Record<string, unknown>).organizations as Record<
							string,
							unknown
						>[]
					).some(
						(organization) =>
							managed !== null &&
							!managed.includes(String(organization.organizationId)),
					),
			) ||
			grants.some(
				(grant) =>
					typeof grant !== "object" ||
					!roles.some(
						(role) => role.id === (grant as Record<string, unknown>).roleId,
					),
			)
		)
			return errorResponse(context, "invalidReference", 422);
		const roleIds = [
			...new Set([
				...grants.map((grant) =>
					String((grant as Record<string, unknown>).roleId),
				),
				...(Array.isArray(body.roleIds) ? body.roleIds.map(String) : []),
			]),
		];
		const result = await UserInvite(
			{
				users: deps.users,
				invitations: deps.invitations,
				organizations: deps.organizations,
				clock: deps.clock,
				newInvitationToken: deps.newInvitationToken,
				hashToken: deps.hashToken,
			},
			{
				tenantId: current.tenant.id,
				email: String(body.email ?? ""),
				name: String(body.name ?? ""),
				organizationId: organizationIds[0] ?? null,
				roleIds,
				expiresInHours: Number(body.expiresInHours ?? 24),
			},
		);
		if (!result.ok)
			return errorResponse(
				context,
				result.reason === "emailAlreadyRegistered"
					? "emailTaken"
					: result.reason,
			);
		if (grants.length)
			await UserRoleGrantReplace(
				{ users: deps.users, roles: deps.roles, grants: deps.grants },
				{
					tenantId: current.tenant.id,
					userId:
						(
							await deps.users.findByTenantAndEmail(
								current.tenant.id,
								String(body.email),
							)
						)?.id ?? "",
					grants: grants.map((grant) => {
						const value = grant as Record<string, unknown>;
						const organizationValues = Array.isArray(value.organizations)
							? (value.organizations as Record<string, unknown>[])
							: [];
						return {
							roleId: String(value.roleId),
							viewableOrganizationIds: organizationValues.map((organization) =>
								String(organization.organizationId),
							),
							includeChildren: Boolean(organizationValues[0]?.includeChildren),
						};
					}),
				},
			);
		return context.json(
			{ ...result, invitationPath: `/invitations/${result.invitationToken}` },
			201,
		);
	});
	routes.put("/:id/status", async (context) => {
		const current = await currentUser(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		if (!(await canManage(current))) return errorResponse(context, "forbidden");
		const user = await deps.users.findById(context.req.param("id"));
		if (!user || user.tenantId !== current.tenant.id)
			return errorResponse(context, "notFound", 404);
		if (!(await userIsManaged(current, user)))
			return errorResponse(context, "notFound", 404);
		const body = await readJson(context);
		if (body.status !== "active" && body.status !== "suspended")
			return errorResponse(context, "invalidStatus", 422);
		const statusResult = await (
			await import("../../../domain/usecase/UserStatusUpdate")
		).UserStatusUpdate(
			{ users: deps.users, roles: deps.roles, grants: deps.grants },
			{
				userId: user.id,
				status: body.status as "active" | "suspended",
				actorUserId: current.user.id,
			},
		);
		if (!statusResult.ok)
			return errorResponse(context, statusResult.reason, 409);
		user.status = body.status;
		await deps.users.save(user);
		return context.json({ ok: true });
	});
	routes.put("/:id", async (context) => {
		const current = await currentUser(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		if (!(await canManage(current))) return errorResponse(context, "forbidden");
		const user = await deps.users.findById(context.req.param("id"));
		if (!user || user.tenantId !== current.tenant.id)
			return errorResponse(context, "notFound", 404);
		const managed = await managedOrganizationIds(current);
		if (!(await userIsManaged(current, user)))
			return errorResponse(context, "notFound", 404);
		const body = await readJson(context);
		if (typeof body.organizationId === "string") {
			if (managed !== null && !managed.includes(body.organizationId))
				return errorResponse(context, "forbidden");
			const organizations = await deps.organizations.listByTenant(
				current.tenant.id,
			);
			if (
				!organizations.some(
					(organization) => organization.id === body.organizationId,
				)
			)
				return errorResponse(context, "invalidReference", 422);
			user.organizationId = body.organizationId;
		}
		if (Array.isArray(body.grants)) {
			const roles = await deps.roles.listByTenant(current.tenant.id);
			const requested = body.grants.map((grant) => {
				const value = grant as Record<string, unknown>;
				const organizationValues = Array.isArray(value.organizations)
					? (value.organizations as Record<string, unknown>[])
					: [];
				return {
					roleId: String(value.roleId),
					viewableOrganizationIds: organizationValues.map((organization) =>
						String(organization.organizationId),
					),
					includeChildren: Boolean(organizationValues[0]?.includeChildren),
				};
			});
			for (const grant of requested)
				if (!roles.some((role) => role.id === grant.roleId)) {
					const reason = unknownRoleReason(grant.roleId);
					return errorResponse(
						context,
						reason,
						reason === "forbidden" ? 403 : 422,
					);
				}
			const refusal = await grantWriteRefusal(
				current,
				user.id,
				requested.map((grant) => grant.roleId),
			);
			if (refusal) return grantRefusalResponse(context, refusal);
			if (
				!grantsRespectScope(
					await deps.grants.listByUser(user.id),
					requested,
					managed,
					await deps.organizations.listByTenant(current.tenant.id),
				)
			)
				return errorResponse(context, "forbidden");
			const replacementResult = await UserRoleGrantReplace(
				{ users: deps.users, roles: deps.roles, grants: deps.grants },
				{ tenantId: current.tenant.id, userId: user.id, grants: requested },
			);
			if (!replacementResult.ok)
				return errorResponse(context, replacementResult.reason, 422);
		}
		if (typeof body.name === "string") user.name = body.name;
		await deps.users.save(user);
		return context.json({ ok: true });
	});
	routes.post("/csv", async (context) => {
		const current = await currentUser(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		if (!(await canManage(current))) return errorResponse(context, "forbidden");
		const text = await context.req.text();
		if (
			context.req.header("content-type")?.includes("application/json") &&
			!text.trimStart().startsWith("氏名,") &&
			/(?:role-)?(?:super-admin|superAdmin)/i.test(text)
		)
			return errorResponse(context, "forbidden");
		const csvRoles = await deps.roles.listByTenant(current.tenant.id);
		const csvParsed = parseUserCsv(text);
		const managed = await managedOrganizationIds(current);
		const csvOrganizations = await deps.organizations.listByTenant(
			current.tenant.id,
		);
		if (csvParsed.ok)
			for (const row of csvParsed.rows) {
				const csvOrganizationIds = [
					csvOrganizations.find(
						(organization) => organization.name === row.organizationName,
					)?.id,
					...row.viewableOrganizationNames.map(
						(name) =>
							csvOrganizations.find(
								(organization) => organization.name === name,
							)?.id,
					),
				].filter((id): id is string => Boolean(id));
				if (
					managed !== null &&
					csvOrganizationIds.some((id) => !managed.includes(id))
				)
					return errorResponse(context, "forbidden");
				const target = await deps.users.findByTenantAndEmail(
					current.tenant.id,
					row.email,
				);
				if (target && !(await userIsManaged(current, target)))
					return errorResponse(context, "forbidden");
				const role = csvRoles.find((item) => item.name === row.roleName);
				if (!role) {
					if (isFixedRoleReference(row.roleName))
						return errorResponse(context, "forbidden");
					continue;
				}
				const refusal = await grantWriteRefusal(current, target?.id ?? null, [
					role.id,
				]);
				if (refusal) return grantRefusalResponse(context, refusal);
			}
		if (context.req.query("dryRun") === "true") {
			const parsed = parseUserCsv(text);
			if (!parsed.ok) return context.json({ ...parsed, importedCount: 0 });
			const [organizations, roles] = await Promise.all([
				deps.organizations.listByTenant(current.tenant.id),
				deps.roles.listByTenant(current.tenant.id),
			]);
			const errors = parsed.rows.flatMap((row, index) => {
				const result: { line: number; message: string }[] = [];
				if (!organizations.some((item) => item.name === row.organizationName))
					result.push({
						line: index + 2,
						message: "Organization is not defined",
					});
				const role = roles.find((item) => item.name === row.roleName);
				if (!result.length && !role)
					result.push({ line: index + 2, message: "Role is not defined" });
				for (const name of row.viewableOrganizationNames)
					if (!organizations.some((item) => item.name === name))
						result.push({
							line: index + 2,
							message: "Viewable organization is not defined",
						});
				return result;
			});
			return context.json({ importedCount: 0, validRows: parsed.rows, errors });
		}
		const existingEmails = new Set(
			(await deps.users.listByTenant(current.tenant.id)).map((user) =>
				user.email.toLowerCase(),
			),
		);
		const result = await UserCsvImport(
			{
				users: deps.users,
				organizations: deps.organizations,
				roles: deps.roles,
				grants: deps.grants,
				clock: deps.clock,
			},
			{ tenantId: current.tenant.id, csvText: text },
		);
		if (!result.ok) return context.json({ ...result, importedCount: 0 }, 200);
		const parsed = parseUserCsv(text);
		const invitations = [];
		if (parsed.ok) {
			const seen = new Set<string>();
			for (const row of parsed.rows) {
				if (seen.has(row.email) || existingEmails.has(row.email.toLowerCase()))
					continue;
				seen.add(row.email);
				const token = deps.newInvitationToken();
				const role = (await deps.roles.listByTenant(current.tenant.id)).find(
					(candidate) => candidate.name === row.roleName,
				);
				await deps.invitations.save({
					tokenHash: await deps.hashToken(token),
					tenantId: current.tenant.id,
					email: row.email,
					roleIds: role ? [role.id] : [],
					expiresAtIso: new Date(
						Date.parse(deps.clock.nowIso()) + 24 * 60 * 60 * 1000,
					).toISOString(),
					acceptedAtIso: null,
				});
				invitations.push({
					email: row.email,
					invitationPath: `/invitations/${token}`,
				});
			}
		}
		return context.json(
			{
				...result,
				importedCount: result.createdCount + result.updatedCount,
				validRows: parsed.ok ? parsed.rows : [],
				invitations,
			},
			201,
		);
	});
	routes.put("/:id/grants", async (context) => {
		const current = await currentUser(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		if (!(await canManage(current))) return errorResponse(context, "forbidden");
		const user = await deps.users.findById(context.req.param("id"));
		if (!user || user.tenantId !== current.tenant.id)
			return errorResponse(context, "notFound", 404);
		const managed = await managedOrganizationIds(current);
		if (!(await userIsManaged(current, user)))
			return errorResponse(context, "notFound", 404);
		const body = await readJson(context);
		const grants = Array.isArray(body.grants)
			? body.grants.map((grant) => {
					const value = grant as Record<string, unknown>;
					const organizations = Array.isArray(value.organizations)
						? (value.organizations as Record<string, unknown>[])
						: [];
					return {
						roleId: String(value.roleId),
						viewableOrganizationIds: organizations.map((organization) =>
							String(organization.organizationId),
						),
						includeChildren: Boolean(organizations[0]?.includeChildren),
					};
				})
			: [];
		const roles = await deps.roles.listByTenant(current.tenant.id);
		for (const grant of grants)
			if (!roles.some((role) => role.id === grant.roleId)) {
				const reason = unknownRoleReason(grant.roleId);
				return errorResponse(
					context,
					reason,
					reason === "forbidden" ? 403 : 422,
				);
			}
		const refusal = await grantWriteRefusal(
			current,
			user.id,
			grants.map((grant) => grant.roleId),
		);
		if (refusal) return grantRefusalResponse(context, refusal);
		if (
			!grantsRespectScope(
				await deps.grants.listByUser(user.id),
				grants,
				managed,
				await deps.organizations.listByTenant(current.tenant.id),
			)
		)
			return errorResponse(context, "forbidden");
		const result = await UserRoleGrantReplace(
			{ users: deps.users, roles: deps.roles, grants: deps.grants },
			{ tenantId: current.tenant.id, userId: user.id, grants },
		);
		if (!result.ok) return errorResponse(context, result.reason);
		return context.json(result);
	});
	return routes;
}
