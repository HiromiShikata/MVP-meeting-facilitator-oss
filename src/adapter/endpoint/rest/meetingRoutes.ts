import { Hono } from "hono";
import { botTokenMatches, errorResponse, readJson } from "./auth";
import type { FacilitatorDeps } from "./restTypes";
import { paidDepsOf, type FacilitatorExtraDeps } from "./featureDeps";
import { MeetingBotLaunchAdmit } from "../../../domain/usecase/MeetingBotLaunchAdmit";
import { MeetingInvitationStore } from "../../../domain/usecase/MeetingInvitationStore";
import { MeetingCaptionLinesParse } from "../../../domain/usecase/MeetingCaptionLinesParse";
import { MeetingVoiceConsentParse } from "../../../domain/usecase/MeetingVoiceConsentParse";
import { FacilitatorDefaultLinesCreate } from "../../../domain/usecase/FacilitatorDefaultLinesCreate";
import { MeetingRecordsWithBotDelete } from "../../../domain/usecase/MeetingRecordsWithBotDelete";
import { MeetingMinutesSave } from "../../../domain/usecase/MeetingMinutesSave";
import { MeetingResultReceive } from "../../../domain/usecase/MeetingResultReceive";
import { MeetingRecordsDelete } from "../../../domain/usecase/MeetingRecordsDelete";
import { resolveUserRoleOrganizationVisibility } from "../../../domain/usecase/UserRoleOrganizationVisibility";
import {
	MAX_RECORDING_SIZE_BYTES,
	RECORDING_PART_SIZE_BYTES,
} from "../../../domain/entity/MeetingRecordingUpload";
import { MeetingCameraImageUnavailableReasons } from "../../../domain/entity/MeetingCameraImageUnavailableReason";
import {
	MeetingBotReportableStatuses,
	MeetingTerminalStatuses,
} from "../../../domain/entity/MeetingStatus";
import { TenantBotWriteJudge } from "../../../domain/usecase/TenantBotWriteJudge";
const completed = (s: string) => s.startsWith("completed");
const readRequestBytes = async (request: Request, maximumBytes: number) => {
	const declared = request.headers.get("content-length");
	if (
		declared !== null &&
		(!/^\d+$/.test(declared) || Number(declared) > maximumBytes)
	)
		return null;
	if (!request.body) return new ArrayBuffer(0);
	const reader = request.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	try {
		while (true) {
			const next = await reader.read();
			if (next.done) break;
			total += next.value.byteLength;
			if (total > maximumBytes) return null;
			chunks.push(next.value);
		}
	} finally {
		reader.releaseLock();
	}
	const bytes = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return bytes.buffer;
};
export function createMeetingRoutes(
	deps: FacilitatorDeps,
	auth: ReturnType<typeof import("./auth").createAuth>,
	extra?: FacilitatorExtraDeps,
) {
	const r = new Hono();
	const paid = extra === undefined ? null : paidDepsOf(extra);
	const paidOn = paid !== null;
	const current = async (
		c: Parameters<typeof auth.requireAuth>[0],
		permission:
			| "viewMeetingRecords"
			| "editMinutes"
			| "deleteMeetingRecords"
			| "manageFacilitators",
	) => {
		const x = await auth.authenticate(c);
		if (!x) {
			errorResponse(c, "invalidCredentials", 401);
			return false;
		}
		if (!(await auth.permitted(x, permission))) {
			errorResponse(c, "forbidden");
			return null;
		}
		return x;
	};
	const meetingJson = async (
		m: Awaited<ReturnType<FacilitatorDeps["meetings"]["findById"]>>,
		_tenantId: string,
	) => {
		if (!m) return null;
		const f = m.facilitatorId
			? await deps.facilitators.findById(m.facilitatorId)
			: null;
		const rec = await deps.meetingRecords.findRecording(m.id);
		return {
			id: m.id,
			title: m.title,
			startsAt: m.startsAt,
			endsAt: m.endsAt,
			status: m.status,
			organizationId: m.organizationId,
			facilitatorId: m.facilitatorId,
			facilitatorName: f?.name ?? null,
			thumbnailUrl: rec?.thumbnailKey
				? `/api/meetings/${m.id}/thumbnail`
				: null,
		};
	};
	const visibleOrganizationIds = async (
		x: NonNullable<Awaited<ReturnType<typeof auth.authenticate>>>,
	) => {
		const grants = await deps.grants.listByUser(x.user.id);
		const roles = await deps.roles.listByTenant(x.tenant.id);
		const fixedGrants = grants.filter((grant) =>
			roles.some(
				(role) =>
					role.id === grant.roleId &&
					(role.fixed === "owner" || role.fixed === "superAdmin"),
			),
		);
		if (
			fixedGrants.length &&
			fixedGrants.every((grant) => grant.includeChildren)
		)
			return null;
		const organizations = await deps.organizations.listByTenant(x.tenant.id);
		return new Set(
			resolveUserRoleOrganizationVisibility(
				x.user.organizationId ? [x.user.organizationId] : [],
				grants.flatMap((grant) => {
					const role = roles.find((item) => item.id === grant.roleId);
					return role?.fixed !== null ||
						role?.permissions.includes("viewMeetingRecords")
						? grant.viewableOrganizationIds.map((organizationId) => ({
								organizationId,
								includeChildren: grant.includeChildren,
							}))
						: [];
				}),
				organizations,
			),
		);
	};
	const visible = async (
		x: NonNullable<Awaited<ReturnType<typeof auth.authenticate>>>,
		meeting: { tenantId: string; organizationId: string },
	) =>
		meeting.tenantId === x.tenant.id &&
		(await visibleOrganizationIds(x))?.has(meeting.organizationId) !== false;
	const botAuthorized = (c: Parameters<typeof auth.requireAuth>[0]) =>
		botTokenMatches(deps.botApiToken, c.req.header("authorization"));
	const findTenantById = async (tenantId: string) =>
		(await deps.tenants.findById?.(tenantId)) ??
		(await deps.tenants.list()).find((item) => item.id === tenantId) ??
		null;
	const requireBotTenant = async (
		c: Parameters<typeof auth.requireAuth>[0],
	) => {
		const meeting = await deps.meetings.findById(String(c.req.param("id")));
		const tenant = c.req.query("tenantSlug")
			? await deps.tenants.findBySlug(c.req.query("tenantSlug") ?? "")
			: meeting
				? await findTenantById(meeting.tenantId)
				: null;
		if (!tenant) return errorResponse(c, "notFound", 404);
		if (!paidOn && tenant.status === "stopped")
			return errorResponse(c, "forbidden", 403);
		if (paidOn && meeting && meeting.tenantId !== tenant.id)
			return errorResponse(c, "notFound", 404);
		return null;
	};
	const requireBotWrite = async (c: Parameters<typeof auth.requireAuth>[0]) => {
		const tenantError = await requireBotTenant(c);
		if (tenantError) return tenantError;
		const meeting = await deps.meetings.findById(String(c.req.param("id")));
		if (!meeting) return null;
		const tenant = await findTenantById(meeting.tenantId);
		if (!tenant) return errorResponse(c, "notFound", 404);
		const judgement = TenantBotWriteJudge({
			tenantStatus: tenant.status,
			contract: paid
				? await paid.contracts.findByTenantId(meeting.tenantId)
				: null,
			meetingStartedAtIso: meeting.startedAtIso ?? null,
		});
		return judgement === "refused" ? errorResponse(c, "forbidden", 403) : null;
	};
	r.get("/meetings", async (c) => {
		const x = await current(c, "viewMeetingRecords");
		if (x === false) return errorResponse(c, "invalidCredentials", 401);
		if (!x) return errorResponse(c, "forbidden");
		const organizationIds = await visibleOrganizationIds(x);
		const rows = (await deps.meetings.listByTenant(x.tenant.id))
			.filter(
				(m) =>
					(organizationIds === null || organizationIds.has(m.organizationId)) &&
					(c.req.query("q")
						? m.title.includes(c.req.query("q") ?? "")
						: true) &&
					(c.req.query("status") ? m.status === c.req.query("status") : true) &&
					(c.req.query("organization")
						? m.organizationId === c.req.query("organization")
						: true),
			)
			.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
		const orgs = await deps.organizations.listByTenant(x.tenant.id);
		return c.json({
			meetings: await Promise.all(rows.map((m) => meetingJson(m, x.tenant.id))),
			organizations: orgs
				.filter((o) => organizationIds === null || organizationIds.has(o.id))
				.map((o) => ({ id: o.id, name: o.name })),
			facilitators: (await deps.facilitators.listByTenant(x.tenant.id)).map(
				(f) => ({ id: f.id, name: f.name }),
			),
			canChangeFacilitator: await auth.permitted(x, "manageFacilitators"),
		});
	});
	r.get("/meetings/:id", async (c) => {
		const x = await current(c, "viewMeetingRecords");
		if (x === false) return errorResponse(c, "invalidCredentials", 401);
		if (!x) return errorResponse(c, "forbidden");
		const m = await deps.meetings.findById(c.req.param("id"));
		if (!m || !(await visible(x, m))) return errorResponse(c, "notFound", 404);
		const base = await meetingJson(m, x.tenant.id);
		const consentRows = await deps.meetingRecords.listConsents(m.id);
		const consents = Array.isArray(consentRows) ? consentRows : [];
		const rev =
			(await deps.meetingRecords.listMinutesRevisions(m.id)).at(-1) ?? null;
		const rec = await deps.meetingRecords.findRecording(m.id);
		const cameraImageUnavailableReason =
			await deps.meetings.findCameraImageUnavailableReason(m.id);
		const botFailureReason = await deps.meetings.findBotFailureReason(m.id);
		return c.json({
			meeting: base,
			participants: await deps.meetings.listParticipants(m.id),
			recording: rec
				? {
						url: `/api/meetings/${m.id}/recording`,
						thumbnailUrl: rec.thumbnailKey
							? `/api/meetings/${m.id}/thumbnail`
							: null,
						durationSeconds: rec.durationSeconds,
					}
				: null,
			minutes: rev,
			transcript: await deps.meetingRecords.listTranscript(m.id),
			consents: consents.map((v) => ({
				askedAt: v.request.askedAt,
				askedText: v.request.text,
				answerText: v.answer?.text ?? null,
				judgement: v.answer?.judgement ?? "unknown",
				speakerName: v.answer?.speakerName ?? null,
			})),
			canEditMinutes: await auth.permitted(x, "editMinutes"),
			canDelete: await auth.permitted(x, "deleteMeetingRecords"),
			...(cameraImageUnavailableReason ? { cameraImageUnavailableReason } : {}),
			...(botFailureReason ? { botFailureReason } : {}),
		});
	});
	r.put("/meetings/:id/facilitator", async (c) => {
		const x = await current(c, "manageFacilitators");
		if (x === false) return errorResponse(c, "invalidCredentials", 401);
		if (!x) return errorResponse(c, "forbidden");
		const m = await deps.meetings.findById(c.req.param("id"));
		if (!m || !(await visible(x, m))) return errorResponse(c, "notFound", 404);
		if (!["scheduled", "notJoining"].includes(m.status))
			return errorResponse(c, "conflict", 409);
		const b = await readJson(c);
		const requestedFacilitatorId =
			typeof b.facilitatorId === "string" ? b.facilitatorId : null;
		if (requestedFacilitatorId !== null) {
			const facilitator = await deps.facilitators.findById(
				requestedFacilitatorId,
			);
			if (!facilitator || facilitator.tenantId !== x.tenant.id)
				return errorResponse(c, "notFound", 404);
		}
		m.facilitatorId = requestedFacilitatorId;
		m.status = m.facilitatorId ? "scheduled" : "notJoining";
		await deps.meetings.save(m);
		return c.json(await meetingJson(m, x.tenant.id));
	});
	r.put("/meetings/:id/minutes", async (c) => {
		const x = await current(c, "editMinutes");
		if (x === false) return errorResponse(c, "invalidCredentials", 401);
		if (!x) return errorResponse(c, "forbidden");
		const m = await deps.meetings.findById(c.req.param("id"));
		if (!m || !(await visible(x, m))) return errorResponse(c, "notFound", 404);
		const b = await readJson(c);
		if (
			!b.content ||
			typeof b.content !== "object" ||
			!(["draft", "confirmed"] as string[]).includes(String(b.state))
		)
			return errorResponse(c, "invalidReference", 400);
		const revision = await MeetingMinutesSave(deps, {
			meetingId: m.id,
			content: b.content as never,
			state: b.state as "draft" | "confirmed",
			userId: x.user.id,
		});
		return c.json({ minutes: revision });
	});
	r.post("/meetings/:id/minutes/draft", async (c) => {
		const x = await current(c, "editMinutes");
		if (x === false) return errorResponse(c, "invalidCredentials", 401);
		if (!x) return errorResponse(c, "forbidden");
		const m = await deps.meetings.findById(c.req.param("id"));
		if (!m || !(await visible(x, m))) return errorResponse(c, "notFound", 404);
		const lines = await deps.meetingRecords.listTranscript(m.id);
		if (!lines.length) return errorResponse(c, "conflict", 409);
		let content: Awaited<
			ReturnType<FacilitatorDeps["minutesDraftGenerator"]["generate"]>
		>;
		try {
			content = await deps.minutesDraftGenerator.generate({
				meetingTitle: m.title,
				lines,
			});
		} catch {
			return errorResponse(c, "generationFailed", 502);
		}
		const revision = await MeetingMinutesSave(deps, {
			meetingId: m.id,
			content,
			state: "draft",
			userId: x.user.id,
		});
		return c.json({ minutes: revision });
	});
	r.delete("/meetings/:id/records", async (c) => {
		const x = await current(c, "deleteMeetingRecords");
		if (x === false) return errorResponse(c, "invalidCredentials", 401);
		if (!x) return errorResponse(c, "forbidden");
		const m = await deps.meetings.findById(c.req.param("id"));
		if (!m || !(await visible(x, m))) return errorResponse(c, "notFound", 404);
		await new MeetingRecordsWithBotDelete({
			meetings: deps.meetings,
			meetingRecords: deps.meetingRecords,
			objectStorage: deps.objectStorage,
			bots: deps.meetingBotStopper,
		}).run(m, new Date());
		return c.body(null, 204);
	});
	r.get("/facilitators", async (c) => {
		const x = await current(c, "manageFacilitators");
		if (x === false) return errorResponse(c, "invalidCredentials", 401);
		if (!x) return errorResponse(c, "forbidden");
		const fs = await deps.facilitators.listByTenant(x.tenant.id);
		const meetings = await deps.meetings.listByTenant(x.tenant.id);
		return c.json({
			facilitators: fs.map((f) => ({
				...f,
				joinedMeetingCount: meetings.filter(
					(m) => m.facilitatorId === f.id && completed(m.status),
				).length,
				iconUrl: f.iconKey ? `/api/facilitators/${f.id}/images/icon` : null,
				cameraImageUrl: f.cameraImageKey
					? `/api/facilitators/${f.id}/images/camera`
					: null,
			})),
		});
	});
	r.post("/facilitators", async (c) => {
		const x = await current(c, "manageFacilitators");
		if (x === false) return errorResponse(c, "invalidCredentials", 401);
		if (!x) return errorResponse(c, "forbidden");
		const b = await readJson(c);
		if (!String(b.name ?? "").trim() || !String(b.inviteEmail ?? "").trim())
			return errorResponse(c, "invalidReference", 400);
		const inviteEmail = String(b.inviteEmail).trim();
		if (
			(await deps.facilitators.listByTenant(x.tenant.id)).some(
				(item) => item.inviteEmail.toLowerCase() === inviteEmail.toLowerCase(),
			)
		)
			return errorResponse(c, "emailTaken", 400);
		const f = {
			id: crypto.randomUUID(),
			tenantId: x.tenant.id,
			name: String(b.name),
			purpose: String(b.purpose ?? ""),
			inviteEmail,
			voice: "marin",
			isDefault: false,
			iconKey: null,
			cameraImageKey: null,
			lines: FacilitatorDefaultLinesCreate(
				x.tenant.companyName,
				String(b.name),
			),
			facilitation: {
				opening: "",
				agendaHandOff: "",
				timeKeeping: "",
				closing: "",
				free: "",
			},
			joinCondition: "always",
			joinTiming: "atStart",
			consentCriterion: "oneExternalParticipant",
		} as const;
		await deps.facilitators.save(f);
		return c.json(f, 201);
	});
	r.get("/facilitators/:id", async (c) => {
		const x = await current(c, "manageFacilitators");
		if (x === false) return errorResponse(c, "invalidCredentials", 401);
		if (!x) return errorResponse(c, "forbidden");
		const f = await deps.facilitators.findById(c.req.param("id"));
		if (!f || f.tenantId !== x.tenant.id)
			return errorResponse(c, "notFound", 404);
		return c.json(f);
	});
	r.put("/facilitators/:id", async (c) => {
		const x = await current(c, "manageFacilitators");
		if (x === false) return errorResponse(c, "invalidCredentials", 401);
		if (!x) return errorResponse(c, "forbidden");
		const f = await deps.facilitators.findById(c.req.param("id"));
		if (!f || f.tenantId !== x.tenant.id)
			return errorResponse(c, "notFound", 404);
		const b = await readJson(c);
		if (
			("joinCondition" in b && b.joinCondition !== "always") ||
			("joinTiming" in b && b.joinTiming !== "atStart") ||
			("consentCriterion" in b &&
				b.consentCriterion !== "oneExternalParticipant")
		)
			return errorResponse(c, "invalidReference", 400);
		if (typeof b.name === "string") f.name = b.name.trim();
		if (typeof b.inviteEmail === "string") f.inviteEmail = b.inviteEmail.trim();
		if (!f.name || !f.inviteEmail)
			return errorResponse(c, "invalidReference", 400);
		if (
			(await deps.facilitators.listByTenant(x.tenant.id)).some(
				(item) =>
					item.id !== f.id &&
					item.inviteEmail.toLowerCase() === f.inviteEmail.toLowerCase(),
			)
		)
			return errorResponse(c, "emailTaken", 400);
		if (typeof b.purpose === "string") f.purpose = b.purpose;
		if (typeof b.voice === "string") f.voice = b.voice;
		if (Array.isArray(b.lines)) f.lines = b.lines as typeof f.lines;
		if (b.facilitation && typeof b.facilitation === "object")
			f.facilitation = b.facilitation as typeof f.facilitation;
		if (typeof b.joinCondition === "string") f.joinCondition = b.joinCondition;
		if (typeof b.joinTiming === "string") f.joinTiming = b.joinTiming;
		if (typeof b.consentCriterion === "string")
			f.consentCriterion = b.consentCriterion;
		await deps.facilitators.save(f);
		return c.json(f);
	});
	r.put("/facilitators/:id/images/:kind", async (c) => {
		const x = await current(c, "manageFacilitators");
		if (x === false) return errorResponse(c, "invalidCredentials", 401);
		if (!x) return errorResponse(c, "forbidden");
		const f = await deps.facilitators.findById(c.req.param("id"));
		const kind = c.req.param("kind");
		const contentType = c.req.header("content-type") ?? "";
		if (!f || f.tenantId !== x.tenant.id)
			return errorResponse(c, "notFound", 404);
		if (
			!(["icon", "camera"] as string[]).includes(kind) ||
			!(["image/png", "image/jpeg"] as string[]).includes(contentType)
		)
			return errorResponse(c, "invalidReference", 400);
		const body = await c.req.arrayBuffer();
		if (body.byteLength > 2 * 1024 * 1024)
			return errorResponse(c, "invalidReference", 400);
		const key = `facilitators/${f.id}/${kind}`;
		await deps.objectStorage.put(key, body, contentType);
		if (kind === "icon") f.iconKey = key;
		else f.cameraImageKey = key;
		await deps.facilitators.save(f);
		return c.json({ ok: true });
	});
	r.get("/facilitators/:id/images/:kind", async (c) => {
		const x = await auth.authenticate(c);
		if (!x) return errorResponse(c, "invalidCredentials", 401);
		const f = await deps.facilitators.findById(c.req.param("id"));
		const kind = c.req.param("kind");
		const key =
			kind === "icon"
				? f?.iconKey
				: kind === "camera"
					? f?.cameraImageKey
					: null;
		if (!f || f.tenantId !== x.tenant.id || !key)
			return errorResponse(c, "notFound", 404);
		const stored = await deps.objectStorage.get(key, null);
		if (!stored) return errorResponse(c, "notFound", 404);
		return c.body(stored.body, 200, {
			"content-type": stored.contentType,
			"x-content-type-options": "nosniff",
		});
	});
	r.post("/facilitators/:id/voice-preview", async (c) => {
		const x = await current(c, "manageFacilitators");
		if (x === false) return errorResponse(c, "invalidCredentials", 401);
		if (!x) return errorResponse(c, "forbidden");
		const f = await deps.facilitators.findById(c.req.param("id"));
		if (!f || f.tenantId !== x.tenant.id)
			return errorResponse(c, "notFound", 404);
		const b = await readJson(c);
		const line = f.lines.find((item) => item.sceneKey === b.sceneKey);
		if (!line || typeof b.offerSdp !== "string")
			return errorResponse(c, "invalidReference", 400);
		try {
			const relay = await deps.voiceSessions.create({
				offerSdp: b.offerSdp,
				voice: f.voice,
				instructions: `次の文を一字一句正確に読み上げてください。${(await import("../../../domain/usecase/FacilitatorLineReadingApply")).FacilitatorLineReadingApply(line)}`,
			});
			return c.json({
				answerSdp: relay.answerSdp,
				text: (
					await import("../../../domain/usecase/FacilitatorLineReadingApply")
				).FacilitatorLineReadingApply(line),
			});
		} catch {
			return errorResponse(c, "generationFailed", 502);
		}
	});
	r.get("/meetings/:id/:media", async (c) => {
		const x = await current(c, "viewMeetingRecords");
		if (x === false) return errorResponse(c, "invalidCredentials", 401);
		if (!x) return errorResponse(c, "forbidden");
		const meeting = await deps.meetings.findById(c.req.param("id"));
		if (!meeting || !(await visible(x, meeting)))
			return errorResponse(c, "notFound", 404);
		const recording = await deps.meetingRecords.findRecording(meeting.id);
		const key =
			c.req.param("media") === "recording"
				? recording?.objectKey
				: recording?.thumbnailKey;
		if (!key || !["recording", "thumbnail"].includes(c.req.param("media")))
			return errorResponse(c, "notFound", 404);
		const rangeHeader = c.req.header("range");
		const rangeMatch = rangeHeader?.match(/^bytes=(\d+)-(\d*)$/);
		if (rangeHeader && !rangeMatch)
			return errorResponse(c, "invalidReference", 400);
		const offset = rangeMatch ? Number(rangeMatch[1]) : 0;
		const length = rangeMatch?.[2] ? Number(rangeMatch[2]) - offset + 1 : null;
		const stored = await deps.objectStorage.get(
			key,
			rangeMatch ? { offset, length } : null,
		);
		if (!stored) return errorResponse(c, "notFound", 404);
		const headers = new Headers({
			"content-type": stored.contentType,
			"accept-ranges": "bytes",
		});
		if (rangeMatch) {
			const end =
				length === null
					? stored.sizeBytes - 1
					: Math.min(stored.sizeBytes - 1, offset + length - 1);
			headers.set(
				"content-range",
				`bytes ${offset}-${end}/${stored.sizeBytes}`,
			);
			headers.set("content-length", String(end - offset + 1));
			return c.body(stored.body, 206, Object.fromEntries(headers.entries()));
		}
		return c.body(stored.body, 200, Object.fromEntries(headers.entries()));
	});
	r.post("/bot/meetings/:id/recording/uploads", async (c) => {
		if (!botAuthorized(c)) return errorResponse(c, "unauthenticated", 401);
		const tenantError = await requireBotWrite(c);
		if (tenantError) return tenantError;
		const meeting = await deps.meetings.findById(c.req.param("id"));
		if (!meeting) return errorResponse(c, "notFound", 404);
		const body = (await readJson(c)) as {
			sizeBytes?: unknown;
			contentType?: unknown;
		};
		const sizeBytes = body.sizeBytes;
		if (
			typeof sizeBytes !== "number" ||
			!Number.isInteger(sizeBytes) ||
			sizeBytes < 1 ||
			sizeBytes > MAX_RECORDING_SIZE_BYTES ||
			body.contentType !== "video/mp4"
		)
			return errorResponse(c, "invalidReference", 400);
		if (meeting.status !== "recordingAndTranscribing")
			return errorResponse(c, "conflict", 409);
		const previous = await deps.meetingRecords.findRecordingUpload(meeting.id);
		if (previous)
			await deps.objectStorage.abortMultipartUpload(
				previous.objectKey,
				previous.uploadId,
			);
		const key = `meetings/${meeting.id}/recording.mp4`;
		const multipart = await deps.objectStorage.createMultipartUpload(
			key,
			"video/mp4",
		);
		const partCount = Math.ceil(sizeBytes / RECORDING_PART_SIZE_BYTES);
		const saved = await deps.meetingRecords.createRecordingUploadWhileRecording(
			{
				meetingId: meeting.id,
				uploadId: multipart.uploadId,
				objectKey: key,
				sizeBytes,
				completed: false,
			},
		);
		if (!saved) {
			await deps.objectStorage.abortMultipartUpload(key, multipart.uploadId);
			return errorResponse(c, "conflict", 409);
		}
		return c.json(
			{
				uploadId: multipart.uploadId,
				partSizeBytes: RECORDING_PART_SIZE_BYTES,
				partCount,
			},
			201,
		);
	});
	r.put(
		"/bot/meetings/:id/recording/uploads/:uploadId/parts/:partNumber",
		async (c) => {
			if (!botAuthorized(c)) return errorResponse(c, "unauthenticated", 401);
			const tenantError = await requireBotWrite(c);
			if (tenantError) return tenantError;
			const meeting = await deps.meetings.findById(c.req.param("id"));
			if (!meeting) return errorResponse(c, "notFound", 404);
			const upload = await deps.meetingRecords.findRecordingUpload(meeting.id);
			if (!upload || upload.uploadId !== c.req.param("uploadId"))
				return errorResponse(c, "notFound", 404);
			const partNumber = Number(c.req.param("partNumber"));
			const partCount = Math.ceil(upload.sizeBytes / RECORDING_PART_SIZE_BYTES);
			const expectedLength =
				partNumber === partCount
					? upload.sizeBytes - (partCount - 1) * RECORDING_PART_SIZE_BYTES
					: RECORDING_PART_SIZE_BYTES;
			if (
				!Number.isInteger(partNumber) ||
				partNumber < 1 ||
				partNumber > partCount
			)
				return errorResponse(c, "invalidReference", 400);
			const body = await readRequestBytes(c.req.raw, expectedLength);
			if (body === null || body.byteLength !== expectedLength)
				return errorResponse(c, "invalidReference", 400);
			if (meeting.status !== "recordingAndTranscribing")
				return errorResponse(c, "conflict", 409);
			const stored = await deps.objectStorage.uploadPart(
				upload.objectKey,
				upload.uploadId,
				partNumber,
				body,
			);
			const currentMeeting = await deps.meetings.findById(meeting.id);
			const current = await deps.meetingRecords.findRecordingUpload(meeting.id);
			if (
				!stored ||
				!current ||
				current.uploadId !== upload.uploadId ||
				currentMeeting?.status !== "recordingAndTranscribing"
			) {
				if (stored)
					await deps.objectStorage.abortMultipartUpload(
						upload.objectKey,
						upload.uploadId,
					);
				return errorResponse(c, "conflict", 409);
			}
			return c.json({ partNumber, etag: stored.etag });
		},
	);
	r.post(
		"/bot/meetings/:id/recording/uploads/:uploadId/complete",
		async (c) => {
			if (!botAuthorized(c)) return errorResponse(c, "unauthenticated", 401);
			const tenantError = await requireBotWrite(c);
			if (tenantError) return tenantError;
			const meeting = await deps.meetings.findById(c.req.param("id"));
			if (!meeting) return errorResponse(c, "notFound", 404);
			const upload = await deps.meetingRecords.findRecordingUpload(meeting.id);
			if (!upload || upload.uploadId !== c.req.param("uploadId"))
				return errorResponse(c, "notFound", 404);
			if (upload.completed) return c.json({ ok: true });
			const body = await readJson(c);
			const parts = body.parts;
			const partCount = Math.ceil(upload.sizeBytes / RECORDING_PART_SIZE_BYTES);
			if (
				!Array.isArray(parts) ||
				parts.length !== partCount ||
				parts.some(
					(part) =>
						!part ||
						!Number.isInteger(part.partNumber) ||
						typeof part.etag !== "string",
				) ||
				new Set(parts.map((part) => part.partNumber)).size !== partCount ||
				parts.some((part) => part.partNumber < 1 || part.partNumber > partCount)
			)
				return errorResponse(c, "invalidReference", 400);
			if (meeting.status !== "recordingAndTranscribing")
				return errorResponse(c, "conflict", 409);
			const completedUpload = await deps.objectStorage.completeMultipartUpload(
				upload.objectKey,
				upload.uploadId,
				parts,
			);
			if (!completedUpload) {
				const current = await deps.meetingRecords.findRecordingUpload(
					meeting.id,
				);
				if (current?.uploadId === upload.uploadId && current.completed)
					return c.json({ ok: true });
				return errorResponse(c, "conflict", 409);
			}
			const saved = await deps.meetingRecords.saveRecordingFileWhileRecording({
				meetingId: meeting.id,
				objectKey: upload.objectKey,
				thumbnailKey: null,
				durationSeconds: null,
				sizeBytes: completedUpload.sizeBytes,
			});
			if (!saved) {
				const current = await deps.meetingRecords.findRecordingUpload(
					meeting.id,
				);
				if (!current?.completed)
					await deps.objectStorage.delete(upload.objectKey);
				return errorResponse(c, "conflict", 409);
			}
			await deps.meetingRecords.markRecordingUploadCompleted(
				meeting.id,
				upload.uploadId,
			);
			return c.json({ ok: true });
		},
	);
	r.delete("/bot/meetings/:id/recording/uploads/:uploadId", async (c) => {
		if (!botAuthorized(c)) return errorResponse(c, "unauthenticated", 401);
		const tenantError = await requireBotWrite(c);
		if (tenantError) return tenantError;
		const meeting = await deps.meetings.findById(c.req.param("id"));
		if (!meeting) return errorResponse(c, "notFound", 404);
		const upload = await deps.meetingRecords.findRecordingUpload(meeting.id);
		if (upload?.uploadId === c.req.param("uploadId")) {
			await deps.objectStorage.abortMultipartUpload(
				upload.objectKey,
				upload.uploadId,
			);
			await deps.meetingRecords.deleteRecordingUpload(meeting.id);
		}
		return c.body(null, 204);
	});
	r.put("/bot/meetings/:id/thumbnail", async (c) => {
		if (!botAuthorized(c)) return errorResponse(c, "unauthenticated", 401);
		const tenantError = await requireBotWrite(c);
		if (tenantError) return tenantError;
		const initialMeeting = await deps.meetings.findById(c.req.param("id"));
		if (!initialMeeting) return errorResponse(c, "notFound", 404);
		const body = await readRequestBytes(c.req.raw, 2 * 1024 * 1024);
		const meeting = await deps.meetings.findById(c.req.param("id"));
		if (meeting?.status !== "recordingAndTranscribing")
			return errorResponse(c, "conflict", 409);
		if (body === null || c.req.header("content-type") !== "image/jpeg")
			return errorResponse(c, "invalidReference", 400);
		const recording = await deps.meetingRecords.findRecording(meeting.id);
		const key = `meetings/${meeting.id}/thumbnail.jpg`;
		await deps.objectStorage.put(key, body, "image/jpeg");
		const saved =
			await deps.meetingRecords.saveRecordingThumbnailWhileRecording({
				meetingId: meeting.id,
				objectKey:
					recording?.objectKey ?? `meetings/${meeting.id}/recording.mp4`,
				thumbnailKey: key,
				durationSeconds: recording?.durationSeconds ?? null,
				sizeBytes: recording?.sizeBytes ?? 0,
			});
		if (!saved) {
			await deps.objectStorage.delete(key);
			return errorResponse(c, "conflict", 409);
		}
		return c.json({ ok: true });
	});
	r.put("/bot/invitations/:calendarEventId", async (c) => {
		if (!botAuthorized(c)) return errorResponse(c, "unauthenticated", 401);
		if (!deps.meetingBotAddress) throw new Error("MEETING_BOT_ADDRESS");
		const body = await readJson(c);
		if (
			typeof body.tenantSlug !== "string" ||
			typeof body.title !== "string" ||
			typeof body.startsAt !== "string" ||
			typeof body.endsAt !== "string" ||
			typeof body.meetUrl !== "string" ||
			typeof body.organizerEmail !== "string" ||
			typeof body.cancelled !== "boolean" ||
			!Array.isArray(body.attendees)
		)
			return errorResponse(c, "invalidReference", 400);
		const result = await new MeetingInvitationStore({
			botAddress: deps.meetingBotAddress,
			tenants: deps.tenants,
			meetings: deps.meetings,
			facilitators: deps.facilitators,
			users: deps.users,
			organizations: deps.organizations,
		}).run({
			tenantSlug: String(body.tenantSlug),
			calendarEventId: c.req.param("calendarEventId"),
			title: String(body.title ?? ""),
			startsAt: String(body.startsAt ?? ""),
			endsAt: String(body.endsAt ?? ""),
			meetUrl: String(body.meetUrl ?? ""),
			organizerEmail: String(body.organizerEmail ?? ""),
			attendees: Array.isArray(body.attendees)
				? (body.attendees as { email: string; displayName: string | null }[])
				: [],
			cancelled: body.cancelled === true,
		});
		if (result.outcome === "tenantNotFound")
			return errorResponse(c, "notFound", 404);
		if (result.outcome === "tenantStopped")
			return errorResponse(c, "forbidden", 403);
		return c.json({
			meetingId: result.meetingId,
			status: result.status,
		});
	});
	r.post("/bot/meetings/:id/launch", async (c) => {
		if (!botAuthorized(c)) return errorResponse(c, "unauthenticated", 401);
		const tenantError = await requireBotTenant(c);
		if (tenantError) return tenantError;
		if (!deps.meetingBotAccount) throw new Error("MEETING_BOT_ACCOUNT");
		const meeting = await deps.meetings.findById(c.req.param("id"));
		if (!meeting) return errorResponse(c, "notFound", 404);
		const tenant =
			(await deps.tenants.findById?.(meeting.tenantId)) ??
			(await deps.tenants.list()).find((t) => t.id === meeting.tenantId) ??
			null;
		if (paidOn && tenant?.status === "stopped")
			return errorResponse(c, "forbidden", 403);
		if (!["scheduled", "waitingAdmission"].includes(meeting.status))
			return errorResponse(c, "conflict", 409);
		const facilitator = meeting.facilitatorId
			? await deps.facilitators.findById(meeting.facilitatorId)
			: null;
		if (!tenant || !facilitator) return errorResponse(c, "notFound", 404);
		const participants = await deps.meetings.listParticipants(meeting.id);
		if (participants.length === 0)
			return c.json({ error: "external_speaker_unknown" }, 409);
		if (extra) {
			const admission = await MeetingBotLaunchAdmit(extra, {
				meeting,
				nowIso: deps.clock.nowIso(),
			});
			if (!admission.admitted) return errorResponse(c, admission.reason, 403);
		}
		if (
			(await deps.meetings.claimLaunch(meeting.id, deps.clock.nowIso())) !==
			"claimed"
		)
			return errorResponse(c, "conflict", 409);
		meeting.status = "waitingAdmission";
		const { MeetingBotLaunchBuild } = await import(
			"../../../domain/usecase/MeetingBotLaunchBuild"
		);
		try {
			return c.json(
				MeetingBotLaunchBuild({
					account: deps.meetingBotAccount,
					...(deps.meetingBotAddress
						? { accountEmail: deps.meetingBotAddress }
						: {}),
					meeting,
					facilitator,
					tenant,
					users: await deps.users.listByTenant(tenant.id),
					participants,
				}),
			);
		} catch (error) {
			if (extra) await extra.meetingMinuteReservations.release(meeting.id);
			throw error;
		}
	});
	r.get("/bot/meetings/:id/camera-image", async (c) => {
		if (!botAuthorized(c)) return errorResponse(c, "unauthenticated", 401);
		const tenantError = await requireBotTenant(c);
		if (tenantError) return tenantError;
		const meeting = await deps.meetings.findById(c.req.param("id"));
		if (!meeting?.facilitatorId) return errorResponse(c, "notFound", 404);
		const facilitator = await deps.facilitators.findById(meeting.facilitatorId);
		if (
			!facilitator ||
			facilitator.tenantId !== meeting.tenantId ||
			!facilitator.cameraImageKey
		)
			return errorResponse(c, "notFound", 404);
		const stored = await deps.objectStorage.get(
			facilitator.cameraImageKey,
			null,
		);
		if (!stored) return errorResponse(c, "notFound", 404);
		return c.body(stored.body, 200, {
			"content-type": stored.contentType,
			"x-content-type-options": "nosniff",
		});
	});
	r.put("/bot/meetings/:id/camera-image-unavailable", async (c) => {
		if (!botAuthorized(c)) return errorResponse(c, "unauthenticated", 401);
		const tenantError = await requireBotTenant(c);
		if (tenantError) return tenantError;
		const b = await readJson(c);
		const reason = String(b.reason);
		if (
			!(MeetingCameraImageUnavailableReasons as readonly string[]).includes(
				reason,
			)
		)
			return errorResponse(c, "invalidReason", 400);
		const result = await deps.meetings.saveCameraImageUnavailableReason(
			c.req.param("id"),
			reason as (typeof MeetingCameraImageUnavailableReasons)[number],
		);
		if (result === "notFound") return errorResponse(c, "notFound", 404);
		return c.json({ cameraImageUnavailableReason: reason });
	});
	r.put("/bot/meetings/:id/status", async (c) => {
		if (!botAuthorized(c)) return errorResponse(c, "unauthenticated", 401);
		const tenantError = await requireBotWrite(c);
		if (tenantError) return tenantError;
		const m = await deps.meetings.findById(c.req.param("id"));
		if (!m) return errorResponse(c, "notFound", 404);
		const b = await readJson(c);
		const requestedStatus = String(b.status);
		if (
			!(MeetingBotReportableStatuses as readonly string[]).includes(
				requestedStatus,
			)
		)
			return errorResponse(c, "invalidStatus", 400);
		const result = await deps.meetings.saveLiveStatus(
			m.id,
			requestedStatus as typeof m.status,
		);
		const currentMeeting = await deps.meetings.findById(m.id);
		if (!currentMeeting) return errorResponse(c, "conflict", 409);
		if (result === "leftUnchanged" && currentMeeting.status !== requestedStatus)
			return errorResponse(c, "conflict", 409);
		if (
			(MeetingTerminalStatuses as readonly string[]).includes(requestedStatus)
		)
			await MeetingRecordsDelete(
				{
					meetingRecords: deps.meetingRecords,
					objectStorage: deps.objectStorage,
				},
				m.id,
			);
		return c.json({ status: currentMeeting.status });
	});
	r.put("/bot/meetings/:id/result", async (c) => {
		if (!botAuthorized(c)) return errorResponse(c, "unauthenticated", 401);
		const tenantError = await requireBotWrite(c);
		if (tenantError) return tenantError;
		const m = await deps.meetings.findById(c.req.param("id"));
		if (!m) return errorResponse(c, "notFound", 404);
		const b = await readJson(c);
		const currentMeeting = await deps.meetings.findById(c.req.param("id"));
		if (!currentMeeting) return errorResponse(c, "conflict", 409);
		m.status = currentMeeting.status;
		const noConsentLog =
			b.voiceConsentJsonl === null ||
			b.voiceConsentJsonl === undefined ||
			(typeof b.voiceConsentJsonl === "string" &&
				b.voiceConsentJsonl.trim() === "");
		if (
			!(
				[
					"askingConsent",
					"recordingAndTranscribing",
					"transcribing",
					"refused",
					"stoppedAndDeleted",
				].includes(m.status) ||
				(m.status === "waitingAdmission" && noConsentLog)
			)
		)
			return errorResponse(c, "conflict", 409);
		const consent =
			typeof b.voiceConsentJsonl === "string"
				? MeetingVoiceConsentParse(b.voiceConsentJsonl)
				: [];
		const transcript =
			typeof b.meetStreamJsonl === "string"
				? MeetingCaptionLinesParse(b.meetStreamJsonl).map((l, i) => ({
						...l,
						meetingId: m.id,
						sequence: i + 1,
					}))
				: [];
		const existingRecording = await deps.meetingRecords.findRecording(m.id);
		if (existingRecording && typeof b.durationSeconds === "number")
			await deps.meetingRecords.saveRecordingDuration(m.id, b.durationSeconds);
		const result = await MeetingResultReceive(
			{
				meetings: deps.meetings,
				meetingRecords: deps.meetingRecords,
				objectStorage: deps.objectStorage,
				minutesDraftGenerator: deps.minutesDraftGenerator,
				clock: deps.clock,
			},
			{
				meeting: m,
				consents: consent,
				transcript,
				exitCode:
					noConsentLog && b.admitted === true ? 0 : Number(b.exitCode ?? 1),
				admitted: b.admitted === true,
				recordingReceived:
					(await deps.meetingRecords.findRecording(m.id)) !== null,
				durationSeconds:
					typeof b.durationSeconds === "number" ? b.durationSeconds : null,
			},
		);
		return c.json(result);
	});
	r.get("/bot/meetings/due", async (c) => {
		if (!botAuthorized(c)) return errorResponse(c, "unauthenticated", 401);
		const tenant = await deps.tenants.findBySlug(
			c.req.query("tenantSlug") ?? "",
		);
		if (!tenant) return c.json({ meetings: [] });
		if (tenant.status === "stopped") return errorResponse(c, "forbidden", 403);
		const before = c.req.query("before") ?? deps.clock.nowIso();
		const rows = (await deps.meetings.listByTenant(tenant.id))
			.filter(
				(m) =>
					m.status === "scheduled" &&
					m.startsAt <= before &&
					m.endsAt > deps.clock.nowIso(),
			)
			.map((m) => ({ id: m.id, startsAt: m.startsAt }));
		return c.json({ meetings: rows });
	});
	return r;
}
