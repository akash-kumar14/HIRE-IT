import "dotenv/config";
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as register } from "@/app/api/v1/auth/register/route.js";
import { POST as createTaskRoute } from "@/app/api/v1/tasks/route.js";
import { POST as cancelTaskRoute } from "@/app/api/v1/tasks/[id]/cancel/route.js";
import { POST as publishTaskRoute } from "@/app/api/v1/tasks/[id]/publish/route.js";
import { getDb } from "@/lib/db/client.js";
import {
  serviceCategories,
  skills,
} from "@/lib/db/schema/providers.js";
import { tasks } from "@/lib/db/schema/tasks.js";
import { auditLogs, users } from "@/lib/db/schema/users.js";
import { SESSION_COOKIE_NAME } from "@/modules/auth/session-cookie.js";

const databaseUrl = process.env.DATABASE_URL;
const password = "Password123!";
const createdUserIds = [];
const createdTaskIds = [];
let catalog;

function apiRequest(url, { method = "POST", body, token } = {}) {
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
      body: {
        email: `m44-${label}-${randomUUID()}@example.com`,
        password,
        fullName: "M4.4 Test User",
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

async function createTask(token, overrides = {}) {
  const response = await createTaskRoute(
    apiRequest("http://localhost/api/v1/tasks", {
      body: {
        originalDescription: "Nal se paani tapak raha hai",
        interpretedDescription: "A leaking tap needs plumbing repair.",
        title: "Leaking tap",
        categoryId: catalog.categoryId,
        primarySkillId: catalog.skillId,
        budgetMinorUnits: 50000,
        ...overrides,
      },
      token,
    }),
  );
  const payload = await response.json();

  expect(response.status).toBe(201);
  createdTaskIds.push(payload.data.id);

  return payload.data;
}

function taskParams(id) {
  return { params: Promise.resolve({ id }) };
}

async function readStatus(id) {
  const [row] = await getDb()
    .select({ status: tasks.status })
    .from(tasks)
    .where(eq(tasks.id, id))
    .limit(1);

  return row.status;
}

async function readAuditEvents(id) {
  return getDb()
    .select()
    .from(auditLogs)
    .where(and(eq(auditLogs.entityType, "task"), eq(auditLogs.entityId, id)));
}

describe.skipIf(!databaseUrl)("task transition endpoints", () => {
  beforeAll(async () => {
    process.env.AI_DRIVER = "mock";
    process.env.NODE_ENV = "test";

    const [category] = await getDb()
      .select({ id: serviceCategories.id })
      .from(serviceCategories)
      .where(eq(serviceCategories.isActive, true))
      .limit(1);

    if (!category) {
      throw new Error("Seeded service categories are required for M4.4 tests.");
    }

    const [skill] = await getDb()
      .select({ id: skills.id })
      .from(skills)
      .where(and(eq(skills.categoryId, category.id), eq(skills.isActive, true)))
      .limit(1);

    if (!skill) {
      throw new Error("Seeded skills are required for M4.4 tests.");
    }

    catalog = { categoryId: category.id, skillId: skill.id };
  });

  afterAll(async () => {
    const database = getDb();

    if (createdTaskIds.length > 0) {
      await database
        .delete(auditLogs)
        .where(inArray(auditLogs.entityId, createdTaskIds));
      await database.delete(tasks).where(inArray(tasks.id, createdTaskIds));
    }

    if (createdUserIds.length > 0) {
      await database.delete(users).where(inArray(users.id, createdUserIds));
    }
  });

  it("publishes a draft only with explicit customer approval", async () => {
    const user = await registerVerifiedUser("publish");
    const task = await createTask(user.token);
    const url = `http://localhost/api/v1/tasks/${task.id}/publish`;

    const denied = await publishTaskRoute(
      apiRequest(url, { body: {} , token: user.token }),
      taskParams(task.id),
    );
    const deniedPayload = await denied.json();

    expect(denied.status).toBe(409);
    expect(deniedPayload.error.code).toBe("CUSTOMER_APPROVAL_REQUIRED");
    expect(await readStatus(task.id)).toBe("draft");
    expect(await readAuditEvents(task.id)).toEqual([]);

    const response = await publishTaskRoute(
      apiRequest(url, { body: { approved: true }, token: user.token }),
      taskParams(task.id),
    );
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("x-request-id")).toBe(payload.meta.requestId);
    expect(payload.data.status).toBe("published");
    expect(payload.data.publishedAt).toBeTruthy();

    const events = await readAuditEvents(task.id);
    expect(events).toHaveLength(1);
    expect(events[0].action).toBe("task.publish");
    expect(events[0].actorUserId).toBe(user.id);
    expect(events[0].metadata).toEqual({
      fromStatus: "draft",
      toStatus: "published",
      customerApproved: true,
    });
  });

  it("rejects a second publication as an invalid transition", async () => {
    const user = await registerVerifiedUser("twice");
    const task = await createTask(user.token);
    const url = `http://localhost/api/v1/tasks/${task.id}/publish`;
    const params = taskParams(task.id);

    await publishTaskRoute(
      apiRequest(url, { body: { approved: true }, token: user.token }),
      params,
    );
    const response = await publishTaskRoute(
      apiRequest(url, { body: { approved: true }, token: user.token }),
      params,
    );
    const payload = await response.json();

    expect(response.status).toBe(409);
    expect(payload.error.code).toBe("INVALID_STATE_TRANSITION");
    expect(await readAuditEvents(task.id)).toHaveLength(1);
  });

  it("hides another customer's task from publication", async () => {
    const owner = await registerVerifiedUser("owner");
    const other = await registerVerifiedUser("other");
    const task = await createTask(owner.token);

    const response = await publishTaskRoute(
      apiRequest(`http://localhost/api/v1/tasks/${task.id}/publish`, {
        body: { approved: true },
        token: other.token,
      }),
      taskParams(task.id),
    );

    expect(response.status).toBe(404);
    expect(await readStatus(task.id)).toBe("draft");
  });

  it("requires authentication to publish", async () => {
    const owner = await registerVerifiedUser("auth");
    const task = await createTask(owner.token);

    const response = await publishTaskRoute(
      apiRequest(`http://localhost/api/v1/tasks/${task.id}/publish`, {
        body: { approved: true },
      }),
      taskParams(task.id),
    );

    expect(response.status).toBe(401);
  });

  it("cancels a draft with an audited reason", async () => {
    const user = await registerVerifiedUser("cancel");
    const task = await createTask(user.token);

    const response = await cancelTaskRoute(
      apiRequest(`http://localhost/api/v1/tasks/${task.id}/cancel`, {
        body: { reason: "  No longer needed  " },
        token: user.token,
      }),
      taskParams(task.id),
    );
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.data.status).toBe("cancelled");
    expect(payload.data.cancelledAt).toBeTruthy();

    const [event] = await readAuditEvents(task.id);
    expect(event.action).toBe("task.cancel");
    expect(event.metadata).toEqual({
      fromStatus: "draft",
      toStatus: "cancelled",
      reason: "No longer needed",
    });
  });

  it("refuses to cancel a completed task", async () => {
    const user = await registerVerifiedUser("terminal");
    const task = await createTask(user.token);

    await getDb()
      .update(tasks)
      .set({ status: "completed" })
      .where(eq(tasks.id, task.id));

    const response = await cancelTaskRoute(
      apiRequest(`http://localhost/api/v1/tasks/${task.id}/cancel`, {
        token: user.token,
      }),
      taskParams(task.id),
    );
    const payload = await response.json();

    expect(response.status).toBe(409);
    expect(payload.error.code).toBe("INVALID_STATE_TRANSITION");
    expect(await readAuditEvents(task.id)).toEqual([]);
  });
});
