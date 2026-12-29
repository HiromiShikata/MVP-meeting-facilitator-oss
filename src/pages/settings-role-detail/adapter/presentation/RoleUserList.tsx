export default function RoleUserList({
	users,
}: {
	users: { id: string; name: string }[];
}) {
	return (
		<ul>
			{users.map((user) => (
				<li key={user.id}>{user.name}</li>
			))}
		</ul>
	);
}
