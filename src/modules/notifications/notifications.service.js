import { and, count, desc, eq, isNull } from "drizzle-orm";
import { getDb } from "@/lib/db/client.js";
import { notifications } from "@/lib/db/schema/messaging.js";
import { users } from "@/lib/db/schema/users.js";
import { buildNotificationEmail } from "@/infrastructure/email/templates.js";
import {
  queueEmail,
  toEmailDelivery,
} from "./email-delivery.service.js";

export const NOTIFICATION_TYPES = Object.freeze([
  "offer_received",
  "offer_accepted",
  "booking_confirmed",
  "message_received",
  "completion_required",
  "task_completed",
  "dispute_opened",
  "admin_action_required",
  "verification_update",
  "system",
]);

export class NotificationNotFoundError extends Error {
  constructor() {
    super("Notification not found.");
    this.name = "NotificationNotFoundError";
    this.code = "NOTIFICATION_NOT_FOUND";
    this.status = 404;
  }
}

export function toNotification(notification) {
  return {
    id: notification.id,
    userId: notification.userId,
    taskId: notification.taskId,
    type: notification.type,
    title: notification.title,
    body: notification.body,
    data: notification.data,
    readAt: notification.readAt,
    createdAt: notification.createdAt,
  };
}

async function resolveRecipientEmail(database, userId, input) {
  if (input.recipientEmail) {
    return input.recipientEmail;
  }

  const [user] = await database
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  return user?.email ?? null;
}

export async function createNotification(input, options = {}) {
  const { database = getDb(), now = new Date() } = options;
  const [notification] = await database
    .insert(notifications)
    .values({
      userId: input.userId,
      taskId: input.taskId ?? null,
      type: input.type,
      title: input.title,
      body: input.body ?? null,
      data: input.data ?? {},
      createdAt: now,
    })
    .returning();

  const emailOptions = input.email === true ? {} : input.email;
  let emailDelivery = null;

  if (emailOptions) {
    const recipientEmail = await resolveRecipientEmail(
      database,
      input.userId,
      emailOptions,
    );

    if (recipientEmail) {
      const content = buildNotificationEmail({
        type: input.type,
        title: emailOptions.subject ?? input.title,
        body: emailOptions.text ?? input.body,
      });
      const queued = await queueEmail(
        {
          userId: input.userId,
          notificationId: notification.id,
          recipientEmail,
          subject: emailOptions.subject ?? content.subject,
          template: emailOptions.template ?? content.template,
          text: emailOptions.text ?? content.text,
        },
        { database, now },
      );
      emailDelivery = toEmailDelivery(queued.delivery);
    }
  }

  return {
    notification: toNotification(notification),
    emailDelivery,
  };
}

export async function listNotifications(
  user,
  { limit = 20, offset = 0, unreadOnly = false } = {},
  options = {},
) {
  const { database = getDb() } = options;
  const conditions = [eq(notifications.userId, user.id)];

  if (unreadOnly) {
    conditions.push(isNull(notifications.readAt));
  }

  const filter = and(...conditions);
  const items = await database
    .select()
    .from(notifications)
    .where(filter)
    .orderBy(desc(notifications.createdAt))
    .limit(limit)
    .offset(offset);
  const [{ total }] = await database
    .select({ total: count() })
    .from(notifications)
    .where(filter);
  const [{ unread }] = await database
    .select({ unread: count() })
    .from(notifications)
    .where(
      and(eq(notifications.userId, user.id), isNull(notifications.readAt)),
    );

  return {
    items: items.map(toNotification),
    total,
    unreadCount: unread,
  };
}

export async function markNotificationRead(user, notificationId, options = {}) {
  const { database = getDb(), now = new Date() } = options;
  const [notification] = await database
    .select()
    .from(notifications)
    .where(
      and(
        eq(notifications.id, notificationId),
        eq(notifications.userId, user.id),
      ),
    )
    .limit(1);

  if (!notification) {
    throw new NotificationNotFoundError();
  }

  if (notification.readAt) {
    return toNotification(notification);
  }

  const [updated] = await database
    .update(notifications)
    .set({ readAt: now })
    .where(
      and(
        eq(notifications.id, notificationId),
        eq(notifications.userId, user.id),
        isNull(notifications.readAt),
      ),
    )
    .returning();

  return toNotification(updated ?? { ...notification, readAt: now });
}
