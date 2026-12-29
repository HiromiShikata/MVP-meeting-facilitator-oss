import { useState } from "react";
import {
	Alert,
	Button,
	Input,
	Label,
	LabelValueList,
	SectionCard,
} from "../../../../components/ui";
import "../../../../components/ui/form-stack.css";
import "./security-panels.css";

export type TwoFactorSetupPanelProps = {
	qrCodeDataUrl: string | null;
	secret: string | null;
	errorMessage: string | null;
	onEnable: (code: string) => void;
};

export default function TwoFactorSetupPanel({
	qrCodeDataUrl,
	secret,
	errorMessage,
	onEnable,
}: TwoFactorSetupPanelProps) {
	const [code, setCode] = useState("");
	return (
		<SectionCard title="認証アプリ（TOTP）">
			<div className="form-stack">
				{qrCodeDataUrl && (
					<img
						className="two-factor-qr"
						src={qrCodeDataUrl}
						alt="認証アプリで読み取る QR コード"
						width={180}
						height={180}
					/>
				)}
				{secret && (
					<LabelValueList
						items={[{ label: "手入力の鍵", value: <code>{secret}</code> }]}
						stackOnNarrow
					/>
				)}
				<form
					className="form-stack"
					onSubmit={(event) => {
						event.preventDefault();
						onEnable(code);
					}}
				>
					<Label htmlFor="two-factor-setup-code">認証コード</Label>
					<Input
						id="two-factor-setup-code"
						name="code"
						inputMode="numeric"
						autoComplete="one-time-code"
						placeholder="6桁のコード"
						value={code}
						onChange={(event) => setCode(event.target.value)}
					/>
					{errorMessage && <Alert>{errorMessage}</Alert>}
					<Button type="submit">有効にする</Button>
				</form>
			</div>
		</SectionCard>
	);
}
