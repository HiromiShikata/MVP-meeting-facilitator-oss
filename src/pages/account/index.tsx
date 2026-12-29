import { useEffect, useState } from "react";
import AccountSummaryCard from "./adapter/presentation/AccountSummaryCard";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";
type Me = { name: string; email: string; tenantName: string };
export type AccountPageProps = { tenantSlug: string };
export default function AccountPage(_props: AccountPageProps) {
	const [me, setMe] = useState<Me>();
	useEffect(() => {
		facilitatorApiClient<Me>("/me").then(setMe);
	}, []);
	return (
		<>
			<h1>自分のアカウント</h1>
			{me && (
				<AccountSummaryCard
					name={me.name}
					email={me.email}
					passwordChangeAvailable
					onSave={(value) =>
						facilitatorApiClient("/me", {
							method: "PUT",
							body: JSON.stringify(value),
						})
					}
					onPasswordChange={(value) =>
						facilitatorApiClient("/me", {
							method: "PUT",
							body: JSON.stringify(value),
						})
					}
					onLogout={() => facilitatorApiClient("/logout", { method: "POST" })}
				/>
			)}
		</>
	);
}
