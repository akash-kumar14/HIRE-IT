import "dotenv/config";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db/client.js";
import {
  bookings,
  providerAvailability,
} from "@/lib/db/schema/bookings.js";
import { backgroundJobs } from "@/lib/db/schema/jobs.js";
import {
  emailDeliveries,
  notifications,
} from "@/lib/db/schema/messaging.js";
import { providerProfiles } from "@/lib/db/schema/providers.js";
import { offers, taskAssignments, tasks } from "@/lib/db/schema/tasks.js";
import { auditLogs, users } from "@/lib/db/schema/users.js";
import { createMockEmailAdapter } from "@/infrastructure/email/index.js";
import { createBookingForTask } from "@/modules/bookings/bookings.service.js";
import { runBackgroundJobs } from "@/modules/jobs/job-worker.service.js";
import { deleteNotificationsForTasks } from "./notification-cleanup.js";

const databaseUrl = process.env.DATABASE_URL;
const PAST = new Date("2020-01-01T00:00:00.000Z");
const START = new Date("2099-01-05T09:00:00Z");
const END = new Date("2099-01-05T10:00:00Z");
const userIds = [];
const profileIds = [];
const taskIds = [];

async function createUser(label) {
  const [user] = await getDb()
    .insert(users)
    .values({
      email: `m66-${label}-${randomUUID()}@example.com`,
      passwordHash: "integration-test-not-a-real-hash",
      fullName: `M6.6 ${label}`,
    })
    .returning();

  userIds.push(user.id);

  return user;
}

async function createAssignedTask(customerId, providerProfileId) {
  const [task] = await getDb()
    .insert(tasks)
    .values({
      customerId,
      title: "M6.6 assigned task",
      originalDescription: "Email failure isolation acceptance task",
      status: "assigned",
      mode: "remote",
      budgetMinorUnits: 100000,
      publishedAt: PAST,
    })
    .returning();

  taskIds.push(task.id);

  const [offer] = await getDb()
    .insert(offers)
    .values({
      taskId: task.id,
      providerProfileId,
      status: "accepted",
      amountMinorUnits: 100000,
      agreedAmountMinorUnits: 100000,
      agreedCurrency: "INR",
      submittedAt: PAST,
      acceptedAt: PAST,
    })
    .returning();

  await getDb().insert(taskAssignments).values({
    taskId: task.id,
    offerId: offer.id,
    providerProfileId,
    status: "active",
    agreedAmountMinorUnits: 100000,
    assignedAt: PAST,
  });

  return task;
}

describe.skipIf(!databaseUrl)("M6.6 acceptance", () => {
  let customer;
  let providerUser;
  let provider;
  let task;
  let booking;

  beforeAll(async () => {
    customer = await createUser("customer");
    providerUser = await createUser("provider");

    [provider] = await getDb()
      .insert(providerProfiles)
      .values({
        userId: providerUser.id,
        displayName: "M6.6 Provider",
        status: "approved",
        isAvailable: true,
        submittedAt: PAST,
        approvedAt: PAST,
      })
      .returning();

    profileIds.push(provider.id);

    await getDb()
      .insert(providerAvailability)
      .values(
        Array.from({ length: 7 }, (_, dayOfWeek) => ({
          providerProfileId: provider.id,
          dayOfWeek,
          startTime: "00:00",
          endTime: "23:59",
          timezone: "UTC",
          isAvailable: true,
        })),
      );

    task = await createAssignedTask(customer.id, provider.id);
  }, 60_000);

  afterAll(async () => {
    if (booking) {
      await getDb().delete(bookings).where(eq(bookings.id, booking.id));
      await getDb()
        .delete(auditLogs)
        .where(eq(auditLogs.entityId, booking.id));
    }
    await deleteNotificationsForTasks(getDb(), taskIds);
    if (taskIds.length > 0) {
      await getDb()
        .delete(taskAssignments)
        .where(inArray(taskAssignments.taskId, taskIds));
      await getDb().delete(offers).where(inArray(offers.taskId, taskIds));
      await getDb().delete(tasks).where(inArray(tasks.id, taskIds));
    }
    if (profileIds.length > 0) {
      await getDb()
        .delete(providerAvailability)
        .where(inArray(providerAvailability.providerProfileId, profileIds));
      await getDb()
        .delete(providerProfiles)
        .where(inArray(providerProfiles.id, profileIds));
    }
    if (userIds.length > 0) {
      await getDb().delete(users).where(inArray(users.id, userIds));
    }
  }, 60_000);

  it("keeps a confirmed booking when its notification email fails", async () => {
    booking = await createBookingForTask(
      customer,
      task.id,
      {
        scheduledStart: START,
        scheduledEnd: END,
        timezone: "UTC",
        notes: "M6.6 acceptance",
      },
      { now: PAST },
    );

    expect(booking.status).toBe("confirmed");

    const [notification] = await getDb()
      .select()
      .from(notifications)
      .where(eq(notifications.taskId, task.id))
      .limit(1);
    expect(notification).toMatchObject({
      userId: providerUser.id,
      type: "booking_confirmed",
      data: {
        kind: "booking",
        bookingId: booking.id,
      },
    });

    const [delivery] = await getDb()
      .select()
      .from(emailDeliveries)
      .where(eq(emailDeliveries.notificationId, notification.id))
      .limit(1);
    expect(delivery).toMatchObject({
      userId: providerUser.id,
      recipientEmail: providerUser.email,
      status: "queued",
    });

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
      .set({ priority: 1000, availableAt: PAST })
      .where(eq(backgroundJobs.id, job.id));

    const failedRun = await runBackgroundJobs({
      database: getDb(),
      max: 1,
      workerId: "m66-test-worker",
      retryDelayMs: 0,
      emailAdapter: {
        driver: "test",
        async send() {
          throw new Error("email provider unavailable");
        },
      },
    });

    expect(failedRun).toMatchObject({ claimed: 1, retried: 1 });

    const [stillConfirmed] = await getDb()
      .select()
      .from(bookings)
      .where(eq(bookings.id, booking.id))
      .limit(1);
    expect(stillConfirmed.status).toBe("confirmed");

    const [failedDelivery] = await getDb()
      .select()
      .from(emailDeliveries)
      .where(eq(emailDeliveries.id, delivery.id))
      .limit(1);
    expect(failedDelivery.status).toBe("failed");

    await getDb()
      .update(backgroundJobs)
      .set({ priority: 1000, availableAt: PAST })
      .where(eq(backgroundJobs.id, job.id));

    const emailAdapter = createMockEmailAdapter();
    const successRun = await runBackgroundJobs({
      database: getDb(),
      max: 1,
      workerId: "m66-test-worker",
      emailAdapter,
    });

    expect(successRun).toMatchObject({ claimed: 1, succeeded: 1 });
    expect(emailAdapter.sent[0]).toMatchObject({
      to: providerUser.email,
      subject: "Booking confirmed",
    });

    const [sentDelivery] = await getDb()
      .select()
      .from(emailDeliveries)
      .where(eq(emailDeliveries.id, delivery.id))
      .limit(1);
    expect(sentDelivery.status).toBe("sent");
  });
});
