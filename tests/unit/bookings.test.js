import { describe, expect, it } from "vitest";
import {
  availabilityExceptions,
  bookings,
  providerAvailability,
} from "@/lib/db/schema/bookings.js";
import { backgroundJobs } from "@/lib/db/schema/jobs.js";
import {
  emailDeliveries,
  notifications,
} from "@/lib/db/schema/messaging.js";
import { providerProfiles } from "@/lib/db/schema/providers.js";
import {
  taskAssignments,
  taskLocations,
  tasks,
} from "@/lib/db/schema/tasks.js";
import { auditLogs, users } from "@/lib/db/schema/users.js";
import { AUDIT_ACTIONS } from "@/modules/audit/audit.service.js";
import { ForbiddenError } from "@/modules/auth/authorization.js";
import {
  BookingConflictError,
  BookingExistsError,
  BookingNotAllowedError,
  BookingNotCancellableError,
  BookingNotFoundError,
  ProviderNotAvailableError,
  cancelBooking,
  createBookingForTask,
  getTaskBooking,
} from "@/modules/bookings/bookings.service.js";
import {
  ValidationError,
  validateBookingCreate,
} from "@/modules/bookings/bookings.validation.js";

const CUSTOMER = "11111111-1111-4111-8111-111111111111";
const OTHER_USER = "22222222-2222-4222-8222-222222222222";
const TASK_ID = "33333333-3333-4333-8333-333333333333";
const ASSIGNMENT_ID = "44444444-4444-4444-8444-444444444444";
const PROVIDER_ID = "55555555-5555-4555-8555-555555555555";
const BOOKING_ID = "66666666-6666-4666-8666-666666666666";
const LOCATION_ID = "77777777-7777-4777-8777-777777777777";
const CREATED_BOOKING_ID = "88888888-8888-4888-8888-888888888888";
const START = new Date("2026-12-07T09:00:00Z");
const END = new Date("2026-12-07T10:00:00Z");

function buildInput(overrides = {}) {
  return {
    scheduledStart: START,
    scheduledEnd: END,
    timezone: "UTC",
    notes: "Use the side entrance.",
    ...overrides,
  };
}

function buildTask(overrides = {}) {
  return {
    id: TASK_ID,
    customerId: CUSTOMER,
    status: "assigned",
    ...overrides,
  };
}

function buildAssignment(overrides = {}) {
  return {
    id: ASSIGNMENT_ID,
    taskId: TASK_ID,
    providerProfileId: PROVIDER_ID,
    status: "active",
    ...overrides,
  };
}

function buildProfile(overrides = {}) {
  return {
    id: PROVIDER_ID,
    userId: "99999999-9999-4999-8999-999999999999",
    status: "approved",
    isAvailable: true,
    ...overrides,
  };
}

function buildBooking(overrides = {}) {
  return {
    id: BOOKING_ID,
    taskId: TASK_ID,
    assignmentId: ASSIGNMENT_ID,
    providerProfileId: PROVIDER_ID,
    customerId: CUSTOMER,
    taskLocationId: null,
    status: "confirmed",
    scheduledStart: START,
    scheduledEnd: END,
    timezone: "UTC",
    notes: null,
    addressRevealedAt: null,
    cancelledAt: null,
    completedAt: null,
    createdAt: new Date("2026-12-01T00:00:00Z"),
    updatedAt: new Date("2026-12-01T00:00:00Z"),
    ...overrides,
  };
}

