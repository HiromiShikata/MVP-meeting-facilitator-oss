declare module "cloudflare:workers" {
	export class WorkerEntrypoint<Environment = unknown> {
		readonly env: Environment;
		constructor(ctx: unknown, env: Environment);
	}
}
