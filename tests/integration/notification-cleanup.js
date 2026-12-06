import { inArray } from "drizzle-orm";
import { backgroundJobs } from "@/lib/db/schema/jobs.js";
import {
  emailDeliveries,
  notifications,
} from "@/lib/db/schema/messaging.js";

export async function deleteNotificationsForTasks(database, taskIds) {
  if (taskIds.length === 0) {
    return;
  }

  const notificationRows = await database
    .select({ id: notifications.id })
    .from(notifications)
    .where(inArray(notifications.taskId, taskIds));
  const notificationIds = notificationRows.map((row) => row.id);

  if (notificationIds.length === 0) {
    return;
  }

  const deliveryRows = await database
    .select({ id: emailDeliveries.id })
    .from(emailDeliveries)
    .where(inArray(emailDeliveries.notificationId, notificationIds));
  const deliveryIds = deliveryRows.map((row) => row.id);

  if (deliveryIds.length > 0) {
    await database
      .delete(backgroundJobs)
      .where(
        inArray(
          backgroundJobs.idempotencyKey,
          deliveryIds.map((id) => `email_delivery:${id}`),
        ),
      );
    await database
      .delete(emailDeliveries)
      .where(inArray(emailDeliveries.id, deliveryIds));
  }

  await database
    .delete(notifications)
    .where(inArray(notifications.id, notificationIds));
}
