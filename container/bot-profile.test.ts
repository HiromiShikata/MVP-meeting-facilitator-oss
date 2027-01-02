import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import { beforeAll, describe, expect, it } from "vitest";
import { sealProfile, restoreProfile } from "./bot-profile.mjs";

const key = Buffer.alloc(32, 7).toString("base64");

describe("bot profile encryption", () => {
	const sealFixture = async () => {
		const root = await mkdtemp(join(tmpdir(), "bot-profile-"));
		const source = join(root, "source");
		const archive = join(root, "profile.enc");
		await mkdir(source);
		await writeFile(join(source, "cookies.json"), "profile-data");
		await sealProfile(source, archive, key);
		return { root, source, archive };
	};

	let sealed: Awaited<ReturnType<typeof sealFixture>>;

	beforeAll(async () => {
		sealed = await sealFixture();
	});

	it.each([
		{ name: "a sibling directory", segments: ["restored"] },
		{
			name: "a directory with missing parents",
			segments: ["missing-parent", "nested", "restored"],
		},
	])("round trips a directory into $name", async ({ segments }) => {
		const { root, archive } = sealed;
		const restored = join(root, ...segments);
		await restoreProfile(archive, restored, key);
		expect(await readFile(join(restored, "cookies.json"), "utf8")).toBe(
			"profile-data",
		);
	});

	it("restores from an HTTP source", async () => {
		const { root, archive } = sealed;
		const bytesForProfile = await readFile(archive);
		const server = createServer((_request, response) =>
			response.end(bytesForProfile),
		);
		await new Promise<void>((resolve) =>
			server.listen(0, "127.0.0.1", resolve),
		);
		const address = server.address();
		if (!address || typeof address === "string")
			throw new Error("server did not start");
		const httpRestored = join(root, "http-restored");
		await restoreProfile(
			`http://127.0.0.1:${address.port}/profile`,
			httpRestored,
			key,
		);
		expect(await readFile(join(httpRestored, "cookies.json"), "utf8")).toBe(
			"profile-data",
		);
		await new Promise<void>((resolve, reject) =>
			server.close((error) => (error ? reject(error) : resolve())),
		);
	});

	it("rejects invalid keys and tampered archives", async () => {
		const { root, source, archive } = sealed;
		await expect(
			sealProfile(
				source,
				join(root, "bad.enc"),
				Buffer.alloc(31).toString("base64"),
			),
		).rejects.toThrow();
		const bytes = await readFile(archive);
		bytes[bytes.length - 1] ^= 1;
		const tampered = join(root, "tampered.enc");
		await writeFile(tampered, bytes);
		const target = join(root, "target");
		await expect(restoreProfile(tampered, target, key)).rejects.toThrow();
		expect(await readFile(target).catch(() => null)).toBeNull();
	});
});
