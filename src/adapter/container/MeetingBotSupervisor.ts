export const POST_PROCESSING_ALLOWANCE_MS = 40 * 60 * 1000;
export const TERMINATION_GRACE_MS = 10 * 60 * 1000;
export const ALARM_INTERVAL_MS = 30 * 1000;
export interface BotContainer {
	readonly running: boolean;
	start(options: {
		entrypoint: string[];
		env: Record<string, string>;
		meetingId: string;
	}): Promise<void>;
	monitor(): Promise<void>;
	signal(signo: number): void;
	destroy(): Promise<void>;
	setInactivityTimeout(durationMs: number): Promise<void>;
}
export interface SupervisorStorage {
	get<T>(key: string): Promise<T | undefined>;
	put<T>(key: string, value: T): Promise<void>;
	setAlarm(scheduledTimeMs: number): Promise<void>;
}
type Launch = {
	meetingId: string;
	endsAt: string;
	finished?: boolean;
	stopRequested?: boolean;
	terminationRequestedAt?: number;
};
const launchKey = "launch";
export class MeetingBotSupervisor {
	private monitorAttached = false;
	private failureRecording = false;
	private startInFlight = false;
	constructor(
		private readonly deps: {
			storage: SupervisorStorage;
			container: BotContainer;
			environment: () => Record<string, string>;
			assertProfileAvailable: () => Promise<void>;
			recordFailure: (meetingId: string) => Promise<void>;
			now: () => number;
		},
	) {}
	async start(input: {
		meetingId: string;
		endsAt: string;
	}): Promise<{ started: boolean }> {
		if (await this.deps.storage.get<Launch>(launchKey))
			return { started: false };
		let environment: Record<string, string>;
		try {
			environment = this.deps.environment();
		} catch (error) {
			try {
				await this.deps.recordFailure(input.meetingId);
			} catch (recordError) {
				throw new AggregateError([error, recordError]);
			}
			throw error;
		}
		const launch: Launch = { ...input };
		await this.deps.storage.put(launchKey, launch);
		await this.deps.storage.setAlarm(this.deps.now() + ALARM_INTERVAL_MS);
		this.startInFlight = true;
		try {
			await this.deps.assertProfileAvailable();
			await this.deps.container.start({
				entrypoint: [
					"/usr/bin/dumb-init",
					"--single-child",
					"--",
					"/app/facilitator/meeting-entrypoint.sh",
					input.meetingId,
				],
				env: environment,
				meetingId: input.meetingId,
			});
			this.startInFlight = false;
			await this.renewInactivityTimeout(input.meetingId);
			this.attachMonitor(launch);
			return { started: true };
		} catch (error) {
			this.startInFlight = false;
			console.error(
				input.meetingId,
				error instanceof Error ? error.message : String(error),
			);
			try {
				await this.deps.recordFailure(input.meetingId);
				await this.deps.storage.put(launchKey, { ...launch, finished: true });
			} catch (recordError) {
				console.error(
					input.meetingId,
					recordError instanceof Error
						? recordError.message
						: String(recordError),
				);
			}
			return { started: false };
		}
	}
	async stop(): Promise<void> {
		const launch = (await this.deps.storage.get<Launch>(launchKey)) ?? {
			meetingId: "",
			endsAt: "",
			stopRequested: true,
		};
		launch.stopRequested = true;
		await this.deps.storage.put(launchKey, launch);
		if (this.deps.container.running) {
			this.requestTermination(launch);
			await this.deps.storage.put(launchKey, launch);
			await this.deps.storage.setAlarm(this.deps.now() + ALARM_INTERVAL_MS);
		}
	}
	async alarm(): Promise<void> {
		const launch = await this.deps.storage.get<Launch>(launchKey);
		if (!launch || launch.finished) return;
		if (this.startInFlight) {
			await this.deps.storage.setAlarm(this.deps.now() + ALARM_INTERVAL_MS);
			return;
		}
		if (!this.deps.container.running) {
			try {
				await this.finish(launch);
			} catch (error) {
				console.error(
					launch.meetingId,
					error instanceof Error ? error.message : String(error),
				);
				await this.deps.storage.setAlarm(this.deps.now() + ALARM_INTERVAL_MS);
			}
			return;
		}
		await this.renewInactivityTimeout(launch.meetingId);
		this.attachMonitor(launch);
		const deadline = Date.parse(launch.endsAt) + POST_PROCESSING_ALLOWANCE_MS;
		if (
			(launch.stopRequested || this.deps.now() >= deadline) &&
			!launch.terminationRequestedAt
		) {
			this.requestTermination(launch);
			await this.deps.storage.put(launchKey, launch);
		}
		if (
			launch.terminationRequestedAt &&
			this.deps.now() >= launch.terminationRequestedAt + TERMINATION_GRACE_MS
		)
			await this.deps.container.destroy();
		try {
			await this.deps.storage.setAlarm(this.deps.now() + ALARM_INTERVAL_MS);
		} catch (error) {
			console.error(
				launch.meetingId,
				error instanceof Error ? error.message : String(error),
			);
			throw error;
		}
	}
	async resume(): Promise<void> {
		const launch = await this.deps.storage.get<Launch>(launchKey);
		if (!launch || launch.finished || !this.deps.container.running) return;
		await this.renewInactivityTimeout(launch.meetingId);
		this.attachMonitor(launch);
	}
	private requestTermination(launch: Launch) {
		if (launch.terminationRequestedAt) return;
		launch.terminationRequestedAt = this.deps.now();
		this.deps.container.signal(15);
	}
	private attachMonitor(launch: Launch) {
		if (this.monitorAttached) return;
		this.monitorAttached = true;
		void this.deps.container
			.monitor()
			.then(
				() => this.finish(launch),
				() => this.finish(launch),
			)
			.catch((error) => {
				console.error(
					launch.meetingId,
					error instanceof Error ? error.message : String(error),
				);
			});
	}
	private async renewInactivityTimeout(meetingId: string) {
		try {
			await this.deps.container.setInactivityTimeout(
				POST_PROCESSING_ALLOWANCE_MS,
			);
		} catch (error) {
			console.error(
				meetingId,
				error instanceof Error ? error.message : String(error),
			);
		}
	}
	private async finish(launch: Launch) {
		if (launch.finished || this.failureRecording) return;
		this.failureRecording = true;
		try {
			await this.deps.recordFailure(launch.meetingId);
			launch.finished = true;
			await this.deps.storage.put(launchKey, launch);
		} catch (error) {
			console.error(
				launch.meetingId,
				error instanceof Error ? error.message : String(error),
			);
			throw error;
		} finally {
			this.failureRecording = false;
		}
	}
}
