import * as DialogPrimitive from "@radix-ui/react-dialog";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";

const warmUpDomTestingRuntime = () => {
	render(
		createElement(
			"main",
			null,
			createElement("h1", null, "warm-up heading"),
			createElement(
				"nav",
				null,
				createElement("a", { href: "/" }, "warm-up link"),
			),
			createElement("button", { type: "button" }, "warm-up button"),
			createElement(
				"label",
				null,
				"warm-up field",
				createElement("input", { type: "text" }),
			),
			createElement("input", {
				type: "checkbox",
				"aria-label": "warm-up checkbox",
			}),
			createElement(
				"table",
				null,
				createElement(
					"tbody",
					null,
					createElement("tr", null, createElement("td", null, "warm-up cell")),
				),
			),
			createElement(
				DialogPrimitive.Root,
				{ defaultOpen: true, modal: false },
				createElement(
					DialogPrimitive.Content,
					{ "aria-describedby": undefined },
					createElement(DialogPrimitive.Title, null, "warm-up dialog"),
				),
			),
		),
	);
	for (const role of [
		"heading",
		"link",
		"button",
		"textbox",
		"checkbox",
		"row",
		"dialog",
	]) {
		screen.getAllByRole(role, { hidden: true, name: /warm-up/ });
	}
	screen.getByRole("dialog", { name: "warm-up dialog" });
	screen.getByText("warm-up cell");
	fireEvent.click(screen.getByText("warm-up button"));
	cleanup();
	render(
		createElement(
			DialogPrimitive.Root,
			null,
			createElement(DialogPrimitive.Trigger, null, "warm-up trigger"),
			createElement(
				DialogPrimitive.Portal,
				null,
				createElement(DialogPrimitive.Overlay, null),
				createElement(
					DialogPrimitive.Content,
					{ "aria-describedby": undefined },
					createElement(DialogPrimitive.Title, null, "warm-up modal"),
					createElement("input", { type: "file", "aria-label": "warm-up file" }),
				),
			),
		),
	);
	fireEvent.click(screen.getByText("warm-up trigger"));
	fireEvent.change(screen.getByLabelText("warm-up file"), {
		target: { files: [new File(["warm-up"], "warm-up.csv")] },
	});
	cleanup();
};

warmUpDomTestingRuntime();
