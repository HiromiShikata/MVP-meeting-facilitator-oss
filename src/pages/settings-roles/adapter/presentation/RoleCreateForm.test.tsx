import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import RoleCreateForm from "./RoleCreateForm";

describe("RoleCreateForm contract", () => {
	it("submits the role name", () => {
		const onSubmit = vi.fn();
		render(<RoleCreateForm onSubmit={onSubmit} />);
		fireEvent.change(screen.getByLabelText("名前"), {
			target: { value: "会議記録閲覧" },
		});
		fireEvent.click(screen.getByRole("button", { name: "保存" }));
		expect(onSubmit).toHaveBeenCalledWith({ name: "会議記録閲覧" });
	});
});
