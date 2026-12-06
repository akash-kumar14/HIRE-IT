import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/lib/db/client.js";
import {
  availabilityExceptions,
  bookings,
  providerAvailability,
} from "@/lib/db/schema/bookings.js";
import { providerProfiles } from "@/lib/db/schema/providers.js";
import {
  taskAssignments,
  taskLocations,
  tasks,
} from "@/lib/db/schema/tasks.js";
import {
  AUDIT_ACTIONS,
  recordAuditEvent,
} from "@/modules/audit/audit.service.js";
import {
  assertCustomerOwnsTask,
  ForbiddenError,
} from "@/modules/auth/authorization.js";
import { createNotification } from "@/modules/notifications/notifications.service.js";
import { findProviderProfileByUserId } from "@/modules/providers/provider-applications.service.js";
import { TaskNotFoundError } from "@/modules/tasks/task-drafts.service.js";
import { evaluateBookingWindow } from "./booking-availability.js";

const ACTIVE_BOOKING_STATUSES = Object.freeze(["confirmed", "in_progress"]);

export class BookingNotFoundError extends Error {
  constructor(message = "Booking not found.") {
    super(message);
    this.name = "BookingNotFoundError";
    this.code = "BOOKING_NOT_FOUND";
    this.status = 404;
  }
}

export class BookingNotAllowedError extends Error {
  constructor(message = "A booking cannot be created for this task.") {
    super(message);
    this.name = "BookingNotAllowedError";
    this.code = "BOOKING_NOT_ALLOWED";
    this.status = 409;
  }
}

export class BookingExistsError extends Error {
  constructor(message = "An active booking already exists for this task.") {
    super(message);
    this.name = "BookingExistsError";
    this.code = "BOOKING_EXISTS";
    this.status = 409;
  }
}

export class BookingConflictError extends Error {
  constructor(message = "The provider already has a booking during that window.") {
    super(message);
    this.name = "BookingConflictError";
    this.code = "BOOKING_CONFLICT";
    this.status = 409;
  }
}

export class ProviderNotAvailableError extends Error {
  constructor(message = "The provider is not available for the requested window.") {
    super(message);
    this.name = "ProviderNotAvailableError";
    this.code = "PROVIDER_NOT_AVAILABLE";
    this.status = 409;
  }
}

export class BookingNotCancellableError extends Error {
  constructor(message = "This booking cannot be cancelled.") {
    super(message);
    this.name = "BookingNotCancellableError";
    this.code = "BOOKING_NOT_CANCELLABLE";
    this.status = 409;
  }
}

export function toBooking(booking) {
  return {
    id: booking.id,
    taskId: booking.taskId,
    assignmentId: booking.assignmentId,
    providerProfileId: booking.providerProfileId,
    taskLocationId: booking.taskLocationId,
    status: booking.status,
    scheduledStart: booking.scheduledStart,
    scheduledEnd: booking.scheduledEnd,
    timezone: booking.timezone,
    notes: booking.notes,
    addressRevealedAt: booking.addressRevealedAt,
    cancelledAt: booking.cancelledAt,
    completedAt: booking.completedAt,
    createdAt: booking.createdAt,
    updatedAt: booking.updatedAt,
  };
}

function findDatabaseError(error) {
  let current = error;

  while (current) {
    if (current.code) return current;
    current = current.cause;
  }

  return null;
}

function rethrowBookingWriteError(error) {
  const databaseError = findDatabaseError(error);
  const code = databaseError?.code;
  const constraint = databaseError?.constraint ?? "";

  if (code === "23P01" || constraint === "bookings_no_overlap") {
    throw new BookingConflictError();
  }

  if (code === "23505") {
    throw new BookingExistsError();
  }

  throw error;
}

async function assertCanAccessBooking(user, booking, database) {
  if (booking.customerId === user.id) return;

  const profile = await findProviderProfileByUserId(user.id, { database });

  if (profile && profile.id === booking.providerProfileId) return;

  throw new ForbiddenError();
}

export async function getTaskBooking(user, taskId, options = {}) {
  const { database = getDb() } = options;
  const [booking] = await database
    .select()
    .from(bookings)
    .where(eq(bookings.taskId, taskId))
    .orderBy(desc(bookings.createdAt))
    .limit(1);

  if (!booking) {
    throw new BookingNotFoundError();
  }

  await assertCanAccessBooking(user, booking, database);

  return toBooking(booking);
}

