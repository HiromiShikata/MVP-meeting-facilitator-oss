import { useEffect, useState } from "react";
import { Button, Card, Input, Label } from "../../components/ui";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";
import { useDocumentTitle } from "../useDocumentTitle";
export type InvitationAcceptPageProps = { token?: string };
export default function InvitationAcceptPage({
	token = "",
}: InvitationAcceptPageProps) {
	useDocumentTitle("招待を受け入れる");
	const [password, setPassword] = useState("");
	const [name, setName] = useState("");
	const [error, setError] = useState("");
	useEffect(() => {
		facilitatorApiClient<{ name?: string }>(`/invitations/${token}`).then(
			(data) => setName(data.name || ""),
		);
	}, [token]);
	return (
		<main className="login-page">
			<Card>
				<h1>招待を受け入れる</h1>
				<p>{name}</p>
				<Label htmlFor="accept-password">パスワード</Label>
				<Input
					id="accept-password"
					type="password"
					value={password}
					onChange={(event) => setPassword(event.target.value)}
				/>
				<Button
					onClick={async () => {
						setError("");
						try {
							const result = await facilitatorApiClient<{ error?: string }>(
								"/invitations/accept",
								{
									method: "POST",
									headers: { "content-type": "application/json" },
									body: JSON.stringify({ invitationToken: token, password }),
								},
							);
							if (result.error) {
								setError(result.error);
								return;
							}
							location.href = "/login";
						} catch {
							setError("招待の受け入れに失敗しました");
						}
					}}
				>
					保存
				</Button>
				{error && <p role="alert">{error}</p>}
			</Card>
		</main>
	);
}
