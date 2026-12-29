import type { TermsDocumentVersion } from "../../../domain/entity/TermsDocumentVersion";

export type TermsCurrentResponse = { versions: TermsDocumentVersion[] };

export type TermsDocumentReadState =
	| { status: "loading" }
	| { status: "ready"; version: TermsDocumentVersion }
	| { status: "notPublished" }
	| { status: "forbidden" }
	| { status: "error"; httpStatus: number | null };
