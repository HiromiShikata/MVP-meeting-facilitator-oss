import { Input, Label } from "./index";

const meta = { component: Input };
export default meta;
export const Default = {
	render: () => (
		<Label htmlFor="company-name">
			会社名
			<Input id="company-name" defaultValue="架空商事株式会社" />
		</Label>
	),
};
