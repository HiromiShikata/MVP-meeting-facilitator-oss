export class WorkerEntrypoint<Env = unknown> {
	constructor(
		public readonly ctx: unknown,
		public readonly env: Env,
	) {}
}
