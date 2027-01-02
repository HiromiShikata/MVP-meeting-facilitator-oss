import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import { botTokenMatches } from "./auth";
import { createInterviewRoutes } from "./interviewRoutes";
import { InterviewCreate } from "../../../domain/usecase/InterviewCreate";
import {
	FakeInterviewTokenCrypto,
	FixedInterviewClock,
	InMemoryInterviewApplicantRepository,
	InMemoryInterviewRepository,
} from "../../../domain/usecase/testing/inMemoryInterviewRepositories";

const serviceKey = "fictional-service-key";

const buildApp = (enabled: boolean) => {
	const applicants = new InMemoryInterviewApplicantRepository();
	void applicants.save({
		slug: "ai-staff-a",
		name: "Fictional Staff A",
		role: "Bookkeeping",
		photoKey: null,
		voice: "voice-a",
		instructions: "Greet the visitor.",
		facts: "No fixed facts.",
	});
	const create = new InterviewCreate({
		interviews: new InMemoryInterviewRepository(),
		applicants,
		tokenCrypto: new FakeInterviewTokenCrypto(),
		clock: new FixedInterviewClock("2027-01-10T00:00:00.000Z"),
	});
	const app = new Hono();
	app.route(
		"/api/interviews",
		createInterviewRoutes({ enabled, serviceKey, create }),
	);
	return app;
};

const post = (app: Hono, body: unknown, authorization?: string) =>
	app.request("https://facilitator.example.invalid/api/interviews", {
		method: "POST",
		headers: {
			"content-type": "application/json",
			...(authorization === undefined ? {} : { authorization }),
		},
		body: JSON.stringify(body),
	});

const validBody = {
	bookingId: "booking-1",
	applicantSlug: "ai-staff-a",
	startsAtIso: "2027-01-19T10:00:00.000Z",
};

describe("POST /api/interviews", () => {
	it("stays closed when the interview switch is off", async () => {
		const response = await post(
			buildApp(false),
			validBody,
			`Bearer ${serviceKey}`,
		);
		expect(response.status).toBe(404);
	});

	it("rejects a missing or wrong service key", async () => {
		const app = buildApp(true);
		expect((await post(app, validBody)).status).toBe(401);
		expect((await post(app, validBody, "Bearer wrong-key")).status).toBe(401);
	});

	it("returns the interview URL for a valid booking", async () => {
		const response = await post(
			buildApp(true),
			validBody,
			`Bearer ${serviceKey}`,
		);
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			interviewUrl:
				"https://facilitator.example.invalid/interview/sig-booking-1",
		});
	});

	it("rejects a malformed start time with 422", async () => {
		const response = await post(
			buildApp(true),
			{ ...validBody, startsAtIso: "2027-01-19 10:00" },
			`Bearer ${serviceKey}`,
		);
		expect(response.status).toBe(422);
	});

	it("returns 404 for an unknown applicant", async () => {
		const response = await post(
			buildApp(true),
			{ ...validBody, applicantSlug: "missing" },
			`Bearer ${serviceKey}`,
		);
		expect(response.status).toBe(404);
	});
});

describe("botTokenMatches", () => {
	const rows: {
		name: string;
		expected: string | null;
		header: string | undefined;
		matches: boolean;
	}[] = [
		{
			name: "no expected key configured",
			expected: null,
			header: "Bearer x",
			matches: false,
		},
		{
			name: "no header",
			expected: serviceKey,
			header: undefined,
			matches: false,
		},
		{
			name: "non-bearer scheme",
			expected: serviceKey,
			header: `Basic ${serviceKey}`,
			matches: false,
		},
		{
			name: "equal key",
			expected: serviceKey,
			header: `Bearer ${serviceKey}`,
			matches: true,
		},
		{
			name: "prefix of the key",
			expected: serviceKey,
			header: `Bearer ${serviceKey.slice(0, 5)}`,
			matches: false,
		},
	];
	it.each(rows)("$name", ({ expected, header, matches }) => {
		expect(botTokenMatches(expected, header)).toBe(matches);
	});
});
