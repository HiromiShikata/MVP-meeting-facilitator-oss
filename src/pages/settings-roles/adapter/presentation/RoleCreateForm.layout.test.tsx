import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import RoleCreateForm from "./RoleCreateForm";

describe("role create form layout", () => {
	it("labels the name field and holds the save button inside the form", () => {
		const { container } = render(<RoleCreateForm onSubmit={vi.fn()} />);
		const form = container.querySelector("form");
		expect(form).not.toBeNull();
		expect(screen.getByLabelText("名前")).toBeInTheDocument();
		expect(form).toContainElement(screen.getByRole("button", { name: "保存" }));
	});
});
