export default function RoleUserList({
	users,
}: {
	users: { id: string; name: string }[];
}) {
	return (
		<div className="role-user-list">
			{users.map((user) => (
				<li key={user.id}>{user.name}</li>
			))}
		</div>
	);
}
