import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TenantCreateForm from "./TenantCreateForm";

describe("tenant create form layout", () => {
	it("labels every field and holds the save button inside the form", () => {
		const { container } = render(<TenantCreateForm onSubmit={vi.fn()} />);
		const form = container.querySelector("form");
		expect(form).not.toBeNull();
		for (const label of [
			"会社名",
			"英字名",
			"Owner の氏名",
			"Owner のメール",
		]) {
			expect(screen.getByLabelText(label)).toBeInTheDocument();
		}
		expect(form).toContainElement(screen.getByRole("button", { name: "保存" }));
	});
});
