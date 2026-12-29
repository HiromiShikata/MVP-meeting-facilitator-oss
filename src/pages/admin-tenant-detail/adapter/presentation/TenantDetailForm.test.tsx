import { fireEvent, render, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TenantDetailForm from "./TenantDetailForm";

describe("TenantDetailForm contract", () => {
	it("renders owner and stop controls", () => {
		const { container } = render(
			<TenantDetailForm
				companyName="架空商事株式会社"
				slug="kakuu"
				ownerName="青山花子"
				onSubmit={vi.fn()}
				onStop={() => {}}
			/>,
		);
		const formQueries = within(container.querySelector("form") as HTMLElement);
		expect(formQueries.getByLabelText("会社名")).toHaveValue(
			"架空商事株式会社",
		);
		expect(formQueries.getByLabelText("英字名")).toHaveValue("kakuu");
		expect(formQueries.getByLabelText("Owner")).toHaveValue("青山花子");
		expect(
			formQueries.getByRole("button", { name: "保存" }),
		).toBeInTheDocument();
		expect(
			formQueries.getByRole("button", { name: "利用を停止" }),
		).toBeInTheDocument();
	});

	it("submits the edited company name and slug", async () => {
		const onSubmit = vi.fn();
		const { getByLabelText, getByRole } = render(
			<TenantDetailForm
				companyName="架空商事株式会社"
				slug="kakuu"
				ownerName="青山花子"
				onSubmit={onSubmit}
				onStop={() => {}}
			/>,
		);
		const company = getByLabelText("会社名");
		fireEvent.change(company, { target: { value: "更新後株式会社" } });
		getByRole("button", { name: "保存" }).click();
		expect(onSubmit).toHaveBeenCalledWith("更新後株式会社", "kakuu");
	});
});
