import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TenantSettingsForm from "./TenantSettingsForm";

describe("TenantSettingsForm contract", () => {
	it("has company and retention fields but no slug identifier", () => {
		render(
			<TenantSettingsForm
				companyName="架空商事株式会社"
				retentionDays={90}
				onSubmit={vi.fn()}
			/>,
		);
		expect(screen.getByLabelText("会社名")).toBeInTheDocument();
		expect(screen.getByLabelText("会社名")).toHaveValue("架空商事株式会社");
		expect(screen.getByLabelText("記録の保存期間")).toHaveValue("90");
		expect(screen.getByRole("button", { name: "保存" })).toBeInTheDocument();
		expect(screen.queryByLabelText(/英字名|識別子/)).not.toBeInTheDocument();
	});
});
