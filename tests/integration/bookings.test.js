import "dotenv/config";
import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db/client.js";
import {
  bookings,
  providerAvailability,
} from "@/lib/db/schema/bookings.js";
import { providerProfiles } from "@/lib/db/schema/providers.js";
import { offers, taskAssignments, tasks } from "@/lib/db/schema/tasks.js";
import { auditLogs, users } from "@/lib/db/schema/users.js";
import {
  BookingConflictError,
  BookingExistsError,
  cancelBooking,
  createBookingForTask,
  getTaskBooking,
} from "@/modules/bookings/bookings.service.js";
import { deleteNotificationsForTasks } from "./notification-cleanup.js";

const databaseUrl = process.env.DATABASE_URL;
const PAST = new Date("2020-01-01T00:00:00.000Z");
const DAY = new Date("2099-01-05T00:00:00.000Z");

const userIds = [];
const profileIds = [];
const taskIds = [];
const offerIds = [];
const bookingIds = [];

function windowFor(startHour, endHour) {
  const date = DAY.toISOString().slice(0, 10);

  return {
    scheduledStart: new Date(`${date}T${String(startHour).padStart(2, "0")}:00:00Z`),
    scheduledEnd: new Date(`${date}T${String(endHour).padStart(2, "0")}:00:00Z`),
    timezone: "UTC",
  };
}

async function createUser(label) {
  const [user] = await getDb()
    .insert(users)
    .values({
      email: `m62-${label}-${randomUUID()}@example.com`,
      passwordHash: "integration-test-not-a-real-hash",
      fullName: `M6.2 ${label}`,
    })
    .returning();

  userIds.push(user.id);

  return user;
}

async function createAssignedTask(customerId, providerProfileId, label) {
  const [task] = await getDb()
    .insert(tasks)
    .values({
      customerId,
      title: `M6.2 ${label}`,
      originalDescription: `Integration task for ${label}`,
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

  offerIds.push(offer.id);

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

describe.skipIf(!databaseUrl)("M6.2 booking conflicts", () => {
  let customer;
  let providerUser;
  let provider;

  beforeAll(async () => {
    customer = await createUser("customer");
    providerUser = await createUser("provider");

    [provider] = await getDb()
      .insert(providerProfiles)
      .values({
        userId: providerUser.id,
        displayName: "M6.2 Provider",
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
  }, 60_000);

  afterAll(async () => {
    if (taskIds.length > 0) {
      await getDb().delete(bookings).where(inArray(bookings.taskId, taskIds));
    }
    if (bookingIds.length > 0) {
      await getDb().delete(auditLogs).where(inArray(auditLogs.entityId, bookingIds));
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

  it("rejects overlapping confirmed bookings and allows non-overlapping ones", async () => {
    const taskA = await createAssignedTask(customer.id, provider.id, "overlap-a");
    const taskB = await createAssignedTask(customer.id, provider.id, "overlap-b");

    const first = await createBookingForTask(
      customer,
      taskA.id,
      windowFor(9, 11),
      { now: PAST },
    );
    bookingIds.push(first.id);

    await expect(
      createBookingForTask(customer, taskB.id, windowFor(10, 12), {
        now: PAST,
      }),
    ).rejects.toBeInstanceOf(BookingConflictError);

    const second = await createBookingForTask(
      customer,
      taskB.id,
      windowFor(11, 13),
      { now: PAST },
    );
    bookingIds.push(second.id);

    expect(second.status).toBe("confirmed");

    await expect(
      createBookingForTask(customer, taskA.id, windowFor(11, 12), {
        now: PAST,
      }),
    ).rejects.toBeInstanceOf(BookingExistsError);

    const read = await getTaskBooking(providerUser, taskB.id);
    expect(read.id).toBe(second.id);
  }, 90_000);

  it("allows a cancelled slot to be rebooked by the provider", async () => {
    const task = await createAssignedTask(customer.id, provider.id, "cancel");
    const created = await createBookingForTask(
      customer,
      task.id,
      windowFor(14, 15),
      { now: PAST },
    );
    bookingIds.push(created.id);

    const cancelled = await cancelBooking(providerUser, created.id);
    expect(cancelled.status).toBe("cancelled");

    const rebooked = await createBookingForTask(
      customer,
      task.id,
      windowFor(14, 15),
    );
    bookingIds.push(rebooked.id);

    expect(rebooked.id).not.toBe(created.id);
    expect(rebooked.status).toBe("confirmed");
  }, 90_000);

  it("lets exactly one concurrent overlapping booking win", async () => {
    const taskC = await createAssignedTask(customer.id, provider.id, "race-c");
    const taskD = await createAssignedTask(customer.id, provider.id, "race-d");

    const results = await Promise.allSettled([
      createBookingForTask(customer, taskC.id, windowFor(16, 18)),
      createBookingForTask(customer, taskD.id, windowFor(16, 18)),
    ]);

    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(BookingConflictError);
    bookingIds.push(fulfilled[0].value.id);
  }, 90_000);
});
