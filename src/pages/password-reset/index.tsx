import { useState } from "react";
import { PublicPageLayout } from "../../components/ui";
import { productName } from "../../domain/productName";
import PasswordResetForm from "./adapter/presentation/PasswordResetForm";
import {
	confirmPasswordReset,
	requestPasswordReset,
} from "./adapter/repository/passwordResetApi";
import { useDocumentTitle } from "../useDocumentTitle";

export type PasswordResetPageProps = Record<string, never>;

export default function PasswordResetPage(_props: PasswordResetPageProps) {
	useDocumentTitle("パスワードの再設定");
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [requestSent, setRequestSent] = useState(false);
	const [completed, setCompleted] = useState(false);

	return (
		<PublicPageLayout productName={productName} width="narrow">
			<PasswordResetForm
				errorMessage={errorMessage}
				requestSent={requestSent}
				completed={completed}
				onRequestCode={(email) => {
					requestPasswordReset(email)
						.then(() => {
							setErrorMessage(null);
							setRequestSent(true);
						})
						.catch(() => setErrorMessage("メールを送信できませんでした"));
				}}
				onConfirm={(value) => {
					confirmPasswordReset(value)
						.then(() => {
							setErrorMessage(null);
							setCompleted(true);
						})
						.catch(() =>
							setErrorMessage("確認コードが正しくないか、期限が切れています"),
						);
				}}
			/>
		</PublicPageLayout>
	);
}
