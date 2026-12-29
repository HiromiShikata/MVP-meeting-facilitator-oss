import { LoadingStatus, ProductBrand } from "../../../../components/ui";

export type AppShellLoadingFrameProps = { productName: string };

export default function AppShellLoadingFrame({
	productName,
}: AppShellLoadingFrameProps) {
	return (
		<div className="app-shell app-shell-loading">
			<header className="header-bar">
				<ProductBrand productName={productName} />
			</header>
			<aside aria-hidden="true" />
			<main className="page-content">
				<LoadingStatus />
			</main>
		</div>
	);
}
