import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import PricingPlanCard from "./pricing/adapter/presentation/PricingPlanCard";
import { signUpDocumentsFrom } from "./sign-up/domain/SignUp";
import { TERMS_DOCUMENT_TITLES } from "./terms-document/domain/termsDocumentCatalog";

const legalLabel = "特定商取引法に基づく表示";

describe("paid sign-up legal label", () => {
	it("uses the required label in document titles, sign-up documents and pricing links", () => {
		expect(TERMS_DOCUMENT_TITLES.specifiedCommercialTransactions).toBe(
			legalLabel,
		);
		expect(
			signUpDocumentsFrom([
				{
					kind: "termsOfService",
					id: "terms-1",
					markdownBody: "x",
					effectiveFromIso: "2026-12-01T00:00:00Z",
				},
				{
					kind: "privacyPolicy",
					id: "privacy-1",
					markdownBody: "x",
					effectiveFromIso: "2026-12-01T00:00:00Z",
				},
				{
					kind: "specifiedCommercialTransactions",
					id: "commercial-1",
					markdownBody: "x",
					effectiveFromIso: "2026-12-01T00:00:00Z",
				},
			])?.[2]?.label,
		).toBe(legalLabel);
		render(
			<PricingPlanCard
				productName="MVP 会議ファシリテーター"
				plan={{
					id: "plan-monthly",
					monthlyAmountIncludingTaxYen: 54780,
					monthlyAmountExcludingTaxYen: 49800,
					taxAmountYen: 4980,
					includedMeetingMinutes: 2550,
				}}
			/>,
		);
		expect(screen.getByRole("link", { name: legalLabel })).toHaveAttribute(
			"href",
			"/legal/commercial-transactions",
		);
	});
});
