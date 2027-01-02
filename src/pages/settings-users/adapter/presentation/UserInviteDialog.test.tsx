import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import UserInviteDialog from "./UserInviteDialog";

describe("UserInviteDialog contract", () => {
	it("requires name, email, role, and viewable organization", () => {
		const onSubmit = vi.fn();
		render(
			<UserInviteDialog
				roles={[{ id: "role-owner", name: "Owner" }]}
				organizations={[{ id: "organization-root", name: "架空商事株式会社" }]}
				onSubmit={onSubmit}
				onCancel={vi.fn()}
			/>,
		);
		expect(screen.getByLabelText("氏名")).toBeInTheDocument();
		expect(screen.getByLabelText("メール")).toBeInTheDocument();
		expect(screen.getByLabelText("ロール")).toBeInTheDocument();
		expect(screen.getByLabelText("見られる組織")).toBeInTheDocument();
		fireEvent.change(screen.getByLabelText("氏名"), {
			target: { value: "白石美咲" },
		});
		fireEvent.change(screen.getByLabelText("メール"), {
			target: { value: "shiraishi.misaki@kakuu.example" },
		});
		fireEvent.click(screen.getByRole("button", { name: "招待" }));
		expect(onSubmit).toHaveBeenCalled();
	});
});
