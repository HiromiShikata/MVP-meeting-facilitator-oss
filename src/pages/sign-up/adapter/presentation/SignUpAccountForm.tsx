import {
	Alert,
	Button,
	Input,
	Label,
	SectionCard,
} from "../../../../components/ui";
import type { SignUpAccountValues } from "../../domain/SignUp";
import "./SignUp.css";

export type SignUpAccountField = keyof SignUpAccountValues;

export type SignUpAccountFormProps = {
	values: SignUpAccountValues;
	onFieldChange: (field: SignUpAccountField, value: string) => void;
	errorMessage: string | null;
	busy: boolean;
	onSubmit: () => void;
};

export default function SignUpAccountForm({
	values,
	onFieldChange,
	errorMessage,
	busy,
	onSubmit,
}: SignUpAccountFormProps) {
	return (
		<SectionCard title="申込み">
			<form
				className="sign-up-form"
				aria-label="申込み"
				noValidate
				onSubmit={(event) => {
					event.preventDefault();
					onSubmit();
				}}
			>
				<Label htmlFor="sign-up-company-name">会社名</Label>
				<Input
					id="sign-up-company-name"
					name="companyName"
					autoComplete="organization"
					placeholder="例: 株式会社サンプル"
					value={values.companyName}
					onChange={(event) => onFieldChange("companyName", event.target.value)}
				/>
				<Label htmlFor="sign-up-slug">URL</Label>
				<div className="sign-up-slug-field">
					<Input
						id="sign-up-slug"
						name="slug"
						autoComplete="off"
						placeholder="例: sample-corp"
						value={values.slug}
						onChange={(event) => onFieldChange("slug", event.target.value)}
					/>
					<span className="sign-up-slug-path">/{values.slug}</span>
				</div>
				<Label htmlFor="sign-up-name">お名前</Label>
				<Input
					id="sign-up-name"
					name="name"
					autoComplete="name"
					placeholder="例: 山田 太郎"
					value={values.name}
					onChange={(event) => onFieldChange("name", event.target.value)}
				/>
				<Label htmlFor="sign-up-email">メールアドレス</Label>
				<Input
					id="sign-up-email"
					name="email"
					type="email"
					autoComplete="email"
					placeholder="name@example.com"
					value={values.email}
					onChange={(event) => onFieldChange("email", event.target.value)}
				/>
				<Label htmlFor="sign-up-password">パスワード</Label>
				<Input
					id="sign-up-password"
					name="password"
					type="password"
					autoComplete="new-password"
					placeholder="8文字以上"
					value={values.password}
					onChange={(event) => onFieldChange("password", event.target.value)}
				/>
				{errorMessage !== null && <Alert>{errorMessage}</Alert>}
				<div>
					<Button type="submit" disabled={busy}>
						確認メールを送信
					</Button>
				</div>
				<nav className="sign-up-legal-links" aria-label="規約">
					<a href="/terms" target="_blank" rel="noopener noreferrer">
						利用規約
					</a>
					<a href="/privacy" target="_blank" rel="noopener noreferrer">
						プライバシー
					</a>
				</nav>
			</form>
		</SectionCard>
	);
}
