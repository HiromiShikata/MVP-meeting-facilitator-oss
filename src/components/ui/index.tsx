import * as React from "react";
import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as DropdownPrimitive from "@radix-ui/react-dropdown-menu";
import { Check, ChevronDown, X } from "lucide-react";
import { usePaidSignUpEnabled } from "./paidSignUpFlag";

const cn = (...v: Array<string | undefined | false>) =>
	v.filter(Boolean).join(" ");
export type ButtonVariant = "primary" | "secondary" | "danger-outline";
export const Button = React.forwardRef<
	HTMLButtonElement,
	React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }
>(({ className, variant, ...p }, ref) => (
	<button
		ref={ref}
		className={cn(
			"ui-button",
			variant !== undefined && `ui-button-${variant}`,
			className,
		)}
		{...p}
		style={
			variant === undefined
				? { backgroundColor: "#1b2a41", color: "#fff", ...p.style }
				: variant === "primary"
					? {
							backgroundColor: "var(--color-primary, #1b2a41)",
							color: "var(--color-on-primary, #ffffff)",
							...p.style,
						}
					: p.style
		}
	/>
));
Button.displayName = "Button";
export const Input = React.forwardRef<
	HTMLInputElement,
	React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...p }, ref) => (
	<input ref={ref} className={cn("ui-input", className)} {...p} />
));
Input.displayName = "Input";
export const Label = React.forwardRef<
	HTMLLabelElement,
	React.LabelHTMLAttributes<HTMLLabelElement>
>(({ className, htmlFor, children, ...p }, ref) =>
	htmlFor ? (
		<label
			ref={ref}
			className={cn("ui-label", className)}
			htmlFor={htmlFor}
			style={{ display: "grid", gap: "6px", ...p.style }}
			{...p}
		>
			{children}
		</label>
	) : (
		<span
			className={cn("ui-label", className)}
			style={{ display: "grid", gap: "6px", ...p.style }}
		>
			{children}
		</span>
	),
);
Label.displayName = "Label";
export const Checkbox = React.forwardRef<
	React.ElementRef<typeof CheckboxPrimitive.Root>,
	React.ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>