function createFakeDatabase({
  task = buildTask(),
  assignment = buildAssignment(),
  profile = buildProfile(),
  existingBooking = null,
  booking = null,
  weeklySlots = [
    {
      dayOfWeek: 1,
      startTime: "09:00",
      endTime: "11:00",
      isAvailable: true,
      timezone: "UTC",
    },
  ],
  exceptions = [],
  location = { id: LOCATION_ID },
  insertError = null,
} = {}) {
  const auditEvents = [];
  const bookingInserts = [];
  const notificationInserts = [];
  const emailDeliveryInserts = [];
  const jobInserts = [];
  const updates = [];

  function rowsFor(table) {
    if (table === tasks) return task ? [task] : [];
    if (table === taskAssignments) return assignment ? [assignment] : [];
    if (table === providerProfiles) return profile ? [profile] : [];
    if (table === bookings) {
      return booking ? [booking] : existingBooking ? [existingBooking] : [];
    }
    if (table === providerAvailability) return weeklySlots;
    if (table === availabilityExceptions) return exceptions;
    if (table === taskLocations) return location ? [location] : [];
    if (table === users) {
      return profile
        ? [{ id: profile.userId, email: "provider@example.com" }]
        : [];
    }
    return [];
  }

  const database = {
    select: () => ({
      from: (table) => {
        const rows = rowsFor(table);
        const builder = {
          where: () => builder,
          orderBy: () => builder,
          limit: () => builder,
          then: (resolve, reject) => Promise.resolve(rows).then(resolve, reject),
          catch: (reject) => Promise.resolve(rows).catch(reject),
        };

        return builder;
      },
    }),
    insert: (table) => ({
      values: (values) => {
        if (table === bookings) {
          bookingInserts.push(values);

          if (insertError) {
            return { returning: () => Promise.reject(insertError) };
          }

          return {
            returning: () =>
              Promise.resolve([{ id: CREATED_BOOKING_ID, ...values }]),
          };
        }

        if (table === auditLogs) {
          auditEvents.push(values);

          return {
            returning: () => Promise.resolve([{ id: "audit-event", ...values }]),
          };
        }

        if (table === notifications) {
          const row = { id: "notification-1", readAt: null, ...values };
          notificationInserts.push(row);

          return { returning: () => Promise.resolve([row]) };
        }

        if (table === emailDeliveries) {
          const row = { id: "delivery-1", ...values };
          emailDeliveryInserts.push(row);

          return { returning: () => Promise.resolve([row]) };
        }

        if (table === backgroundJobs) {
          const row = { id: "job-1", ...values };
          jobInserts.push(row);

          return {
            onConflictDoNothing: () => ({
              returning: () => Promise.resolve([row]),
            }),
          };
        }

        throw new Error("Unexpected insert");
      },
    }),
    update: (table) => ({
      set: (values) => {
        updates.push({ table, values });

        return {
          where: () => ({
            returning: () => {
              const base = booking ?? existingBooking ?? {};

              return Promise.resolve([{ ...base, ...values }]);
            },
          }),
        };
      },
    }),
    transaction: async (callback) => callback(database),
  };

  return {
    database,
    auditEvents,
    bookingInserts,
    notificationInserts,
    emailDeliveryInserts,
    jobInserts,
    updates,
  };
}

describe("validateBookingCreate", () => {
  it("parses a valid payload", () => {
    const input = validateBookingCreate({
      scheduledStart: "2026-12-07T09:00:00Z",
      scheduledEnd: "2026-12-07T10:00:00Z",
      timezone: "Asia/Kolkata",
      notes: "  Side entrance  ",
    });

    expect(input.scheduledStart).toEqual(START);
    expect(input.scheduledEnd).toEqual(END);
    expect(input.timezone).toBe("Asia/Kolkata");
    expect(input.notes).toBe("Side entrance");
  });

  it("rejects timestamps without an explicit timezone", () => {
    expect(() =>
      validateBookingCreate({
        scheduledStart: "2026-12-07T09:00:00",
        scheduledEnd: "2026-12-07T10:00:00Z",
        timezone: "UTC",
      }),
    ).toThrow(ValidationError);
  });

  it("rejects an end time before the start time", () => {
    expect(() =>
      validateBookingCreate({
        scheduledStart: "2026-12-07T10:00:00Z",
        scheduledEnd: "2026-12-07T09:00:00Z",
        timezone: "UTC",
      }),
    ).toThrow("Scheduled end must be after scheduled start.");
  });

  it("rejects an invalid IANA timezone", () => {
    expect(() =>
      validateBookingCreate({
        scheduledStart: "2026-12-07T09:00:00Z",
        scheduledEnd: "2026-12-07T10:00:00Z",
        timezone: "Mars/Olympus",
      }),
    ).toThrow("Timezone must be a valid IANA timezone.");
  });

  it("rejects notes over the limit", () => {
    expect(() =>
      validateBookingCreate({
        scheduledStart: "2026-12-07T09:00:00Z",
        scheduledEnd: "2026-12-07T10:00:00Z",
        timezone: "UTC",
        notes: "x".repeat(1001),
      }),
    ).toThrow(ValidationError);
  });
});

