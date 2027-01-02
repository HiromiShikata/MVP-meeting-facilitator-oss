import { Card, Table } from "./index";

const meta = { component: Table };
export default meta;
export const Default = {
	render: () => (
		<Card>
			<Table>
				<thead>
					<tr>
						<th>日時</th>
						<th>利用者</th>
						<th>操作</th>
						<th>結果</th>
					</tr>
				</thead>
				<tbody>
					<tr>
						<td>12/27 10:14</td>
						<td>青山花子</td>
						<td>データをエクスポート</td>
						<td>成功</td>
					</tr>
					<tr>
						<td>12/26 15:02</td>
						<td>青山花子</td>
						<td>ロールを更新</td>
						<td>成功</td>
					</tr>
				</tbody>
			</Table>
		</Card>
	),
};
