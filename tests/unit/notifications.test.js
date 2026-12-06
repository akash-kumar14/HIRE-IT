import { describe, expect, it } from "vitest";
import { backgroundJobs } from "@/lib/db/schema/jobs.js";
import { emailDeliveries, notifications } from "@/lib/db/schema/messaging.js";
import { users } from "@/lib/db/schema/users.js";
import {
  NotificationNotFoundError,
  createNotification,
  listNotifications,
  markNotificationRead,
} from "@/modules/notifications/notifications.service.js";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "22222222-2222-4222-8222-222222222222";
const NOTIFICATION_ID = "33333333-3333-4333-8333-333333333333";
const NOW = new Date("2026-12-06T10:00:00Z");

function notificationRow(overrides = {}) {
  return {
    id: NOTIFICATION_ID,
    userId: USER_ID,
    taskId: null,
    type: "booking_confirmed",
    title: "Booking confirmed",
    body: "Your booking is confirmed.",
    data: { kind: "booking" },
    readAt: null,
    createdAt: NOW,
    ...overrides,
  };
}

function thenable(rows, extra = {}) {
  return {
    ...extra,
    then: (resolve, reject) => Promise.resolve(rows).then(resolve, reject),
    catch: (reject) => Promise.resolve(rows).catch(reject),
  };
}

function createFakeDatabase({
  notificationRows = [notificationRow()],
  userRows = [{ email: "user@example.com" }],
  total = notificationRows.length,
  unread = notificationRows.filter((row) => !row.readAt).length,
} = {}) {
  const inserted = new Map();
  const updates = [];
  let idCounter = 0;

  function nextId(prefix) {
    idCounter += 1;

    return `${prefix}-${idCounter}`;
  }

  function recordInsert(table, values) {
    const rows = (Array.isArray(values) ? values : [values]).map((row) => ({
      id: row.id ?? nextId(table === notifications ? "notification" : "row"),
      ...(table === notifications ? { readAt: null } : {}),
      ...row,
    }));
    const list = inserted.get(table) ?? [];
    list.push(...rows);
    inserted.set(table, list);

    return rows;
  }

  const database = {
    select: (fields) => ({
      from: (table) => {
        let rows = [];

        if (table === notifications) {
          if (fields?.total !== undefined) {
            rows = [{ total }];
          } else if (fields?.unread !== undefined) {
            rows = [{ unread }];
          } else {
            rows = notificationRows;
          }
        } else if (table === users) {
          rows = userRows;
        } else if (table === emailDeliveries) {
          rows = inserted.get(emailDeliveries) ?? [];
        }

        const builder = {
          where: () => builder,
          orderBy: () => builder,
          limit: () => builder,
          offset: () => builder,
          then: (resolve, reject) =>
            Promise.resolve(rows).then(resolve, reject),
          catch: (reject) => Promise.resolve(rows).catch(reject),
        };

        return builder;
      },
    }),
    insert: (table) => ({
      values: (values) => {
        const rows = recordInsert(table, values);
        const builder = thenable(rows, {
          returning: () => Promise.resolve(rows),
        });

        builder.onConflictDoNothing = () => builder;

        return builder;
      },
    }),
    update: (table) => ({
      set: (values) => ({
        where: () => {
          updates.push({ table, values });

          return thenable([{ ...notificationRows[0], ...values }], {
            returning: () =>
              Promise.resolve([{ ...notificationRows[0], ...values }]),
          });
        },
      }),
    }),
    transaction: async (callback) => callback(database),
  };

  return { database, inserted, updates };
}

describe("createNotification", () => {
  it("creates an in-app notification without email", async () => {
    const { database, inserted } = createFakeDatabase();
    const result = await createNotification(
      {
        userId: USER_ID,
        type: "booking_confirmed",
        title: "Booking confirmed",
        body: "Your booking is confirmed.",
        data: { bookingId: "booking-1" },
      },
      { database, now: NOW },
    );

    expect(result.notification).toMatchObject({
      id: "notification-1",
      userId: USER_ID,
      type: "booking_confirmed",
      readAt: null,
    });
    expect(result.emailDelivery).toBeNull();
    expect(inserted.get(notifications)).toHaveLength(1);
    expect(inserted.get(emailDeliveries)).toBeUndefined();
  });

  it("queues an email delivery and background job when requested", async () => {
    const { database, inserted } = createFakeDatabase();
    const result = await createNotification(
      {
        userId: USER_ID,
        type: "booking_confirmed",
        title: "Booking confirmed",
        body: "Your booking is confirmed.",
        email: true,
      },
      { database, now: NOW },
    );

    expect(result.emailDelivery).toMatchObject({
      userId: USER_ID,
      notificationId: "notification-1",
      recipientEmail: "user@example.com",
      subject: "Booking confirmed",
      template: "booking_confirmed",
      status: "queued",
      attempts: 0,
    });
    const delivery = inserted.get(emailDeliveries)[0];
    const job = inserted.get(backgroundJobs)[0];
    expect(job).toMatchObject({
      type: "email.send",
      payload: { emailDeliveryId: delivery.id },
      idempotencyKey: `email_delivery:${delivery.id}`,
    });
  });
});

describe("listNotifications", () => {
  it("returns notifications with paging and unread count", async () => {
    const { database } = createFakeDatabase();
    const result = await listNotifications(
      { id: USER_ID },
      { limit: 10, offset: 0 },
      { database },
    );

    expect(result.total).toBe(1);
    expect(result.unreadCount).toBe(1);
    expect(result.items).toEqual([
      expect.objectContaining({
        id: NOTIFICATION_ID,
        userId: USER_ID,
        title: "Booking confirmed",
      }),
    ]);
  });
});

describe("markNotificationRead", () => {
  it("marks an owned notification as read", async () => {
    const { database, updates } = createFakeDatabase();
    const result = await markNotificationRead(
      { id: USER_ID },
      NOTIFICATION_ID,
      { database, now: NOW },
    );

    expect(result.readAt).toEqual(NOW);
    expect(updates[0].table).toBe(notifications);
    expect(updates[0].values).toEqual({ readAt: NOW });
  });

  it("returns an already-read notification without updating it", async () => {
    const { database, updates } = createFakeDatabase({
      notificationRows: [notificationRow({ readAt: NOW })],
    });
    const result = await markNotificationRead(
      { id: USER_ID },
      NOTIFICATION_ID,
      { database, now: new Date("2026-12-06T11:00:00Z") },
    );

    expect(result.readAt).toEqual(NOW);
    expect(updates).toHaveLength(0);
  });

  it("rejects notifications owned by another user", async () => {
    const { database } = createFakeDatabase({ notificationRows: [] });

    await expect(
      markNotificationRead(
        { id: OTHER_USER_ID },
        NOTIFICATION_ID,
        { database, now: NOW },
      ),
    ).rejects.toBeInstanceOf(NotificationNotFoundError);
  });
});
