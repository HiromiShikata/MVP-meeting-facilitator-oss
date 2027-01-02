import { useEffect, useState } from "react";
import { Badge, PageHeading } from "../../components/ui";
import BackupCodesPanel from "./adapter/presentation/BackupCodesPanel";
import TwoFactorDisablePanel from "./adapter/presentation/TwoFactorDisablePanel";
import TwoFactorLoadStatus from "./adapter/presentation/TwoFactorLoadStatus";
import TwoFactorSetupPanel from "./adapter/presentation/TwoFactorSetupPanel";
import TwoFactorStatusSummary from "./adapter/presentation/TwoFactorStatusSummary";
import { toTotpQrCodeDataUrl } from "./adapter/repository/totpQrCodeDataUrl";
import {
	disableTwoFactor,
	enableTwoFactor,
	getTwoFactorStatus,
	setupTwoFactor,
	type TwoFactorStatus,
} from "./adapter/repository/twoFactorApi";
import { totpSecretFromOtpAuthUri } from "./domain/totpSecret";
import { useDocumentTitle } from "../useDocumentTitle";

export type SettingsSecurityPageProps = Record<string, never>;

type Setup = { qrCodeDataUrl: string; secret: string | null };

type LoadView =
	| { kind: "loading" }
	| { kind: "failed" }
	| { kind: "forbidden" }
	| { kind: "ready"; status: TwoFactorStatus };

export default function SettingsSecurityPage(
	_props: SettingsSecurityPageProps,
) {
	useDocumentTitle("二要素認証の設定");
	const [view, setView] = useState<LoadView>({ kind: "loading" });
	const [setup, setSetup] = useState<Setup | null>(null);
	const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [reloadToken, setReloadToken] = useState(0);

	useEffect(() => {
		let active = true;
		setView({ kind: "loading" });
		getTwoFactorStatus()
			.then(async (current) => {
				if (!active) return;
				setView({ kind: "ready", status: current });
				if (current.enabled) {
					setSetup(null);
					return;
				}
				const { otpAuthUri } = await setupTwoFactor();
				const qrCodeDataUrl = await toTotpQrCodeDataUrl(otpAuthUri);
				if (!active) return;
				setSetup({
					qrCodeDataUrl,
					secret: totpSecretFromOtpAuthUri(otpAuthUri),
				});
			})
			.catch((error: unknown) => {
				if (!active) return;
				setView({
					kind:
						error instanceof Error && error.message === "403"
							? "forbidden"
							: "failed",
				});
			});
		return () => {
			active = false;
		};
	}, [reloadToken]);

	if (view.kind !== "ready")
		return (
			<>
				<PageHeading title="二要素認証の設定" />
				<TwoFactorLoadStatus
					status={view.kind === "loading" ? "loading" : view.kind}
				/>
			</>
		);

	const { status } = view;
	return (
		<>
			<PageHeading
				title="二要素認証の設定"
				badge={
					<Badge tone={status.enabled ? "success" : "neutral"}>
						{status.enabled ? "有効" : "無効"}
					</Badge>
				}
			/>
			{backupCodes !== null && <BackupCodesPanel backupCodes={backupCodes} />}
			{status.enabled && backupCodes === null && (
				<>
					<TwoFactorStatusSummary
						backupCodesRemaining={status.backupCodesRemaining}
					/>
					<TwoFactorDisablePanel
						errorMessage={errorMessage}
						onDisable={(value) => {
							disableTwoFactor(value)
								.then(() => {
									setErrorMessage(null);
									setReloadToken((token) => token + 1);
								})
								.catch(() =>
									setErrorMessage("パスワードか認証コードが正しくありません"),
								);
						}}
					/>
				</>
			)}
			{!status.enabled && setup !== null && (
				<TwoFactorSetupPanel
					qrCodeDataUrl={setup.qrCodeDataUrl}
					secret={setup.secret}
					errorMessage={errorMessage}
					onEnable={(code) => {
						enableTwoFactor(code)
							.then((result) => {
								setErrorMessage(null);
								setBackupCodes(result.backupCodes);
								setView({
									kind: "ready",
									status: {
										enabled: true,
										backupCodesRemaining: result.backupCodes.length,
									},
								});
								setSetup(null);
							})
							.catch(() => setErrorMessage("認証コードが正しくありません"));
					}}
				/>
			)}
		</>
	);
}
