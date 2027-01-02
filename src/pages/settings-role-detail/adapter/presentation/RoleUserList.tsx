import { usePaidSignUpEnabled } from "../../../../components/ui/paidSignUpFlag";
export default function RoleUserList({
	users,
}: {
	users: { id: string; name: string }[];
}) {
	const paidSignUpEnabled = usePaidSignUpEnabled();
	if (paidSignUpEnabled && users.length === 0) return <p>ユーザーはいません</p>;
	return (
		<div className="role-user-list">
			{users.map((user) => (
				<li key={user.id}>{user.name}</li>
			))}
		</div>
	);
}
