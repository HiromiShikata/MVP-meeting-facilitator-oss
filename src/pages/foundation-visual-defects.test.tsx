import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import HeaderUserMenu from "./app-shell/adapter/presentation/HeaderUserMenu";
import MeetingDetailPresentation from "./meeting-detail/adapter/presentation/MeetingDetailPresentation";

const styleText = readFileSync("src/style.css", "utf8");

describe("mobile and visual regression contracts", () => {
	it("names the compact user-menu trigger ユーザー", () => {
		render(
			<HeaderUserMenu
				userName="青山花子"
				compact
				onAccount={() => {}}
				onLogout={() => {}}
			/>,
		);

		expect(screen.getByRole("button", { name: "ユーザー" })).toBeVisible();
	});

	it("does not add a duplicate 同意 label with a pseudo-element", () => {
		expect(styleText).not.toContain(
			'.detail-tabs button[aria-label="同意"]::before',
		);
	});

	it("keeps transcript time and speaker on the first mobile line", () => {
		render(
			<MeetingDetailPresentation
				meeting={{
					title: "会議",
					startsAt: "2026-12-25T09:00:00Z",
					endsAt: "2026-12-25T10:00:00Z",
					statusLabel: "完了",
					participantCount: 2,
				}}
				minutes={null}
				transcript={[
					{
						spokenAt: "2026-12-25T09:00:00Z",
						speaker: "青山花子",
						text: "本日の議題です",
					},
				]}
				consents={[]}
				canEditMinutes={false}
				canDelete={false}
				onSave={() => {}}
				onDraft={() => {}}
				onDelete={() => {}}
				initialTab="transcript"
			/>,
		);

		const row = document.querySelector(".transcript-row");
		expect(row).not.toBeNull();
		expect(styleText).toMatch(
			/@media \(max-width: 900px\)[\s\S]*?\.transcript-row\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*max-content max-content;/,
		);
		expect(styleText).toMatch(
			/\.transcript-row > span:last-child\s*\{[^}]*grid-column:\s*1 \/ -1;/,
		);
	});

	it("styles table links as plain text while retaining their link element", () => {
		for (const selector of [
			".tenant-list-table a",
			".meeting-table a",
			".facilitator-table a",
			".ui-table a",
		]) {
			expect(styleText).toContain(selector);
		}
		expect(styleText).toMatch(/color:\s*inherit;\s*text-decoration:\s*none;/);
	});

	it("gives mobile meeting-setting values a shrinkable full-width field", () => {
		expect(styleText).toContain(".facilitator-detail-form .progression-input");
		expect(styleText).toMatch(
			/\.facilitator-detail-form \.progression-input\s*\{[^}]*width:\s*100%;[^}]*min-width:\s*0;/,
		);
	});
});
