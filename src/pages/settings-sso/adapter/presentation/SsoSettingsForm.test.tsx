import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import SsoSettingsForm from "./SsoSettingsForm";

describe("SsoSettingsForm", () => {
	it("saves the SAML connection with the typed values", () => {
		const onSave = vi.fn();
		render(
			<SsoSettingsForm initial={null} errorMessage={null} onSave={onSave} />,
		);
		fireEvent.change(screen.getByLabelText("エンティティ ID"), {
			target: { value: "https://idp.example.com/entity" },
		});
		fireEvent.change(screen.getByLabelText("SSO URL"), {
			target: { value: "https://idp.example.com/sso" },
		});
		fireEvent.change(screen.getByLabelText("証明書"), {
			target: { value: "PEM-TEXT" },
		});
		fireEvent.click(screen.getByLabelText("このテナントで SSO を有効にする"));
		fireEvent.click(screen.getByRole("button", { name: "接続を保存" }));
		expect(onSave).toHaveBeenCalledWith({
			protocol: "saml",
			enabled: true,
			entityId: "https://idp.example.com/entity",
			ssoUrl: "https://idp.example.com/sso",
			certificatePem: "PEM-TEXT",
		});
	});

	it("switches to OpenID Connect and never prefills the client secret", () => {
		const onSave = vi.fn();
		render(
			<SsoSettingsForm
				initial={{
					protocol: "openIdConnect",
					enabled: true,
					issuer: "https://issuer.example.com",
					clientId: "client-1",
					updatedAtIso: "2026-12-28T00:00:00.000Z",
				}}
				errorMessage={null}
				onSave={onSave}
			/>,
		);
		fireEvent.click(screen.getByRole("tab", { name: "OpenID Connect" }));
		expect(screen.getByLabelText("Issuer")).toHaveValue(
			"https://issuer.example.com",
		);
		expect(screen.getByLabelText("クライアント ID")).toHaveValue("client-1");
		const secret = screen.getByLabelText("クライアントシークレット");
		expect(secret).toHaveAttribute("type", "password");
		expect(secret).toHaveValue("");
		fireEvent.change(secret, { target: { value: "new-secret" } });
		fireEvent.click(screen.getByRole("button", { name: "接続を保存" }));
		expect(onSave).toHaveBeenCalledWith({
			protocol: "openIdConnect",
			enabled: true,
			issuer: "https://issuer.example.com",
			clientId: "client-1",
			clientSecret: "new-secret",
		});
	});

	it("sends an empty client secret as keep, without a secret field, and still saves", () => {
		const onSave = vi.fn();
		render(
			<SsoSettingsForm
				initial={{
					protocol: "openIdConnect",
					enabled: false,
					issuer: "https://issuer.example.com",
					clientId: "client-1",
					updatedAtIso: "2026-12-28T00:00:00.000Z",
				}}
				errorMessage={null}
				onSave={onSave}
			/>,
		);
		fireEvent.click(screen.getByLabelText("このテナントで SSO を有効にする"));
		fireEvent.click(screen.getByRole("button", { name: "接続を保存" }));
		expect(onSave).toHaveBeenCalledTimes(1);
		const input = onSave.mock.calls[0][0];
		expect(input).not.toHaveProperty("clientSecret");
		expect(input).toEqual({
			protocol: "openIdConnect",
			enabled: true,
			issuer: "https://issuer.example.com",
			clientId: "client-1",
		});
	});
});
