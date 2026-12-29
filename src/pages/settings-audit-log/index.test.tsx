import { render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SettingsAuditLogPage from "./index";

const json = (body: unknown) =>
	new Response(JSON.stringify(body), {
		status: 200,
		headers: { "content-type": "application/json" },
	});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe("audit log page period", () => {
	it("sends no upper bound for a period that ends now, so a browser clock behind the server cannot hide the newest entries", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-12-01T00:00:00.000Z"));
		const fetchMock = vi.fn((input: RequestInfo | URL) => {
			const url = String(input);
			if (url.startsWith("/api/tenant/audit-logs"))
				return Promise.resolve(json({ items: [], nextCursor: null }));
			return Promise.resolve(json({ users: [] }));
		});
		vi.stubGlobal("fetch", fetchMock);
		render(<SettingsAuditLogPage />);
		await waitFor(() =>
			expect(
				fetchMock.mock.calls.some(([input]) =>
					String(input).startsWith("/api/tenant/audit-logs"),
				),
			).toBe(true),
		);
		const auditLogUrl = String(
			fetchMock.mock.calls.find(([input]) =>
				String(input).startsWith("/api/tenant/audit-logs"),
			)?.[0],
		);
		const query = new URL(auditLogUrl, "http://localhost").searchParams;
		expect(query.get("from")).toBe("2026-11-01T00:00:00.000Z");
		expect(query.has("to")).toBe(false);
	});
});
