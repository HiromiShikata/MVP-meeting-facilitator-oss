import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import UserInviteDialog from "./UserInviteDialog";

describe("user invite dialog layout", () => {
	it("labels every input, and holds the submit and cancel buttons in the form", () => {
		const { container } = render(
			<UserInviteDialog
				roles={[{ id: "role-viewer", name: "閲覧担当" }]}
				organizations={[{ id: "org-main", name: "本社" }]}
				onSubmit={vi.fn()}
				onCancel={vi.fn()}
			/>,
		);
		const form = container.querySelector("form");
		expect(form).not.toBeNull();
		for (const label of ["氏名", "メール", "ロール", "見られる組織"]) {
			expect(screen.getByLabelText(label)).toBeInTheDocument();
		}
		expect(
			screen.getByRole("combobox", { name: "ロール" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("combobox", { name: "見られる組織" }),
		).toBeInTheDocument();
		const invite = screen.getByRole("button", { name: "招待" });
		const cancel = screen.getByRole("button", { name: "キャンセル" });
		expect(form).toContainElement(invite);
		expect(form).toContainElement(cancel);
		expect(invite).toHaveAttribute("type", "submit");
		expect(cancel).toHaveAttribute("type", "button");
	});
});
