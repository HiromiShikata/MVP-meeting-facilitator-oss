import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import {
	mkdir,
	mkdtemp,
	readFile,
	rm,
	rename,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const execute = promisify(execFile);
const keyBytes = (value) => {
	const key = Buffer.from(value, "base64");
	if (key.length !== 32) throw new Error("Profile key must be 32 bytes");
	return key;
};
const archive = async (directory) => {
	const result = await execute("tar", ["-czf", "-", "-C", directory, "."], {
		encoding: "buffer",
		maxBuffer: 1024 * 1024 * 512,
	});
	return result.stdout;
};
const extract = async (data, directory) => {
	await mkdir(directory, { recursive: true });
	const archiveFile = join(directory, "profile.tar.gz");
	await writeFile(archiveFile, data);
	await execute("tar", ["-xzf", archiveFile, "-C", directory]);
	await rm(archiveFile, { force: true });
};
export async function sealProfile(profileDir, outFile, keyBase64) {
	const key = keyBytes(keyBase64);
	const iv = randomBytes(12);
	const cipher = createCipheriv("aes-256-gcm", key, iv);
	const encrypted = Buffer.concat([
		cipher.update(await archive(profileDir)),
		cipher.final(),
	]);
	await writeFile(outFile, Buffer.concat([iv, encrypted, cipher.getAuthTag()]));
}
export async function restoreProfile(source, profileDir, keyBase64) {
	const key = keyBytes(keyBase64);
	const input = /^https?:/.test(source)
		? await fetch(source).then(async (response) => {
				if (!response.ok)
					throw new Error(`Profile fetch failed: ${response.status}`);
				return Buffer.from(await response.arrayBuffer());
			})
		: await readFile(source);
	if (input.length < 28) throw new Error("Invalid profile");
	const decipher = createDecipheriv("aes-256-gcm", key, input.subarray(0, 12));
	decipher.setAuthTag(input.subarray(-16));
	const plain = Buffer.concat([
		decipher.update(input.subarray(12, -16)),
		decipher.final(),
	]);
	const temporary = await mkdtemp(join(tmpdir(), "bot-profile-"));
	try {
		const restored = join(temporary, "profile");
		await extract(plain, restored);
		await rm(profileDir, { recursive: true, force: true });
		await mkdir(join(profileDir, ".."), { recursive: true });
		await rename(restored, profileDir);
	} finally {
		await rm(temporary, { recursive: true, force: true });
	}
}
if (import.meta.url === `file://${process.argv[1]}`) {
	const [command, source, target] = process.argv.slice(2);
	try {
		const key = process.env.BOT_PROFILE_ENCRYPTION_KEY;
		if (!key) throw new Error("BOT_PROFILE_ENCRYPTION_KEY is required");
		if (command === "seal") await sealProfile(source, target, key);
		else if (command === "restore") await restoreProfile(source, target, key);
		else throw new Error("Unknown command");
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		process.exitCode = 1;
	}
}
