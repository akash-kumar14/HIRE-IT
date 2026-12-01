import "dotenv/config";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as register } from "@/app/api/v1/auth/register/route.js";
import {
  GET as listTasks,
  POST as createTaskRoute,
} from "@/app/api/v1/tasks/route.js";
import {
  GET as getTaskRoute,
  PATCH as updateTaskRoute,
} from "@/app/api/v1/tasks/[id]/route.js";
import { getDb } from "@/lib/db/client.js";
import { tasks } from "@/lib/db/schema/tasks.js";
import { users } from "@/lib/db/schema/users.js";
import { SESSION_COOKIE_NAME } from "@/modules/auth/session-cookie.js";

const databaseUrl = process.env.DATABASE_URL;
const password = "Password123!";
const createdUserIds = [];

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
        email: `m43-${label}-${randomUUID()}@example.com`,
        password,
        fullName: "M4.3 Test User",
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
      method: "POST",
      body: {
        originalDescription: "Nal se paani tapak raha hai",
        interpretedDescription: "A leaking tap needs plumbing repair.",
        title: "Leaking tap",
        budgetMinorUnits: 50000,
        ...overrides,
      },
      token,
    }),
  );
  const payload = await response.json();

  return { response, payload };
}

function taskParams(id) {
  return { params: Promise.resolve({ id }) };
}

describe.skipIf(!databaseUrl)("task draft endpoints", () => {
  beforeAll(() => {
    process.env.AI_DRIVER = "mock";
    process.env.NODE_ENV = "test";
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await getDb()
        .delete(tasks)
        .where(inArray(tasks.customerId, createdUserIds));
      await getDb().delete(users).where(inArray(users.id, createdUserIds));
    }
  });

  it("creates a draft preserving the original description separately", async () => {
    const user = await registerVerifiedUser("create");
    const { response, payload } = await createTask(user.token);

    expect(response.status).toBe(201);
    expect(payload.data.status).toBe("draft");
    expect(payload.data.originalDescription).toBe("Nal se paani tapak raha hai");
    expect(payload.data.interpretedDescription).toBe(
      "A leaking tap needs plumbing repair.",
    );
    expect(payload.data.budgetMinorUnits).toBe(50000);
    expect(payload.data.currency).toBe("INR");
  });

  it("reads and lists own tasks", async () => {
    const user = await registerVerifiedUser("read");
    const { payload } = await createTask(user.token);
    const id = payload.data.id;

    const readResponse = await getTaskRoute(
      apiRequest(`http://localhost/api/v1/tasks/${id}`, { token: user.token }),
      taskParams(id),
    );
    const readPayload = await readResponse.json();
    expect(readResponse.status).toBe(200);
    expect(readPayload.data.id).toBe(id);

    const listResponse = await listTasks(
      apiRequest("http://localhost/api/v1/tasks?status=draft", {
        token: user.token,
      }),
    );
    const listPayload = await listResponse.json();
    expect(listResponse.status).toBe(200);
    expect(listPayload.data.map((task) => task.id)).toContain(id);
    expect(listPayload.meta.pagination.total).toBeGreaterThanOrEqual(1);
  });

  it("updates an editable draft while keeping the original text", async () => {
    const user = await registerVerifiedUser("update");
    const { payload } = await createTask(user.token);
    const id = payload.data.id;

    const response = await updateTaskRoute(
      apiRequest(`http://localhost/api/v1/tasks/${id}`, {
        method: "PATCH",
        body: {
          title: "Kitchen tap leak",
          interpretedDescription: "Repair a leaking kitchen mixer tap.",
          budgetNegotiable: true,
        },
        token: user.token,
      }),
      taskParams(id),
    );
    const updated = await response.json();

    expect(response.status).toBe(200);
    expect(updated.data.title).toBe("Kitchen tap leak");
    expect(updated.data.budgetNegotiable).toBe(true);
    expect(updated.data.originalDescription).toBe("Nal se paani tapak raha hai");
  });

  it("hides tasks owned by another customer", async () => {
    const owner = await registerVerifiedUser("owner");
    const other = await registerVerifiedUser("other");
    const { payload } = await createTask(owner.token);
    const id = payload.data.id;

    const readResponse = await getTaskRoute(
      apiRequest(`http://localhost/api/v1/tasks/${id}`, { token: other.token }),
      taskParams(id),
    );
    expect(readResponse.status).toBe(404);

    const updateResponse = await updateTaskRoute(
      apiRequest(`http://localhost/api/v1/tasks/${id}`, {
        method: "PATCH",
        body: { title: "Hijacked" },
        token: other.token,
      }),
      taskParams(id),
    );
    expect(updateResponse.status).toBe(404);
  });

  it("refuses to edit a task that is no longer a draft", async () => {
    const user = await registerVerifiedUser("frozen");
    const { payload } = await createTask(user.token);
    const id = payload.data.id;

    await getDb()
      .update(tasks)
      .set({ status: "published" })
      .where(eq(tasks.id, id));

    const response = await updateTaskRoute(
      apiRequest(`http://localhost/api/v1/tasks/${id}`, {
        method: "PATCH",
        body: { title: "Too late" },
        token: user.token,
      }),
      taskParams(id),
    );
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.error.code).toBe("TASK_NOT_EDITABLE");
  });

  it("rejects unknown catalog references", async () => {
    const user = await registerVerifiedUser("refs");
    const { response } = await createTask(user.token, {
      categoryId: randomUUID(),
    });

    expect(response.status).toBe(422);
  });

  it("requires authentication", async () => {
    const response = await listTasks(
      apiRequest("http://localhost/api/v1/tasks"),
    );

    expect(response.status).toBe(401);
  });
});
