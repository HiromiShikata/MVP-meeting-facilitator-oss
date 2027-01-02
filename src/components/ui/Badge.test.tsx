import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Badge, type BadgeTone } from "./index";
import "../../style.css";

afterEach(() => {
	cleanup();
});

function lookOf(tone: BadgeTone) {
	render(<Badge tone={tone}>状態</Badge>);
	const element = screen.getByText("状態");
	const style = getComputedStyle(element);
	const look = JSON.stringify({
		className: element.className,
		backgroundColor: style.backgroundColor,
		color: style.color,
	});
	cleanup();
	return look;
}

describe("Badge tone", () => {
	it("tells the neutral, success and danger tones apart in the rendered element", () => {
		const looks = [lookOf("neutral"), lookOf("success"), lookOf("danger")];
		expect(new Set(looks).size).toBe(3);
	});
});

describe("Badge text for assistive technology", () => {
	it.each([
		{ tone: "neutral", text: "下書き" },
		{ tone: "success", text: "公開中" },
		{ tone: "danger", text: "停止中" },
	] as const)(
		"exposes the $tone badge text $text to assistive technology",
		({ tone, text }) => {
			render(<Badge tone={tone}>{text}</Badge>);
			const element = screen.getByText(text);
			expect(element.textContent).toBe(text);
			expect(element.closest('[aria-hidden="true"]')).toBeNull();
			cleanup();
		},
	);
});