>(({ className, ...p }, ref) => (
	<CheckboxPrimitive.Root
		ref={ref}
		className={cn("ui-checkbox", className)}
		{...p}
	>
		<CheckboxPrimitive.Indicator>
			<Check size={14} />
		</CheckboxPrimitive.Indicator>
	</CheckboxPrimitive.Root>
));
Checkbox.displayName = "Checkbox";
export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export function DialogContent({
	children,
	...p
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>) {
	return (
		<DialogPrimitive.Portal>
			<DialogPrimitive.Overlay className="ui-overlay" />
			<DialogPrimitive.Content className="ui-dialog" {...p}>
				{children}
				<DialogPrimitive.Close className="ui-dialog-close" aria-label="閉じる">
					<X size={16} />
				</DialogPrimitive.Close>
			</DialogPrimitive.Content>
		</DialogPrimitive.Portal>
	);
}
export const DialogTitle = DialogPrimitive.Title;
export const DialogDescription = DialogPrimitive.Description;
export const DropdownMenu = DropdownPrimitive.Root;
export const DropdownMenuTrigger = DropdownPrimitive.Trigger;
export const DropdownMenuContent = (
	p: React.ComponentPropsWithoutRef<typeof DropdownPrimitive.Content>,
) => (
	<DropdownPrimitive.Portal>
		<DropdownPrimitive.Content className="ui-menu" {...p} />
	</DropdownPrimitive.Portal>
);
export const DropdownMenuItem = (
	p: React.ComponentPropsWithoutRef<typeof DropdownPrimitive.Item>,
) => <DropdownPrimitive.Item className="ui-menu-item" {...p} />;
export const Table = ({
	className,
	...p
}: React.TableHTMLAttributes<HTMLTableElement>) => (
	<table className={cn("ui-table", className)} {...p} />
);
export const Card = ({
	className,
	...p
}: React.HTMLAttributes<HTMLDivElement>) => (
	<section className={cn("ui-card", className)} {...p} />
);
export const Alert = ({
	className,
	...p
}: React.HTMLAttributes<HTMLDivElement>) => (
	<div role="alert" className={cn("ui-alert", className)} {...p} />
);
export type BadgeTone = "neutral" | "success" | "danger";
export const Badge = ({
	className,
	tone,
	...p
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) => (
	<span
		className={cn(
			"ui-badge",
			tone !== undefined && `ui-badge-${tone}`,
			className,
		)}
		{...p}
	/>
);
export const Select = (p: React.SelectHTMLAttributes<HTMLSelectElement>) => (
	<select className="ui-select" {...p} />
);
export const Tabs = ({
	className,
	...p
}: React.HTMLAttributes<HTMLDivElement>) => (
	<div className={cn("ui-tabs", className)} {...p} />
);
export const Sheet = Dialog;
export const SheetTrigger = DialogTrigger;
export const SheetContent = DialogContent;
export const Tooltip = ({ children }: { children: React.ReactNode }) => (
	<>{children}</>
);
export function SectionCard({
	title,
	children,
}: {
	title: string;
	children: React.ReactNode;
}) {
	const titleId = React.useId();
	return (
		<Card aria-labelledby={titleId}>
			<h2 id={titleId} className="ui-card-title">
				{title}
			</h2>
			{children}
		</Card>
	);
}
export const SectionCardColumns = ({
	children,
}: {
	children: React.ReactNode;
}) => <div className="ui-card-columns">{children}</div>;
export const LoadingStatus = () =>
	usePaidSignUpEnabled() ? (
		<div role="status" className="ui-loading">
			<span className="ui-loading-spinner" aria-hidden="true" />
			読み込み中
		</div>
	) : (
		<p>読み込み中</p>
	);
export const LabelValueList = ({
	items,
	stackOnNarrow = false,
}: {
	items: ReadonlyArray<{ label: string; value: React.ReactNode }>;
	stackOnNarrow?: boolean;
}) => (
	<dl
		className={cn(
			"ui-label-value-list",
			stackOnNarrow && "ui-label-value-list-stacked",
		)}
	>
		{items.map((item) => (
			<div key={item.label} className="ui-label-value-row">
				<dt>{item.label}</dt>
				<dd>{item.value}</dd>
			</div>
		))}
	</dl>
);
export function ProgressBar({
	label,
	value,
	max,
	valueText,
	remainingText,
}: {
	label: string;
	value: number;
	max: number;
	valueText: string;
	remainingText?: string;
}) {
	const current = Math.min(Math.max(value, 0), max);
	return (
		<div>
			<div className="ui-progress-caption">
				<span>{valueText}</span>
				{remainingText && <strong>{remainingText}</strong>}
			</div>
			<div
				role="progressbar"
				className="ui-progress-track"
				aria-label={label}
				aria-valuemin={0}
				aria-valuemax={max}
				aria-valuenow={current}
				aria-valuetext={valueText}
			>
				<span
					className="ui-progress-fill"
					style={{ width: `${max > 0 ? (current / max) * 100 : 0}%` }}
				/>
			</div>
		</div>
	);
}
export const ProductBrand = ({ productName }: { productName: string }) => (
	<div className="ui-brand">
		<span className="ui-brand-mark" aria-hidden="true">
			{productName.slice(0, 1)}
		</span>
		<strong>{productName}</strong>
	</div>
);
export const PublicPageLayout = ({
	productName,
	width,
	children,
}: {
	productName: string;
	width: "narrow" | "wide";
	children: React.ReactNode;
}) => (
	<div className="public-page">
		<header className="public-header">
			<ProductBrand productName={productName} />
		</header>
		<main className={cn("public-main", `public-main-${width}`)}>
			{children}
		</main>
	</div>
);
export const PageHeading = ({
	title,
	badge,
}: {
	title: string;
	badge?: React.ReactNode;
}) => (
	<div className="page-heading">
		<h1>{title}</h1>
		{badge}
	</div>
);
export { ChevronDown };
