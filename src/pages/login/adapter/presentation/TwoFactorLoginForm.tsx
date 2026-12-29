import { useState } from "react";
import {
	Alert,
	Button,
	Input,
	Label,
	SectionCard,
} from "../../../../components/ui";
import "../../../../components/ui/form-stack.css";

export type TwoFactorLoginFormProps = {
	errorMessage: string | null;
	onSubmit: (code: string) => void;
	defaultBackupCodeMode?: boolean;
};

export default function TwoFactorLoginForm({
	errorMessage,
	onSubmit,
	defaultBackupCodeMode = false,
}: TwoFactorLoginFormProps) {
	const [code, setCode] = useState("");
	const [backupCodeMode, setBackupCodeMode] = useState(defaultBackupCodeMode);
	return (
		<SectionCard title="二要素認証">
			<form
				className="form-stack"
				aria-label="二要素認証"
				onSubmit={(event) => {
					event.preventDefault();
					onSubmit(code);
				}}
			>
				<Label htmlFor="two-factor-login-code">認証コード</Label>
				<Input
					id="two-factor-login-code"
					name="code"
					inputMode={backupCodeMode ? "text" : "numeric"}
					autoComplete="one-time-code"
					placeholder={backupCodeMode ? "予備のコード" : "6桁のコード"}
					value={code}
					onChange={(event) => setCode(event.target.value)}
				/>
				{errorMessage && <Alert>{errorMessage}</Alert>}
				<Button type="submit">確認してログイン</Button>
				<button
					type="button"
					className="link-button"
					onClick={() => setBackupCodeMode((current) => !current)}
				>
					{backupCodeMode ? "認証アプリのコードを使う" : "予備のコードを使う"}
				</button>
			</form>
		</SectionCard>
	);
}
