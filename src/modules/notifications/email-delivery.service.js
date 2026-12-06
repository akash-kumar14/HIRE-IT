import { eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client.js";
import { emailDeliveries, notifications } from "@/lib/db/schema/messaging.js";
import { getEmailAdapter } from "@/infrastructure/email/index.js";
import { buildNotificationEmail } from "@/infrastructure/email/templates.js";
import { enqueueJob, serializeJobError } from "@/modules/jobs/jobs.service.js";

export const EMAIL_SEND_JOB_TYPE = "email.send";

export class EmailDeliveryNotFoundError extends Error {
  constructor() {
    super("Email delivery not found.");
    this.name = "EmailDeliveryNotFoundError";
    this.code = "EMAIL_DELIVERY_NOT_FOUND";
    this.status = 404;
  }
}

export function toEmailDelivery(delivery) {
  return {
    id: delivery.id,
    userId: delivery.userId,
    notificationId: delivery.notificationId,
    recipientEmail: delivery.recipientEmail,
    subject: delivery.subject,
    template: delivery.template,
    status: delivery.status,
    providerMessageId: delivery.providerMessageId,
    attempts: delivery.attempts,
    lastError: delivery.lastError,
    sentAt: delivery.sentAt,
    failedAt: delivery.failedAt,
    createdAt: delivery.createdAt,
    updatedAt: delivery.updatedAt,
  };
}

export async function queueEmail(input, options = {}) {
  const { database = getDb(), now = new Date() } = options;
  const [delivery] = await database
    .insert(emailDeliveries)
    .values({
      userId: input.userId ?? null,
      notificationId: input.notificationId ?? null,
      recipientEmail: input.recipientEmail,
      subject: input.subject,
      template: input.template,
      status: "queued",
      attempts: 0,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  const job = await enqueueJob(
    {
      type: EMAIL_SEND_JOB_TYPE,
      payload: {
        emailDeliveryId: delivery.id,
        text: input.text ?? null,
      },
      idempotencyKey: `email_delivery:${delivery.id}`,
    },
    { database, now },
  );

  return { delivery, job };
}

async function resolveEmailText(delivery, payload, database) {
  if (payload?.text) {
    return payload.text;
  }

  if (delivery.notificationId) {
    const [notification] = await database
      .select()
      .from(notifications)
      .where(eq(notifications.id, delivery.notificationId))
      .limit(1);

    if (notification) {
      return buildNotificationEmail({
        type: notification.type,
        title: notification.title,
        body: notification.body,
      }).text;
    }
  }

  return delivery.subject;
}

export async function processEmailDelivery(payload, options = {}) {
  const {
    database = getDb(),
    now = new Date(),
    emailAdapter = getEmailAdapter(),
  } = options;
  const deliveryId = payload?.emailDeliveryId;
  const [delivery] = await database
    .select()
    .from(emailDeliveries)
    .where(eq(emailDeliveries.id, deliveryId))
    .limit(1);

  if (!delivery) {
    throw new EmailDeliveryNotFoundError();
  }

  if (delivery.status === "sent") {
    return { skipped: true, emailDeliveryId: delivery.id };
  }

  const text = await resolveEmailText(delivery, payload, database);

  try {
    const result = await emailAdapter.send({
      to: delivery.recipientEmail,
      subject: delivery.subject,
      text,
      template: delivery.template,
      userId: delivery.userId,
    });

    if (!result?.accepted) {
      throw new Error("Email provider did not accept the message.");
    }

    const [sent] = await database
      .update(emailDeliveries)
      .set({
        status: "sent",
        providerMessageId: result.messageId ?? null,
        attempts: sql`${emailDeliveries.attempts} + 1`,
        lastError: null,
        sentAt: now,
        failedAt: null,
        updatedAt: now,
      })
      .where(eq(emailDeliveries.id, delivery.id))
      .returning();

    return {
      skipped: false,
      emailDeliveryId: delivery.id,
      providerMessageId: sent?.providerMessageId ?? null,
    };
  } catch (error) {
    await database
      .update(emailDeliveries)
      .set({
        status: "failed",
        attempts: sql`${emailDeliveries.attempts} + 1`,
        lastError: serializeJobError(error),
        failedAt: now,
        updatedAt: now,
      })
      .where(eq(emailDeliveries.id, delivery.id));

    throw error;
  }
}
