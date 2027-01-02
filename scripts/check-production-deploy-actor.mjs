import { pathToFileURL } from "node:url";

export function productionDeployActorFindings({
	target,
	repositoryOwner,
	actor,
	triggeringActor,
}) {
	if (target !== "production") return [];
	if (!repositoryOwner || !actor || !triggeringActor)
		return [
			"REPOSITORY_OWNER, ACTOR and TRIGGERING_ACTOR must all be set for a production deploy",
		];
	const findings = [];
	const owner = repositoryOwner.toLowerCase();
	if (actor.toLowerCase() !== owner)
		findings.push(
			`ACTOR ${actor} is not the repository owner, so the production deploy is refused`,
		);
	if (triggeringActor.toLowerCase() !== owner)
		findings.push(
			`TRIGGERING_ACTOR ${triggeringActor} is not the repository owner, so the production deploy is refused`,
		);
	return findings;
}

if (
	process.argv[1] &&
	import.meta.url === pathToFileURL(process.argv[1]).href
) {
	const findings = productionDeployActorFindings({
		target: process.env.TARGET,
		repositoryOwner: process.env.REPOSITORY_OWNER,
		actor: process.env.ACTOR,
		triggeringActor: process.env.TRIGGERING_ACTOR,
	});
	for (const finding of findings) console.error(finding);
	process.exit(findings.length ? 1 : 0);
}
