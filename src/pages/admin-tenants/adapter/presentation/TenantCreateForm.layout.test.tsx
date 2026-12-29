import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TenantCreateForm from "./TenantCreateForm";

describe("tenant create form layout", () => {
	it("uses the shared form stack, field labels and primary save button", () => {
		const { container } = render(<TenantCreateForm onSubmit={vi.fn()} />);
		expect(container.querySelector("form")).toHaveClass("form-stack");
		for (const label of [
			"会社名",
			"英字名",
			"Owner の氏名",
			"Owner のメール",
		]) {
			expect(screen.getByLabelText(label).id).not.toBe("");
		}
		expect(screen.getByRole("button", { name: "保存" })).toHaveClass(
			"ui-button-primary",
		);
	});
});
