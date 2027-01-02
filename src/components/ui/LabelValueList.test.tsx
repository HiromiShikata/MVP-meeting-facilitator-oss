import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LabelValueList } from "./index";
import "../../style.css";

afterEach(() => {
	cleanup();
});

describe("LabelValueList", () => {
	it("associates each label term with its value definition in the given order", () => {
		const { container } = render(
			<LabelValueList
				items={[
					{ label: "プラン", value: "Standard" },
					{ label: "月額", value: "9,800 円" },
					{ label: "契約者", value: "青山花子" },
				]}
			/>,
		);
		const terms = screen
			.getAllByRole("term")
			.map((element) => element.textContent);
		const definitions = screen
			.getAllByRole("definition")
			.map((element) => element.textContent);
		expect(terms).toEqual(["プラン", "月額", "契約者"]);
		expect(definitions).toEqual(["Standard", "9,800 円", "青山花子"]);
		const list = container.querySelector("dl");
		expect(list).not.toBeNull();
		expect(within(list as HTMLElement).getAllByRole("term")).toHaveLength(3);
	});

	it("renders a value that is an element inside its definition", () => {
		render(
			<LabelValueList
				items={[
					{
						label: "公開ページ",
						value: <a href="https://example.com/plan">プランを見る</a>,
					},
				]}
			/>,
		);
		const definition = screen.getByRole("definition");
		const link = within(definition).getByRole("link", { name: "プランを見る" });
		expect(link.getAttribute("href")).toBe("https://example.com/plan");
	});
});
