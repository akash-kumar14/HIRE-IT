import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client.js";
import { tasks } from "@/lib/db/schema/tasks.js";
import {
  AUDIT_ACTIONS,
  recordAuditEvent,
} from "@/modules/audit/audit.service.js";
import { findOwnTask, toCustomerTask } from "./task-drafts.service.js";
import {
  assertCustomerApproval,
  assertTaskTransition,
  TaskStateTransitionError,
} from "./task-state-machine.js";

const STATUS_TIMESTAMPS = Object.freeze({
  published: "publishedAt",
  cancelled: "cancelledAt",
});

export async function transitionTask(
  user,
  taskId,
  nextStatus,
  { action, input = {}, requestId = null } = {},
  options = {},
) {
  const { database = getDb(), now = new Date() } = options;

  return database.transaction(async (tx) => {
    const current = await findOwnTask(tx, user.id, taskId);
    assertTaskTransition(current.status, nextStatus);

    if (nextStatus === "published") {
      assertCustomerApproval(input);
    }

    const timestampField = STATUS_TIMESTAMPS[nextStatus];
    const [updated] = await tx
      .update(tasks)
      .set({
        status: nextStatus,
        ...(timestampField ? { [timestampField]: now } : {}),
      })
      .where(
        and(
          eq(tasks.id, taskId),
          eq(tasks.customerId, user.id),
          eq(tasks.status, current.status),
        ),
      )
      .returning();

    if (!updated) {
      throw new TaskStateTransitionError(current.status, nextStatus);
    }

    await recordAuditEvent(
      {
        actorUserId: user.id,
        action,
        entityType: "task",
        entityId: updated.id,
        requestId,
        metadata: {
          fromStatus: current.status,
          toStatus: nextStatus,
          ...(nextStatus === "published" ? { customerApproved: true } : {}),
          ...(input.reason ? { reason: input.reason } : {}),
        },
      },
      { database: tx },
    );

    return toCustomerTask(updated);
  });
}

export function publishTask(user, taskId, input, context = {}, options = {}) {
  return transitionTask(
    user,
    taskId,
    "published",
    { ...context, input, action: AUDIT_ACTIONS.TASK_PUBLISH },
    options,
  );
}

export function cancelTask(user, taskId, input, context = {}, options = {}) {
  return transitionTask(
    user,
    taskId,
    "cancelled",
    { ...context, input, action: AUDIT_ACTIONS.TASK_CANCEL },
    options,
  );
}
