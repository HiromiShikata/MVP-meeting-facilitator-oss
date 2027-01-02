import { useState } from "react";
import {
	Alert,
	Button,
	Input,
	Label,
	SectionCard,
} from "../../../../components/ui";
import "../../../../components/ui/form-stack.css";

export type TwoFactorDisablePanelProps = {
	errorMessage: string | null;
	onDisable: (value: { password: string; code: string }) => void;
};

export default function TwoFactorDisablePanel({
	errorMessage,
	onDisable,
}: TwoFactorDisablePanelProps) {
	const [password, setPassword] = useState("");
	const [code, setCode] = useState("");
	return (
		<SectionCard title="二要素認証の解除">
			<form
				className="form-stack"
				onSubmit={(event) => {
					event.preventDefault();
					onDisable({ password, code });
				}}
			>
				<Label htmlFor="two-factor-disable-password">パスワード</Label>
				<Input
					id="two-factor-disable-password"
					name="password"
					type="password"
					autoComplete="current-password"
					value={password}
					onChange={(event) => setPassword(event.target.value)}
				/>
				<Label htmlFor="two-factor-disable-code">認証コード</Label>
				<Input
					id="two-factor-disable-code"
					name="code"
					inputMode="numeric"
					autoComplete="one-time-code"
					value={code}
					onChange={(event) => setCode(event.target.value)}
				/>
				{errorMessage && <Alert>{errorMessage}</Alert>}
				<Button type="submit" variant="danger-outline">
					二要素認証を解除
				</Button>
			</form>
		</SectionCard>
	);
}
