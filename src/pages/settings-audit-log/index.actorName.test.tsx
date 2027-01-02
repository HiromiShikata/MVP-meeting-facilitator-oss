import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SettingsAuditLogPage from "./index";

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});

const auditItem = (
	id: string,
	userId: string | null,
	userName: string | null,
) => ({
	id,
	userId,
	action: "userUpdate",
	targetType: "user",
	targetId: null,
	occurredAtIso: "2026-12-01T00:00:00.000Z",
	clientIp: null,
	userName,
});

const actorCell = (_id: string) =>
	document.querySelector('td[data-label="利用者"]');

function stubFetch(
	items: ReturnType<typeof auditItem>[],
	usersResponse: () => Promise<Response>,
) {
	vi.stubGlobal(
		"fetch",
		vi.fn((input: RequestInfo | URL) => {
			const url = String(input);
			if (url.startsWith("/api/tenant/audit-logs"))
				return Promise.resolve(json({ items, nextCursor: null }));
			if (url.startsWith("/api/users")) return usersResponse();
			return new Promise<Response>(() => undefined);
		}),
	);
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("audit log actor names for a viewer without the user list", () => {
	it("shows the acting user's name from the first render while the user list is still pending", async () => {
		stubFetch(
			[auditItem("log-actor", "user-actor", "Actor Name")],
			() => new Promise<Response>(() => undefined),
		);
		render(<SettingsAuditLogPage />);
		await waitFor(() => expect(actorCell("log-actor")).not.toBeNull());
		expect(actorCell("log-actor")?.textContent).toBe("Actor Name");
		expect(screen.queryByText("不明な利用者")).toBeNull();
	});

	it("shows the acting user's name when the user list is forbidden", async () => {
		stubFetch([auditItem("log-actor", "user-actor", "Actor Name")], () =>
			Promise.resolve(json({ error: { code: "forbidden" } }, 403)),
		);
		render(<SettingsAuditLogPage />);
		await waitFor(() => expect(actorCell("log-actor")).not.toBeNull());
		expect(actorCell("log-actor")?.textContent).toBe("Actor Name");
	});

	it("shows the unknown-user label only for a row whose user no longer exists", async () => {
		stubFetch([auditItem("log-deleted", "user-deleted", null)], () =>
			Promise.resolve(json({ users: [] })),
		);
		render(<SettingsAuditLogPage />);
		await waitFor(() => expect(actorCell("log-deleted")).not.toBeNull());
		expect(actorCell("log-deleted")?.textContent).toBe("不明な利用者");
	});

	it("keeps the audit list and the user filter usable when the user list is forbidden", async () => {
		stubFetch([auditItem("log-actor", "user-actor", "Actor Name")], () =>
			Promise.resolve(json({ error: { code: "forbidden" } }, 403)),
		);
		render(<SettingsAuditLogPage />);
		const filter = await screen.findByLabelText("利用者");
		await waitFor(() => expect(actorCell("log-actor")).not.toBeNull());
		fireEvent.change(filter, { target: { value: "" } });
		expect(screen.queryByText("監査ログを読み込めませんでした")).toBeNull();
		expect(filter).toBeInTheDocument();
	});
});
