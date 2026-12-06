import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client.js";
import { adminProfiles, auditLogs } from "@/lib/db/schema/users.js";

export const AUDIT_ACTIONS = Object.freeze({
  ADMIN_BOOTSTRAP: "admin.bootstrap",
  ADMIN_INVITE: "admin.invite",
  MFA_ENROLL: "admin.mfa.enroll",
  MFA_CONFIRM: "admin.mfa.confirm",
  MFA_VERIFY: "admin.mfa.verify",
  MFA_RECOVERY: "admin.mfa.recovery",
  CATEGORY_CREATE: "admin.category.create",
  CATEGORY_UPDATE: "admin.category.update",
  SKILL_CREATE: "admin.skill.create",
  SKILL_UPDATE: "admin.skill.update",
  VERIFICATION_REQUIREMENT_CREATE: "admin.verification_requirement.create",
  PROVIDER_APPLICATION_APPROVE: "admin.provider_application.approve",
  PROVIDER_APPLICATION_REJECT: "admin.provider_application.reject",
  DELETION_REQUEST_CREATED: "account.deletion_request.created",
  TASK_PUBLISH: "task.publish",
  TASK_CANCEL: "task.cancel",
  TASK_MATCHING: "task.matching",
  TASK_REMATCH: "task.rematch",
  TASK_OFFERS_RECEIVED: "task.offers_received",
  TASK_ASSIGNED: "task.assigned",
  OFFER_DECLINED: "offer.declined",
  BOOKING_CREATED: "booking.created",
  BOOKING_CANCELLED: "booking.cancelled",
});

export async function recordAuditEvent(input, options = {}) {
  const { database = getDb() } = options;
  const [event] = await database
    .insert(auditLogs)
    .values({
      actorUserId: input.actorUserId ?? null,
      actorAdminProfileId: input.actorAdminProfileId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      requestId: input.requestId ?? null,
      metadata: input.metadata ?? {},
      createdAt: input.createdAt ?? new Date(),
    })
    .returning();

  return event;
}

export async function recordAdminAction(input, options = {}) {
  const { database = getDb() } = options;
  let actorUserId = input.actorUserId ?? null;

  if (!actorUserId && input.adminProfileId) {
    const [profile] = await database
      .select({ userId: adminProfiles.userId })
      .from(adminProfiles)
      .where(eq(adminProfiles.id, input.adminProfileId))
      .limit(1);
    actorUserId = profile?.userId ?? null;
  }

  return recordAuditEvent(
    {
      ...input,
      actorUserId,
      actorAdminProfileId: input.adminProfileId ?? null,
    },
    { database },
  );
}
