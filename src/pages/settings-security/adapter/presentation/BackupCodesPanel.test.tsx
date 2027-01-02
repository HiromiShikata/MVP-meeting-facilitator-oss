import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import BackupCodesPanel from "./BackupCodesPanel";

describe("BackupCodesPanel", () => {
	it("lists every backup code with a copy action and a one-time notice", () => {
		render(<BackupCodesPanel backupCodes={["AAAA-1111", "BBBB-2222"]} />);
		expect(screen.getByText("AAAA-1111")).toBeInTheDocument();
		expect(screen.getByText("BBBB-2222")).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "予備のコード をコピー" }),
		).toBeInTheDocument();
		expect(
			screen.getByText("このコードは一度だけ表示されます"),
		).toBeInTheDocument();
	});
});
