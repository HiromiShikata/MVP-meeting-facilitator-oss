import { Hono } from "hono";
import { UserInvite } from "../../../domain/usecase/UserInvite";
import { UserCsvImport } from "../../../domain/usecase/UserCsvImport";
import { UserRoleGrantReplace } from "../../../domain/usecase/UserRoleGrantReplace";
import { parseUserCsv } from "../../../domain/entity/UserCsvRow";
import { errorResponse, publicUser, readJson } from "./auth";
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
	const isOwner = async (
		current: Awaited<ReturnType<typeof auth.authenticate>>,
	) => {
		if (!current) return false;
		const roles = await deps.roles.listByTenant(current.tenant.id);
		const ownerRole = roles.find((role) => role.fixed === "owner");
		return ownerRole
			? (await deps.grants.listByUser(current.user.id)).some(
					(grant) => grant.roleId === ownerRole.id,
				)
			: false;
	};
	const canGrantFixedRole = async (
		current: NonNullable<Awaited<ReturnType<typeof auth.authenticate>>>,
		role: { fixed: "owner" | "superAdmin" | null },
	) => {
		if (role.fixed === null) return true;
		if (await auth.isSuperAdmin(current)) return true;
		return role.fixed === "owner" && (await isOwner(current));
	};
	const isFixedRoleReference = (value: string) =>
		/^(?:role-)?(?:owner|super-admin|superAdmin)$/i.test(value);
	const validateRoleGrant = async (
		current: NonNullable<Awaited<ReturnType<typeof auth.authenticate>>>,
		roles: Awaited<ReturnType<typeof deps.roles.listByTenant>>,
		roleId: string,
	) => {
		const role = roles.find((item) => item.id === roleId);
		if (!role)
			return isFixedRoleReference(roleId) ? "forbidden" : "invalidReference";
		if (!(await canGrantFixedRole(current, role))) return "forbidden";
		return null;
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
	const detail = async (userId: string, tenantId: string) => {
		const user = await deps.users.findById(userId);
		if (!user || user.tenantId !== tenantId) return null;
		const organizations = await deps.organizations.listByTenant(tenantId);
		const grants = await grantView(user.id);
		const roles = await deps.roles.listByTenant(tenantId);
		const rolePriority = (roleId: string) => {
			const role = roles.find((item) => item.id === roleId);
			if (role?.fixed === "owner" || role?.name === "Owner") return 0;
			if (role?.fixed === "superAdmin" || role?.name === "SuperAdmin") return 1;
			return 2;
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
		const filtered = all.filter(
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
			!(await auth.permittedForOrganization(
				current,
				"inviteAndManageUsers",
				query.organizationId,
			))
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
		const user = await detail(context.req.param("id"), current.tenant.id);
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
		for (const grant of grants) {
			const reason = await validateRoleGrant(
				current,
				roles,
				String((grant as Record<string, unknown>).roleId),
			);
			if (reason)
				return errorResponse(
					context,
					reason,
					reason === "forbidden" ? 403 : 422,
				);
		}
		for (const roleId of Array.isArray(body.roleIds) ? body.roleIds : []) {
			const reason = await validateRoleGrant(current, roles, String(roleId));
			if (reason)
				return errorResponse(
					context,
					reason,
					reason === "forbidden" ? 403 : 422,
				);
		}
		const organizations = await deps.organizations.listByTenant(
			current.tenant.id,
		);
		if (
			organizationIds.some(
				(id) => !organizations.some((organization) => organization.id === id),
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
		const body = await readJson(context);
		if (typeof body.name === "string") user.name = body.name;
		if (typeof body.organizationId === "string") {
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
			for (const grant of body.grants) {
				const reason = await validateRoleGrant(
					current,
					roles,
					String((grant as Record<string, unknown>).roleId),
				);
				if (reason)
					return errorResponse(
						context,
						reason,
						reason === "forbidden" ? 403 : 422,
					);
			}
			const replacement = body.grants.map((grant) => {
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
			const replacementResult = await UserRoleGrantReplace(
				{ users: deps.users, roles: deps.roles, grants: deps.grants },
				{ tenantId: current.tenant.id, userId: user.id, grants: replacement },
			);
			if (!replacementResult.ok)
				return errorResponse(context, replacementResult.reason, 422);
		}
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
		const csvRoleNames = text
			.split(/\r?\n/)
			.slice(1)
			.map((line) => line.split(",")[3]?.trim())
			.filter(Boolean);
		for (const name of csvRoleNames) {
			const role = csvRoles.find((item) => item.name === name);
			if (!role) {
				if (isFixedRoleReference(name))
					return errorResponse(context, "forbidden");
				continue;
			}
			if (!(await canGrantFixedRole(current, role)))
				return errorResponse(context, "forbidden");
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
		if (user.id === current.user.id && grants.length)
			return errorResponse(context, "forbidden", 403);
		const roles = await deps.roles.listByTenant(current.tenant.id);
		const existingGrants = await deps.grants.listByUser(user.id);
		for (const fixed of ["owner", "superAdmin"] as const) {
			const role = roles.find((item) => item.fixed === fixed);
			if (!role) continue;
			if (
				!grants.some((grant) => grant.roleId === role.id) &&
				existingGrants.some((grant) => grant.roleId === role.id)
			) {
				const remaining = await Promise.all(
					(await deps.users.listByTenant(current.tenant.id))
						.filter(
							(candidate) =>
								candidate.status === "active" && candidate.id !== user.id,
						)
						.map(async (candidate) =>
							(await deps.grants.listByUser(candidate.id)).some(
								(grant) => grant.roleId === role.id,
							),
						),
				);
				if (!remaining.some(Boolean))
					return errorResponse(context, "lastOwner", 409);
			}
		}
		for (const grant of grants) {
			const reason = await validateRoleGrant(current, roles, grant.roleId);
			if (reason)
				return errorResponse(
					context,
					reason,
					reason === "forbidden" ? 403 : 422,
				);
		}
		const result = await UserRoleGrantReplace(
			{ users: deps.users, roles: deps.roles, grants: deps.grants },
			{ tenantId: current.tenant.id, userId: user.id, grants },
		);
		if (!result.ok) return errorResponse(context, result.reason);
		return context.json(result);
	});
	return routes;
}
