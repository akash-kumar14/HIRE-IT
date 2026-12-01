import "dotenv/config";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as register } from "@/app/api/v1/auth/register/route.js";
import { POST as interpret } from "@/app/api/v1/tasks/interpret/route.js";
import { getDb } from "@/lib/db/client.js";
import { users } from "@/lib/db/schema/users.js";
import { SESSION_COOKIE_NAME } from "@/modules/auth/session-cookie.js";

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
        email: `m42-${label}-${randomUUID()}@example.com`,
        password,
        fullName: "M4.2 Test User",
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

describe.skipIf(!databaseUrl)("POST /tasks/interpret", () => {
  beforeAll(() => {
    process.env.AI_DRIVER = "mock";
    process.env.NODE_ENV = "test";
  });

  afterAll(async () => {
    if (originalDriver === undefined) delete process.env.AI_DRIVER;
    else process.env.AI_DRIVER = originalDriver;

    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;

    for (const id of createdUserIds) {
      await getDb().delete(users).where(eq(users.id, id));
    }
  });

  it("returns a validated interpretation for a verified customer", async () => {
    const user = await registerVerifiedUser("happy");
    const response = await interpret(
      apiRequest("http://localhost/api/v1/tasks/interpret", {
        method: "POST",
        body: { description: "My kitchen sink is leaking badly" },
        token: user.token,
      }),
    );
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.success).toBe(true);
    expect(payload.data.title).toBeTruthy();
    expect(payload.data.currency).toBe("INR");
    expect(["on_site", "remote"]).toContain(payload.data.mode);
    expect(payload.data.confidence).toBeGreaterThanOrEqual(0);
  });

  it("rejects an invalid request body", async () => {
    const user = await registerVerifiedUser("invalid");
    const response = await interpret(
      apiRequest("http://localhost/api/v1/tasks/interpret", {
        method: "POST",
        body: { description: "   " },
        token: user.token,
      }),
    );
    const payload = await response.json();

    expect(response.status).toBe(422);
    expect(payload.error.code).toBe("VALIDATION_ERROR");
  });

  it("requires authentication", async () => {
    const response = await interpret(
      apiRequest("http://localhost/api/v1/tasks/interpret", {
        method: "POST",
        body: { description: "leaking tap" },
      }),
    );
    const payload = await response.json();

    expect(response.status).toBe(401);
    expect(payload.error.code).toBe("AUTHENTICATION_REQUIRED");
  });
});
