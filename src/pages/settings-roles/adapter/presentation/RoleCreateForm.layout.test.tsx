import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import RoleCreateForm from "./RoleCreateForm";

describe("role create form layout", () => {
	it("uses the shared form stack, field label and primary save button", () => {
		const { container } = render(<RoleCreateForm onSubmit={vi.fn()} />);
		expect(container.querySelector("form")).toHaveClass("form-stack");
		expect(screen.getByLabelText("名前").id).not.toBe("");
		expect(screen.getByRole("button", { name: "保存" })).toHaveClass(
			"ui-button-primary",
		);
	});
});
