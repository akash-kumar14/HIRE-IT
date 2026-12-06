import "dotenv/config";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db/client.js";
import { conversations } from "@/lib/db/schema/messaging.js";
import { providerProfiles } from "@/lib/db/schema/providers.js";
import { offers, tasks } from "@/lib/db/schema/tasks.js";
import { users } from "@/lib/db/schema/users.js";
import { ForbiddenError } from "@/modules/auth/authorization.js";
import {
  MessageNotAllowedError,
  listTaskMessages,
  sendTaskMessage,
} from "@/modules/messaging/messaging.service.js";

const databaseUrl = process.env.DATABASE_URL;
const PAST = new Date("2020-01-01T00:00:00.000Z");
const allowedRateLimiter = async () => ({
  allowed: true,
  retryAfterSeconds: 0,
});

const userIds = [];
const profileIds = [];
const taskIds = [];
const offerIds = [];

async function createUser(label) {
  const [user] = await getDb()
    .insert(users)
    .values({
      email: `m63-${label}-${randomUUID()}@example.com`,
      passwordHash: "integration-test-not-a-real-hash",
      fullName: `M6.3 ${label}`,
    })
    .returning();

  userIds.push(user.id);

  return user;
}

async function createProvider(label, status = "approved") {
  const user = await createUser(label);
  const [profile] = await getDb()
    .insert(providerProfiles)
    .values({
      userId: user.id,
      displayName: `Provider ${label}`,
      status,
      isAvailable: true,
      submittedAt: PAST,
      approvedAt: status === "approved" ? PAST : null,
    })
    .returning();

  profileIds.push(profile.id);

  return { user, profile };
}

async function createTask(customerId, label, status = "offers_received") {
  const [task] = await getDb()
    .insert(tasks)
    .values({
      customerId,
      title: `M6.3 ${label}`,
      originalDescription: `Integration task for ${label}`,
      status,
      mode: "remote",
      budgetMinorUnits: 100000,
      publishedAt: PAST,
    })
    .returning();

  taskIds.push(task.id);

  return task;
}

async function addOffer(taskId, providerProfileId, status = "submitted") {
  const [offer] = await getDb()
    .insert(offers)
    .values({
      taskId,
      providerProfileId,
      status,
      amountMinorUnits: 100000,
      agreedAmountMinorUnits: status === "accepted" ? 100000 : null,
      agreedCurrency: status === "accepted" ? "INR" : null,
      submittedAt: PAST,
      acceptedAt: status === "accepted" ? PAST : null,
    })
    .returning();

  offerIds.push(offer.id);

  return offer;
}

