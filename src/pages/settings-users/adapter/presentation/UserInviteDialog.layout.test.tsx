import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import UserInviteDialog from "./UserInviteDialog";

describe("user invite dialog layout", () => {
	it("uses the shared form, select and button row with cancel as the secondary button", () => {
		const { container } = render(
			<UserInviteDialog
				roles={[{ id: "role-viewer", name: "閲覧担当" }]}
				organizations={[{ id: "org-main", name: "本社" }]}
				onSubmit={vi.fn()}
				onCancel={vi.fn()}
			/>,
		);
		const form = container.querySelector("form");
		expect(form).toHaveClass("form-stack");
		for (const label of ["氏名", "メール", "ロール", "見られる組織"]) {
			const control = screen.getByLabelText(label);
			expect(control.id).not.toBe("");
		}
		expect(screen.getByLabelText("ロール")).toHaveClass("ui-select");
		expect(screen.getByLabelText("見られる組織")).toHaveClass("ui-select");
		const invite = screen.getByRole("button", { name: "招待" });
		const cancel = screen.getByRole("button", { name: "キャンセル" });
		expect(invite).toHaveClass("ui-button-primary");
		expect(cancel).toHaveClass("ui-button-secondary");
		expect(invite.parentElement).toHaveClass("dialog-actions");
		expect(cancel.parentElement).toBe(invite.parentElement);
	});
});
