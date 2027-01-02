import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button, type ButtonVariant } from "./index";
import "../../style.css";

afterEach(() => {
	cleanup();
});

function looksOf(variant: ButtonVariant) {
	render(<Button variant={variant}>操作</Button>);
	const element = screen.getByRole("button");
	const style = getComputedStyle(element);
	const look = {
		className: element.className,
		backgroundColor: style.backgroundColor,
		color: style.color,
		borderColor: style.borderColor,
	};
	cleanup();
	return JSON.stringify(look);
}

describe("Button variant", () => {
	it("tells the primary, secondary and danger-outline variants apart in the rendered element", () => {
		const looks = [
			looksOf("primary"),
			looksOf("secondary"),
			looksOf("danger-outline"),
		];
		expect(new Set(looks).size).toBe(3);
	});
});

describe("Button native props", () => {
	it.each([
		{ type: "submit", disabled: false },
		{ type: "button", disabled: true },
		{ type: "reset", disabled: false },
	] as const)(
		"passes type $type and disabled $disabled to the button element",
		({ type, disabled }) => {
			render(
				<Button type={type} disabled={disabled}>
					保存
				</Button>,
			);
			const element = screen.getByRole("button") as HTMLButtonElement;
			expect(element.getAttribute("type")).toBe(type);
			expect(element.disabled).toBe(disabled);
		},
	);

	it("calls onClick once when an enabled button is clicked", () => {
		const onClick = vi.fn();
		render(<Button onClick={onClick}>保存</Button>);
		fireEvent.click(screen.getByRole("button"));
		expect(onClick).toHaveBeenCalledTimes(1);
	});

	it("does not call onClick when a disabled button is clicked", () => {
		const onClick = vi.fn();
		render(
			<Button disabled onClick={onClick}>
				保存
			</Button>,
		);
		fireEvent.click(screen.getByRole("button"));
		expect(onClick).not.toHaveBeenCalled();
	});
});
