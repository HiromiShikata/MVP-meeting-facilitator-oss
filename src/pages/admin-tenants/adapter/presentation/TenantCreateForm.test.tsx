import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import TenantCreateForm from "./TenantCreateForm";

describe("TenantCreateForm contract", () => {
	it("renders tenant creation fields", () => {
		render(<TenantCreateForm onSubmit={() => {}} />);
		expect(screen.getByLabelText("会社名")).toBeInTheDocument();
		expect(screen.getByLabelText("英字名")).toBeInTheDocument();
		expect(screen.getByLabelText("Owner の氏名")).toBeInTheDocument();
		expect(screen.getByLabelText("Owner のメール")).toBeInTheDocument();
	});
});
