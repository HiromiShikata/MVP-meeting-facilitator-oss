import {
	Alert,
	Button,
	Input,
	Label,
	SectionCard,
} from "../../../../components/ui";
import "./SignUp.css";

export type SignUpEmailVerificationFormProps = {
	email: string;
	code: string;
	onCodeChange: (value: string) => void;
	errorMessage: string | null;
	noticeMessage: string | null;
	busy: boolean;
	onSubmit: () => void;
	onResend: () => void;
};

export default function SignUpEmailVerificationForm({
	email,
	code,
	onCodeChange,
	errorMessage,
	noticeMessage,
	busy,
	onSubmit,
	onResend,
}: SignUpEmailVerificationFormProps) {
	return (
		<SectionCard title="メールアドレスの確認">
			<form
				className="sign-up-form"
				aria-label="メールアドレスの確認"
				onSubmit={(event) => {
					event.preventDefault();
					onSubmit();
				}}
			>
				<p className="sign-up-email-box">{email}</p>
				<Label htmlFor="sign-up-code">確認コード</Label>
				<Input
					id="sign-up-code"
					name="code"
					inputMode="numeric"
					autoComplete="one-time-code"
					maxLength={6}
					value={code}
					onChange={(event) => onCodeChange(event.target.value)}
				/>
				{errorMessage !== null && <Alert>{errorMessage}</Alert>}
				{noticeMessage !== null && (
					<p className="sign-up-notice" role="status">
						{noticeMessage}
					</p>
				)}
				<div>
					<Button type="submit" disabled={busy}>
						確認する
					</Button>
				</div>
				<div>
					<Button
						type="button"
						variant="secondary"
						disabled={busy}
						onClick={onResend}
					>
						確認メールを再送
					</Button>
				</div>
			</form>
		</SectionCard>
	);
}