export async function createBookingForTask(user, taskId, input, options = {}) {
  const { database = getDb(), now = new Date() } = options;

  return database.transaction(async (tx) => {
    const [task] = await tx
      .select()
      .from(tasks)
      .where(eq(tasks.id, taskId))
      .limit(1);

    if (!task) {
      throw new TaskNotFoundError();
    }

    assertCustomerOwnsTask(task, user.id);

    if (task.status !== "assigned") {
      throw new BookingNotAllowedError(
        `A booking cannot be created while the task is ${task.status}.`,
      );
    }

    const [assignment] = await tx
      .select()
      .from(taskAssignments)
      .where(
        and(
          eq(taskAssignments.taskId, taskId),
          eq(taskAssignments.status, "active"),
        ),
      )
      .limit(1);

    if (!assignment) {
      throw new BookingNotAllowedError("The task does not have an active assignment.");
    }

    const [profile] = await tx
      .select()
      .from(providerProfiles)
      .where(eq(providerProfiles.id, assignment.providerProfileId))
      .limit(1);

    if (!profile || profile.status !== "approved") {
      throw new ProviderNotAvailableError("The assigned provider is not approved.");
    }

    const [existing] = await tx
      .select({ id: bookings.id })
      .from(bookings)
      .where(
        and(
          eq(bookings.taskId, taskId),
          inArray(bookings.status, ACTIVE_BOOKING_STATUSES),
        ),
      )
      .limit(1);

    if (existing) {
      throw new BookingExistsError();
    }

    const weeklySlots = await tx
      .select()
      .from(providerAvailability)
      .where(eq(providerAvailability.providerProfileId, profile.id));
    const exceptions = await tx
      .select()
      .from(availabilityExceptions)
      .where(eq(availabilityExceptions.providerProfileId, profile.id));
    const availability = evaluateBookingWindow({
      startsAt: input.scheduledStart,
      endsAt: input.scheduledEnd,
      timezone: input.timezone,
      weeklySlots,
      exceptions,
      providerAvailable: profile.isAvailable,
    });

    if (!availability.available) {
      throw new ProviderNotAvailableError(availability.message);
    }

    const [location] = await tx
      .select({ id: taskLocations.id })
      .from(taskLocations)
      .where(
        and(
          eq(taskLocations.taskId, taskId),
          eq(taskLocations.type, "service"),
        ),
      )
      .orderBy(desc(taskLocations.isPrimary))
      .limit(1);

    let created;

    try {
      [created] = await tx
        .insert(bookings)
        .values({
          taskId,
          assignmentId: assignment.id,
          providerProfileId: profile.id,
          customerId: task.customerId,
          taskLocationId: location?.id ?? null,
          status: "confirmed",
          scheduledStart: input.scheduledStart,
          scheduledEnd: input.scheduledEnd,
          timezone: input.timezone,
          notes: input.notes,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
    } catch (error) {
      rethrowBookingWriteError(error);
    }

    await recordAuditEvent(
      {
        actorUserId: user.id,
        action: AUDIT_ACTIONS.BOOKING_CREATED,
        entityType: "booking",
        entityId: created.id,
        metadata: {
          taskId,
          providerProfileId: profile.id,
          scheduledStart: input.scheduledStart.toISOString(),
          scheduledEnd: input.scheduledEnd.toISOString(),
          timezone: input.timezone,
        },
        createdAt: now,
      },
      { database: tx },
    );

    await createNotification(
      {
        userId: profile.userId,
        taskId,
        type: "booking_confirmed",
        title: "Booking confirmed",
        body: "A booking has been confirmed for your assigned task.",
        data: {
          kind: "booking",
          taskId,
          bookingId: created.id,
          scheduledStart: input.scheduledStart.toISOString(),
          scheduledEnd: input.scheduledEnd.toISOString(),
          timezone: input.timezone,
        },
        email: true,
      },
      { database: tx, now },
    );

    return toBooking(created);
  });
}

export async function cancelBooking(user, bookingId, options = {}) {
  const { database = getDb(), now = new Date() } = options;

  return database.transaction(async (tx) => {
    const [booking] = await tx
      .select()
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .limit(1);

    if (!booking) {
      throw new BookingNotFoundError();
    }

    await assertCanAccessBooking(user, booking, tx);

    if (booking.status === "cancelled") {
      return toBooking(booking);
    }

    if (!ACTIVE_BOOKING_STATUSES.includes(booking.status)) {
      throw new BookingNotCancellableError();
    }

    const [cancelled] = await tx
      .update(bookings)
      .set({ status: "cancelled", cancelledAt: now, updatedAt: now })
      .where(
        and(
          eq(bookings.id, bookingId),
          inArray(bookings.status, ACTIVE_BOOKING_STATUSES),
        ),
      )
      .returning();

    if (!cancelled) {
      throw new BookingNotCancellableError();
    }

    await recordAuditEvent(
      {
        actorUserId: user.id,
        action: AUDIT_ACTIONS.BOOKING_CANCELLED,
        entityType: "booking",
        entityId: bookingId,
        metadata: {
          taskId: booking.taskId,
          providerProfileId: booking.providerProfileId,
          fromStatus: booking.status,
        },
        createdAt: now,
      },
      { database: tx },
    );

    return toBooking(cancelled);
  });
}
