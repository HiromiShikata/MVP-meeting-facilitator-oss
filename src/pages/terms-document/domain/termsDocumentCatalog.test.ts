import { describe, expect, it } from "vitest";
import { TERMS_DOCUMENT_KIND_BY_PATH } from "./termsDocumentCatalog";

describe("terms document path to kind map", () => {
	const cases = [
		{ path: "/terms", kind: "termsOfService" },
		{ path: "/privacy", kind: "privacyPolicy" },
		{
			path: "/legal/commercial-transactions",
			kind: "specifiedCommercialTransactions",
		},
	] as const;

	it.each(cases)("maps $path to $kind", ({ path, kind }) => {
		expect(TERMS_DOCUMENT_KIND_BY_PATH[path]).toBe(kind);
	});

	it("maps exactly the three document paths", () => {
		expect(Object.keys(TERMS_DOCUMENT_KIND_BY_PATH).sort()).toEqual(
			cases.map(({ path }) => path).sort(),
		);
	});
});