describe("createBookingForTask", () => {
  it("creates a confirmed booking and records an audit event", async () => {
    const fake = createFakeDatabase();

    const result = await createBookingForTask(
      { id: CUSTOMER },
      TASK_ID,
      buildInput(),
      { database: fake.database, now: new Date("2026-12-01T00:00:00Z") },
    );

    expect(result).toMatchObject({
      id: CREATED_BOOKING_ID,
      taskId: TASK_ID,
      assignmentId: ASSIGNMENT_ID,
      providerProfileId: PROVIDER_ID,
      taskLocationId: LOCATION_ID,
      status: "confirmed",
      timezone: "UTC",
      notes: "Use the side entrance.",
    });
    expect(fake.bookingInserts[0]).toMatchObject({
      taskId: TASK_ID,
      assignmentId: ASSIGNMENT_ID,
      providerProfileId: PROVIDER_ID,
      customerId: CUSTOMER,
      taskLocationId: LOCATION_ID,
      status: "confirmed",
      scheduledStart: START,
      scheduledEnd: END,
    });
    expect(fake.auditEvents[0]).toMatchObject({
      actorUserId: CUSTOMER,
      action: AUDIT_ACTIONS.BOOKING_CREATED,
      entityType: "booking",
      entityId: CREATED_BOOKING_ID,
    });
    expect(fake.notificationInserts[0]).toMatchObject({
      userId: buildProfile().userId,
      taskId: TASK_ID,
      type: "booking_confirmed",
      data: {
        kind: "booking",
        bookingId: CREATED_BOOKING_ID,
      },
    });
    expect(fake.emailDeliveryInserts[0]).toMatchObject({
      userId: buildProfile().userId,
      notificationId: "notification-1",
      recipientEmail: "provider@example.com",
      status: "queued",
    });
    expect(fake.jobInserts[0]).toMatchObject({
      type: "email.send",
      payload: { emailDeliveryId: "delivery-1" },
    });
  });

  it("rejects a non-owner", async () => {
    const fake = createFakeDatabase();

    await expect(
      createBookingForTask({ id: OTHER_USER }, TASK_ID, buildInput(), {
        database: fake.database,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("rejects a task that is not assigned", async () => {
    const fake = createFakeDatabase({
      task: buildTask({ status: "offers_received" }),
    });

    await expect(
      createBookingForTask({ id: CUSTOMER }, TASK_ID, buildInput(), {
        database: fake.database,
      }),
    ).rejects.toBeInstanceOf(BookingNotAllowedError);
  });

  it("rejects a task without an active assignment", async () => {
    const fake = createFakeDatabase({ assignment: null });

    await expect(
      createBookingForTask({ id: CUSTOMER }, TASK_ID, buildInput(), {
        database: fake.database,
      }),
    ).rejects.toThrow("The task does not have an active assignment.");
  });

  it("rejects an unapproved provider", async () => {
    const fake = createFakeDatabase({
      profile: buildProfile({ status: "pending" }),
    });

    await expect(
      createBookingForTask({ id: CUSTOMER }, TASK_ID, buildInput(), {
        database: fake.database,
      }),
    ).rejects.toBeInstanceOf(ProviderNotAvailableError);
  });

  it("rejects a disabled provider", async () => {
    const fake = createFakeDatabase({
      profile: buildProfile({ isAvailable: false }),
    });

    await expect(
      createBookingForTask({ id: CUSTOMER }, TASK_ID, buildInput(), {
        database: fake.database,
      }),
    ).rejects.toBeInstanceOf(ProviderNotAvailableError);
  });

  it("rejects a window outside availability", async () => {
    const fake = createFakeDatabase({ weeklySlots: [] });

    await expect(
      createBookingForTask({ id: CUSTOMER }, TASK_ID, buildInput(), {
        database: fake.database,
      }),
    ).rejects.toThrow("outside the provider's weekly availability");
  });

  it("rejects a task that already has an active booking", async () => {
    const fake = createFakeDatabase({ existingBooking: buildBooking() });

    await expect(
      createBookingForTask({ id: CUSTOMER }, TASK_ID, buildInput(), {
        database: fake.database,
      }),
    ).rejects.toBeInstanceOf(BookingExistsError);
  });

  it("maps an exclusion constraint violation to a booking conflict", async () => {
    const fake = createFakeDatabase({ insertError: { code: "23P01" } });

    await expect(
      createBookingForTask({ id: CUSTOMER }, TASK_ID, buildInput(), {
        database: fake.database,
      }),
    ).rejects.toBeInstanceOf(BookingConflictError);
  });

  it("maps a unique constraint violation to an existing booking", async () => {
    const fake = createFakeDatabase({
      insertError: {
        code: "23505",
        constraint: "bookings_one_active_per_task_unique",
      },
    });

    await expect(
      createBookingForTask({ id: CUSTOMER }, TASK_ID, buildInput(), {
        database: fake.database,
      }),
    ).rejects.toBeInstanceOf(BookingExistsError);
  });
});

describe("getTaskBooking", () => {
  it("returns the latest booking for the customer", async () => {
    const fake = createFakeDatabase({ booking: buildBooking() });

    const result = await getTaskBooking({ id: CUSTOMER }, TASK_ID, {
      database: fake.database,
    });

    expect(result.id).toBe(BOOKING_ID);
  });

  it("allows the assigned provider to read the booking", async () => {
    const fake = createFakeDatabase({
      booking: buildBooking(),
      profile: buildProfile(),
    });

    const result = await getTaskBooking({ id: buildProfile().userId }, TASK_ID, {
      database: fake.database,
    });

    expect(result.id).toBe(BOOKING_ID);
  });

  it("rejects an unrelated user", async () => {
    const fake = createFakeDatabase({ booking: buildBooking(), profile: null });

    await expect(
      getTaskBooking({ id: OTHER_USER }, TASK_ID, { database: fake.database }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("returns not found when the task has no booking", async () => {
    const fake = createFakeDatabase({ booking: null });

    await expect(
      getTaskBooking({ id: CUSTOMER }, TASK_ID, { database: fake.database }),
    ).rejects.toBeInstanceOf(BookingNotFoundError);
  });
});

describe("cancelBooking", () => {
  it("lets the customer cancel a confirmed booking", async () => {
    const fake = createFakeDatabase({ booking: buildBooking() });

    const result = await cancelBooking({ id: CUSTOMER }, BOOKING_ID, {
      database: fake.database,
      now: new Date("2026-12-02T00:00:00Z"),
    });

    expect(result.status).toBe("cancelled");
    expect(result.cancelledAt).toEqual(new Date("2026-12-02T00:00:00Z"));
    expect(fake.updates[0].values).toMatchObject({ status: "cancelled" });
    expect(fake.auditEvents[0]).toMatchObject({
      action: AUDIT_ACTIONS.BOOKING_CANCELLED,
      entityId: BOOKING_ID,
    });
  });

  it("lets the assigned provider cancel a booking", async () => {
    const fake = createFakeDatabase({
      booking: buildBooking(),
      profile: buildProfile(),
    });

    const result = await cancelBooking(
      { id: buildProfile().userId },
      BOOKING_ID,
      { database: fake.database },
    );

    expect(result.status).toBe("cancelled");
  });

  it("returns an already cancelled booking without another update", async () => {
    const fake = createFakeDatabase({
      booking: buildBooking({
        status: "cancelled",
        cancelledAt: new Date("2026-12-02T00:00:00Z"),
      }),
    });

    const result = await cancelBooking({ id: CUSTOMER }, BOOKING_ID, {
      database: fake.database,
    });

    expect(result.status).toBe("cancelled");
    expect(fake.updates).toHaveLength(0);
    expect(fake.auditEvents).toHaveLength(0);
  });

  it("rejects cancelling a completed booking", async () => {
    const fake = createFakeDatabase({
      booking: buildBooking({ status: "completed" }),
    });

    await expect(
      cancelBooking({ id: CUSTOMER }, BOOKING_ID, { database: fake.database }),
    ).rejects.toBeInstanceOf(BookingNotCancellableError);
  });

  it("rejects an unrelated user", async () => {
    const fake = createFakeDatabase({ booking: buildBooking(), profile: null });

    await expect(
      cancelBooking({ id: OTHER_USER }, BOOKING_ID, { database: fake.database }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("returns not found for a missing booking", async () => {
    const fake = createFakeDatabase({ booking: null });

    await expect(
      cancelBooking({ id: CUSTOMER }, BOOKING_ID, { database: fake.database }),
    ).rejects.toBeInstanceOf(BookingNotFoundError);
  });
});
