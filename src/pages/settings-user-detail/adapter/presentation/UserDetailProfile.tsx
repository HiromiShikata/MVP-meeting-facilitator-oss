import { Input, Label } from "../../../../components/ui";
export type UserDetailProfileProps = {
	name: string;
	email: string;
	organizationName: string;
};
export default function UserDetailProfile({
	name,
	email,
	organizationName,
}: UserDetailProfileProps) {
	return (
		<div className="user-detail-profile">
			<h2 className="user-detail-name" aria-label={name} />
			<Label htmlFor="user-detail-email">
				メール
				<Input id="user-detail-email" value={email} readOnly />
			</Label>
			<Label htmlFor="user-detail-organization">
				所属組織
				<Input
					id="user-detail-organization"
					value={organizationName}
					readOnly
				/>
			</Label>
		</div>
	);
}
