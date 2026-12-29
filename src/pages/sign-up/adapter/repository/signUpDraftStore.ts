import type { SignUpDraft } from "../../domain/SignUp";

let draft: SignUpDraft | null = null;

export function readSignUpDraft(): SignUpDraft | null {
	return draft;
}

export function writeSignUpDraft(next: SignUpDraft) {
	draft = next;
}