describe.skipIf(!databaseUrl)("M6.3 task messaging", () => {
  let customer;
  let otherCustomer;
  let providerOne;
  let providerTwo;
  let providerWithoutOffer;
  let task;
  let cancelledTask;

  beforeAll(async () => {
    customer = await createUser("customer");
    otherCustomer = await createUser("other-customer");
    providerOne = await createProvider("one");
    providerTwo = await createProvider("two");
    providerWithoutOffer = await createProvider("no-offer");

    task = await createTask(customer.id, "main");
    cancelledTask = await createTask(customer.id, "cancelled", "cancelled");

    await addOffer(task.id, providerOne.profile.id);
    await addOffer(task.id, providerTwo.profile.id, "accepted");
    await addOffer(cancelledTask.id, providerOne.profile.id);
  }, 60_000);

  afterAll(async () => {
    if (taskIds.length > 0) {
      await getDb()
        .delete(conversations)
        .where(inArray(conversations.taskId, taskIds));
    }
    if (offerIds.length > 0) {
      await getDb().delete(offers).where(inArray(offers.id, offerIds));
    }
    if (taskIds.length > 0) {
      await getDb().delete(tasks).where(inArray(tasks.id, taskIds));
    }
    if (profileIds.length > 0) {
      await getDb()
        .delete(providerProfiles)
        .where(inArray(providerProfiles.id, profileIds));
    }
    if (userIds.length > 0) {
      await getDb().delete(users).where(inArray(users.id, userIds));
    }
  }, 60_000);

  it("creates conversations and returns only participant-visible messages", async () => {
    const first = await sendTaskMessage(
      providerOne.user,
      task.id,
      { body: "I can do this tomorrow.", providerProfileId: null },
      { rateLimiter: allowedRateLimiter },
    );

    expect(first.senderRole).toBe("provider");
    expect(first.providerProfileId).toBe(providerOne.profile.id);

    const customerView = await listTaskMessages(
      customer,
      task.id,
      {},
      { database: getDb() },
    );
    expect(customerView.items).toHaveLength(1);
    expect(customerView.items[0].body).toBe("I can do this tomorrow.");

    const reply = await sendTaskMessage(
      customer,
      task.id,
      { body: "Yes, please.", providerProfileId: providerOne.profile.id },
      { rateLimiter: allowedRateLimiter },
    );
    expect(reply.senderRole).toBe("customer");

    const providerView = await listTaskMessages(
      providerOne.user,
      task.id,
      {},
      { database: getDb() },
    );
    expect(providerView.items.map((message) => message.body)).toEqual([
      "I can do this tomorrow.",
      "Yes, please.",
    ]);

    await expect(
      listTaskMessages(providerWithoutOffer.user, task.id, {}, {
        database: getDb(),
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    await expect(
      sendTaskMessage(
        providerWithoutOffer.user,
        task.id,
        { body: "Hello", providerProfileId: null },
        { rateLimiter: allowedRateLimiter },
      ),
    ).rejects.toBeInstanceOf(MessageNotAllowedError);

    await expect(
      sendTaskMessage(
        customer,
        task.id,
        {
          body: "Hello",
          providerProfileId: providerWithoutOffer.profile.id,
        },
        { rateLimiter: allowedRateLimiter },
      ),
    ).rejects.toBeInstanceOf(MessageNotAllowedError);

    await expect(
      listTaskMessages(otherCustomer, task.id, {}, { database: getDb() }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  }, 90_000);

  it("keeps provider conversations separate while the customer sees all task threads", async () => {
    const message = await sendTaskMessage(
      customer,
      task.id,
      { body: "Can you also check the wiring?", providerProfileId: providerTwo.profile.id },
      { rateLimiter: allowedRateLimiter },
    );

    expect(message.providerProfileId).toBe(providerTwo.profile.id);

    const providerTwoView = await listTaskMessages(
      providerTwo.user,
      task.id,
      {},
      { database: getDb() },
    );
    expect(providerTwoView.items).toHaveLength(1);
    expect(providerTwoView.items[0].body).toBe(
      "Can you also check the wiring?",
    );

    const customerView = await listTaskMessages(
      customer,
      task.id,
      {},
      { database: getDb() },
    );
    expect(
      new Set(customerView.items.map((item) => item.providerProfileId)),
    ).toEqual(
      new Set([providerOne.profile.id, providerTwo.profile.id]),
    );
  }, 90_000);

  it("blocks new messages on cancelled tasks", async () => {
    await expect(
      sendTaskMessage(
        providerOne.user,
        cancelledTask.id,
        { body: "Hello", providerProfileId: null },
        { rateLimiter: allowedRateLimiter },
      ),
    ).rejects.toBeInstanceOf(MessageNotAllowedError);
  }, 90_000);

  it("preserves conversation history after an offer is withdrawn but blocks new sends", async () => {
    await getDb()
      .update(offers)
      .set({ status: "withdrawn", withdrawnAt: new Date() })
      .where(eq(offers.id, offerIds[0]));

    const history = await listTaskMessages(
      providerOne.user,
      task.id,
      {},
      { database: getDb() },
    );
    expect(history.items).toHaveLength(2);

    await expect(
      sendTaskMessage(
        providerOne.user,
        task.id,
        { body: "One more thing", providerProfileId: null },
        { rateLimiter: allowedRateLimiter },
      ),
    ).rejects.toBeInstanceOf(MessageNotAllowedError);
  }, 90_000);
});
