import "dotenv/config";
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as register } from "@/app/api/v1/auth/register/route.js";
import { POST as interpret } from "@/app/api/v1/tasks/interpret/route.js";
import { getAiAdapter, AiInvalidResponseError } from "@/infrastructure/ai/index.js";
import { getDb } from "@/lib/db/client.js";
import { aiUsageRecords } from "@/lib/db/schema/jobs.js";
import { rateLimitCounters } from "@/lib/db/schema/rate-limits.js";
import { users } from "@/lib/db/schema/users.js";
import { SESSION_COOKIE_NAME } from "@/modules/auth/session-cookie.js";
import { interpretTaskWithUsage } from "@/modules/tasks/task-interpretation.service.js";

const databaseUrl = process.env.DATABASE_URL;
const password = "Password123!";
const createdUserIds = [];
const originalDriver = process.env.AI_DRIVER;
const originalNodeEnv = process.env.NODE_ENV;

function apiRequest(url, { method = "GET", body, token } = {}) {
  const headers = {};

  if (body !== undefined) headers["content-type"] = "application/json";
  if (token) headers.cookie = `${SESSION_COOKIE_NAME}=${token}`;

  return new NextRequest(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function registerVerifiedUser(label) {
  const response = await register(
    apiRequest("http://localhost/api/v1/auth/register", {
      method: "POST",
      body: {
        email: `m45-${label}-${randomUUID()}@example.com`,
        password,
        fullName: "M4.5 Test User",
      },
    }),
  );
  const payload = await response.json();
  const token = response.cookies.get(SESSION_COOKIE_NAME)?.value;

  expect(response.status).toBe(201);
  createdUserIds.push(payload.data.id);

  await getDb()
    .update(users)
    .set({ emailVerifiedAt: new Date() })
    .where(eq(users.id, payload.data.id));

  return { ...payload.data, token };
}

function interpretFor(user, description) {
  return interpret(
    apiRequest("http://localhost/api/v1/tasks/interpret", {
      method: "POST",
      body: { description },
      token: user.token,
    }),
  );
}

const VALID_INTERPRETATION = {
  title: "Fix leaking kitchen sink",
  summary: "Customer reports a leaking kitchen sink that needs repair.",
  category: "plumbing",
  primarySkill: "sink repair",
  skills: ["plumbing", "sink repair"],
  mode: "on_site",
  currency: "INR",
  budget: null,
  location: null,
  schedule: null,
  requirements: [],
  confidence: 0.8,
};

function sequenceAdapter(steps) {
  const calls = [];

  return {
    provider: "test",
    model: "correction-test-model",
    calls,
    async generateStructured() {
      calls.push(Date.now());
      const step = steps[Math.min(calls.length - 1, steps.length - 1)];

      if (step instanceof Error) {
        throw step;
      }

      return {
        data: step,
        provider: "test",
        model: "correction-test-model",
        usage: { inputTokens: 5, outputTokens: 7, totalTokens: 12 },
        rawText: JSON.stringify(step),
      };
    },
  };
}

describe.skipIf(!databaseUrl)("AI usage records and limits", () => {
  beforeAll(() => {
    process.env.AI_DRIVER = "mock";
    process.env.NODE_ENV = "test";
  });

  afterAll(async () => {
    if (originalDriver === undefined) delete process.env.AI_DRIVER;
    else process.env.AI_DRIVER = originalDriver;

    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;

    if (createdUserIds.length > 0) {
      await getDb()
        .delete(aiUsageRecords)
        .where(inArray(aiUsageRecords.userId, createdUserIds));
      await getDb()
        .delete(rateLimitCounters)
        .where(inArray(rateLimitCounters.subject, createdUserIds));
      await getDb().delete(users).where(inArray(users.id, createdUserIds));
    }
  });

  it("records a success ledger row and consumes request and token counters", async () => {
    const user = await registerVerifiedUser("success");
    const response = await interpretFor(user, "Fix the leaking kitchen sink");
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.success).toBe(true);

    const rows = await getDb()
      .select()
      .from(aiUsageRecords)
      .where(eq(aiUsageRecords.userId, user.id));

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      operation: "task_interpret",
      model: "mock",
      outcome: "success",
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
    });
    expect(rows[0].metadata.requestId).toBeTruthy();

    const counters = await getDb()
      .select()
      .from(rateLimitCounters)
      .where(eq(rateLimitCounters.subject, user.id));

    expect(counters.find((row) => row.scope === "ai:task_interpret:requests")?.count).toBe(1);
    expect(counters.find((row) => row.scope === "ai:task_interpret:tokens")?.count).toBeGreaterThan(0);
  });

  it("does not record usage for an invalid request", async () => {
    const user = await registerVerifiedUser("invalid");
    const response = await interpretFor(user, "   ");
    const payload = await response.json();

    expect(response.status).toBe(422);
    expect(payload.error.code).toBe("VALIDATION_ERROR");

    const rows = await getDb()
      .select()
      .from(aiUsageRecords)
      .where(eq(aiUsageRecords.userId, user.id));

    expect(rows).toEqual([]);
  });

  it("enforces a per-user limit and records a rate-limited outcome", async () => {
    const user = await registerVerifiedUser("limited");
    const adapter = getAiAdapter({ env: { AI_DRIVER: "mock", NODE_ENV: "test" } });
    const limits = {
      requests: { max: 2, windowMs: 15 * 60 * 1000 },
      tokens: { max: 100000, windowMs: 24 * 60 * 60 * 1000 },
      estimatedOutputTokens: 1000,
    };
    const call = () =>
      interpretTaskWithUsage(user, { description: "leaking tap" }, {
        aiAdapter: adapter,
        limits,
      });

    expect((await call()).interpretation.title).toBeTruthy();
    expect((await call()).interpretation.title).toBeTruthy();
    await expect(call()).rejects.toMatchObject({
      code: "RATE_LIMIT_EXCEEDED",
    });

    const rows = await getDb()
      .select()
      .from(aiUsageRecords)
      .where(eq(aiUsageRecords.userId, user.id));

    expect(rows).toHaveLength(3);
    const limited = rows.filter((row) => row.outcome === "rate_limited");
    expect(limited).toHaveLength(1);
    expect(limited[0].metadata).toMatchObject({ limitType: "requests" });
    expect(limited[0].error).toContain("Too many requests");

    const requestCounter = await getDb()
      .select()
      .from(rateLimitCounters)
      .where(
        and(
          eq(rateLimitCounters.subject, user.id),
          eq(rateLimitCounters.scope, "ai:task_interpret:requests"),
        ),
      );

    expect(requestCounter[0]?.count).toBe(3);
  });

  it("records a successful correction retry in the ledger", async () => {
    const user = await registerVerifiedUser("correction-success");
    const adapter = sequenceAdapter([
      new AiInvalidResponseError("AI response was not valid JSON."),
      VALID_INTERPRETATION,
    ]);

    const result = await interpretTaskWithUsage(
      user,
      { description: "leaking tap" },
      { aiAdapter: adapter },
    );

    expect(result.fallback).toBeNull();
    expect(result.correctionAttempted).toBe(true);
    expect(adapter.calls).toHaveLength(2);

    const rows = await getDb()
      .select()
      .from(aiUsageRecords)
      .where(eq(aiUsageRecords.userId, user.id));

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      operation: "task_interpret",
      model: "correction-test-model",
      outcome: "success",
      totalTokens: 12,
    });
    expect(rows[0].metadata).toMatchObject({
      attempts: 2,
      correctionAttempted: true,
    });
  });

  it("records a manual fallback when the correction is also invalid", async () => {
    const user = await registerVerifiedUser("correction-fallback");
    const adapter = sequenceAdapter([
      new AiInvalidResponseError("AI response was not valid JSON."),
      new AiInvalidResponseError("AI response was not valid JSON."),
    ]);

    const result = await interpretTaskWithUsage(
      user,
      { description: "leaking tap" },
      { aiAdapter: adapter },
    );

    expect(result.interpretation).toBeNull();
    expect(result.fallback).toBe("manual");
    expect(result.correctionAttempted).toBe(true);
    expect(adapter.calls).toHaveLength(2);

    const rows = await getDb()
      .select()
      .from(aiUsageRecords)
      .where(eq(aiUsageRecords.userId, user.id));

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      operation: "task_interpret",
      model: "correction-test-model",
      outcome: "fallback",
      totalTokens: 0,
    });
    expect(rows[0].metadata).toMatchObject({
      attempts: 2,
      correctionAttempted: true,
    });
  });
});
