import "dotenv/config";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db/client.js";
import { backgroundJobs } from "@/lib/db/schema/jobs.js";
import {
  emailDeliveries,
  notifications,
} from "@/lib/db/schema/messaging.js";
import { users } from "@/lib/db/schema/users.js";
import { createMockEmailAdapter } from "@/infrastructure/email/index.js";
import { runBackgroundJobs } from "@/modules/jobs/job-worker.service.js";
import {
  createNotification,
  listNotifications,
  markNotificationRead,
} from "@/modules/notifications/notifications.service.js";

const databaseUrl = process.env.DATABASE_URL;
const userIds = [];
const notificationIds = [];
const deliveryIds = [];
const NOW = new Date("2026-12-06T10:00:00Z");
const PAST = new Date("2020-01-01T00:00:00Z");

async function createUser(label) {
  const [user] = await getDb()
    .insert(users)
    .values({
      email: `m65-${label}-${randomUUID()}@example.com`,
      passwordHash: "integration-test-not-a-real-hash",
      fullName: `M6.5 ${label}`,
    })
    .returning();

  userIds.push(user.id);

  return user;
}

describe.skipIf(!databaseUrl)("M6.5 notifications and email jobs", () => {
  let user;
  let otherUser;
  let notification;
  let delivery;

  beforeAll(async () => {
    user = await createUser("user");
    otherUser = await createUser("other");
  }, 60_000);

  afterAll(async () => {
    if (deliveryIds.length > 0) {
      await getDb()
        .delete(backgroundJobs)
        .where(
          inArray(
            backgroundJobs.idempotencyKey,
            deliveryIds.map((id) => `email_delivery:${id}`),
          ),
        );
      await getDb()
        .delete(emailDeliveries)
        .where(inArray(emailDeliveries.id, deliveryIds));
    }
    if (notificationIds.length > 0) {
      await getDb()
        .delete(notifications)
        .where(inArray(notifications.id, notificationIds));
    }
    if (userIds.length > 0) {
      await getDb().delete(users).where(inArray(users.id, userIds));
    }
  }, 60_000);

  it("creates, lists, and marks a notification with queued email", async () => {
    const created = await createNotification(
      {
        userId: user.id,
        type: "booking_confirmed",
        title: "Booking confirmed",
        body: "Your booking is confirmed.",
        data: { kind: "booking" },
        email: true,
      },
      { database: getDb(), now: NOW },
    );

    notification = created.notification;
    delivery = created.emailDelivery;
    notificationIds.push(notification.id);
    deliveryIds.push(delivery.id);

    expect(delivery.status).toBe("queued");
    expect(delivery.recipientEmail).toBe(user.email);

    const inbox = await listNotifications(user, {}, { database: getDb() });
    expect(inbox.items.map((item) => item.id)).toContain(notification.id);
    expect(inbox.unreadCount).toBeGreaterThanOrEqual(1);

    const otherInbox = await listNotifications(
      otherUser,
      {},
      { database: getDb() },
    );
    expect(otherInbox.items.map((item) => item.id)).not.toContain(
      notification.id,
    );

    const read = await markNotificationRead(user, notification.id, {
      database: getDb(),
      now: NOW,
    });
    expect(read.readAt).toEqual(NOW);

    const reread = await markNotificationRead(user, notification.id, {
      database: getDb(),
      now: new Date("2026-12-06T11:00:00Z"),
    });
    expect(reread.readAt).toEqual(NOW);
  });

  it("keeps the notification when email delivery fails and retries the job", async () => {
    const [job] = await getDb()
      .select()
      .from(backgroundJobs)
      .where(
        eq(
          backgroundJobs.idempotencyKey,
          `email_delivery:${delivery.id}`,
        ),
      )
      .limit(1);

    expect(job).toBeTruthy();

    await getDb()
      .update(backgroundJobs)
      .set({ priority: 1000, availableAt: PAST, updatedAt: NOW })
      .where(eq(backgroundJobs.id, job.id));

    const failingAdapter = {
      driver: "test",
      async send() {
        throw new Error("provider unavailable");
      },
    };
    const failedRun = await runBackgroundJobs({
      database: getDb(),
      max: 1,
      workerId: "m65-test-worker",
      retryDelayMs: 0,
      emailAdapter: failingAdapter,
      now: () => NOW,
    });

    expect(failedRun).toMatchObject({ claimed: 1, retried: 1 });

    const [stillThere] = await getDb()
      .select()
      .from(notifications)
      .where(eq(notifications.id, notification.id))
      .limit(1);
    expect(stillThere).toBeTruthy();

    const [failedDelivery] = await getDb()
      .select()
      .from(emailDeliveries)
      .where(eq(emailDeliveries.id, delivery.id))
      .limit(1);
    expect(failedDelivery.status).toBe("failed");
    expect(failedDelivery.attempts).toBe(1);
    expect(failedDelivery.lastError).toBeTruthy();

    const [retryJob] = await getDb()
      .select()
      .from(backgroundJobs)
      .where(eq(backgroundJobs.id, job.id))
      .limit(1);
    expect(retryJob.status).toBe("failed");
    expect(retryJob.attempts).toBe(1);

    await getDb()
      .update(backgroundJobs)
      .set({ priority: 1000, availableAt: PAST, updatedAt: NOW })
      .where(eq(backgroundJobs.id, job.id));

    const emailAdapter = createMockEmailAdapter();
    const successRun = await runBackgroundJobs({
      database: getDb(),
      max: 1,
      workerId: "m65-test-worker",
      emailAdapter,
      now: () => NOW,
    });

    expect(successRun).toMatchObject({ claimed: 1, succeeded: 1 });
    expect(emailAdapter.sent).toHaveLength(1);
    expect(emailAdapter.sent[0]).toMatchObject({
      to: user.email,
      subject: "Booking confirmed",
    });

    const [sentDelivery] = await getDb()
      .select()
      .from(emailDeliveries)
      .where(eq(emailDeliveries.id, delivery.id))
      .limit(1);
    expect(sentDelivery.status).toBe("sent");
    expect(sentDelivery.attempts).toBe(2);
    expect(sentDelivery.sentAt).toEqual(NOW);

    const [completedJob] = await getDb()
      .select()
      .from(backgroundJobs)
      .where(eq(backgroundJobs.id, job.id))
      .limit(1);
    expect(completedJob.status).toBe("succeeded");
    expect(completedJob.attempts).toBe(2);
  });
});
