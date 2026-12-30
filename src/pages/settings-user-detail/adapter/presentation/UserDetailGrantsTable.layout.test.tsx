import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import UserDetailGrantsTable from "./UserDetailGrantsTable";

describe("user detail grants layout", () => {
	it("keeps the add button apart from the save and stop row", () => {
		render(<UserDetailGrantsTable grants={[]} onAdd={vi.fn()} />);
		const add = screen.getByRole("button", { name: "ロールを追加" });
		const save = screen.getByRole("button", { name: "保存" });
		expect(save.parentElement).toHaveClass("actions");
		expect(add.parentElement).not.toHaveClass("actions");
		expect(save.parentElement?.parentElement).toBe(add.parentElement);
	});
});
