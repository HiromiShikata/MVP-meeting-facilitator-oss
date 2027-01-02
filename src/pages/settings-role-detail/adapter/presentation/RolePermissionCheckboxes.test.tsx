import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import RolePermissionCheckboxes from "./RolePermissionCheckboxes";
const labels = [
	"会議の記録を見る",
	"議事録を直して確定する",
	"会議の記録を削除する",
	"ファシリテーターを管理する",
	"組織とユーザーを管理する",
	"ロールを管理する",
	"テナントの設定を変える",
];
describe("RolePermissionCheckboxes contract", () => {
	it("renders fixed role permissions as disabled", () => {
		render(
			<RolePermissionCheckboxes
				permissions={labels.map((label, index) => ({
					key: `permission-${index}`,
					label,
					checked: true,
				}))}
				disabled={true}
				onChange={() => {}}
			/>,
		);
		expect(screen.getAllByRole("checkbox")).toHaveLength(7);
		for (const label of labels)
			expect(screen.getByLabelText(label)).toBeDisabled();
	});

	it("renders created role permissions as enabled", () => {
		render(
			<RolePermissionCheckboxes
				permissions={labels.map((label, index) => ({
					key: `permission-${index}`,
					label,
					checked: false,
				}))}
				disabled={false}
				onChange={() => {}}
			/>,
		);
		for (const label of labels)
			expect(screen.getByLabelText(label)).toBeEnabled();
	});

	it("keeps each checkbox and its visible label in one horizontal row", () => {
		render(
			<RolePermissionCheckboxes
				permissions={[
					{ key: "view", label: "会議の記録を見る", checked: true },
				]}
				disabled={false}
				onChange={() => {}}
			/>,
		);
		const row = screen.getByLabelText("会議の記録を見る").parentElement;
		expect(row).toHaveStyle({ display: "flex", alignItems: "center" });
	});
});
