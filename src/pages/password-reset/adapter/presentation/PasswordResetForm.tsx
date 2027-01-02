import { useState } from "react";
import {
	Alert,
	Button,
	Input,
	Label,
	SectionCard,
} from "../../../../components/ui";
import "../../../../components/ui/form-stack.css";
import {
	passwordResetConfirmError,
	type PasswordResetConfirmError,
} from "../../domain/passwordResetConfirmValidation";

export type PasswordResetFormProps = {
	errorMessage: string | null;
	requestSent?: boolean;
	completed: boolean;
	onRequestCode: (email: string) => void;
	onConfirm: (value: {
		email: string;
		code: string;
		newPassword: string;
	}) => void;
};

const confirmErrorText: Record<PasswordResetConfirmError, string> = {
	passwordTooShort: "8文字以上で入力してください",
	passwordMismatch: "新しいパスワードが一致しません",
};

export default function PasswordResetForm({
	errorMessage,
	requestSent = false,
	completed,
	onRequestCode,
	onConfirm,
}: PasswordResetFormProps) {
	const [email, setEmail] = useState("");
	const [code, setCode] = useState("");
	const [newPassword, setNewPassword] = useState("");
	const [confirmation, setConfirmation] = useState("");
	const [validationError, setValidationError] =
		useState<PasswordResetConfirmError | null>(null);

	if (completed)
		return (
			<SectionCard title="パスワードの再設定">
				<div className="form-stack">
					<p>パスワードを更新しました</p>
					<a href="/login">ログインへ</a>
				</div>
			</SectionCard>
		);

	return (
		<SectionCard title="パスワードの再設定">
			<div className="form-stack">
				<Label htmlFor="password-reset-email">メールアドレス</Label>
				<Input
					id="password-reset-email"
					name="email"
					type="email"
					autoComplete="email"
					placeholder="name@example.com"
					value={email}
					onChange={(event) => setEmail(event.target.value)}
				/>
				<Button type="button" onClick={() => onRequestCode(email)}>
					再設定メールを送信
				</Button>
				{requestSent && <p>確認コードを送信しました</p>}
				<hr className="form-rule" />
				<form
					className="form-stack"
					onSubmit={(event) => {
						event.preventDefault();
						const error = passwordResetConfirmError({
							newPassword,
							confirmation,
						});
						setValidationError(error);
						if (error !== null) return;
						onConfirm({ email, code, newPassword });
					}}
				>
					<Label htmlFor="password-reset-code">確認コード</Label>
					<Input
						id="password-reset-code"
						name="code"
						inputMode="numeric"
						autoComplete="one-time-code"
						value={code}
						onChange={(event) => setCode(event.target.value)}
					/>
					<Label htmlFor="password-reset-new-password">新しいパスワード</Label>
					<Input
						id="password-reset-new-password"
						name="newPassword"
						type="password"
						autoComplete="new-password"
						placeholder="8文字以上"
						value={newPassword}
						onChange={(event) => setNewPassword(event.target.value)}
					/>
					<Label htmlFor="password-reset-confirmation">
						新しいパスワード（確認）
					</Label>
					<Input
						id="password-reset-confirmation"
						name="confirmation"
						type="password"
						autoComplete="new-password"
						placeholder="もう一度入力"
						value={confirmation}
						onChange={(event) => setConfirmation(event.target.value)}
					/>
					{validationError !== null && (
						<Alert>{confirmErrorText[validationError]}</Alert>
					)}
					{errorMessage && <Alert>{errorMessage}</Alert>}
					<Button type="submit">パスワードを更新</Button>
				</form>
			</div>
		</SectionCard>
	);
}
