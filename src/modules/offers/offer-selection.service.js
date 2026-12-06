import { createHash } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import { getDb } from "@/lib/db/client.js";
import { idempotencyRecords } from "@/lib/db/schema/payments.js";
import { providerProfiles } from "@/lib/db/schema/providers.js";
import { offers, taskAssignments, tasks } from "@/lib/db/schema/tasks.js";
import {
  AUDIT_ACTIONS,
  recordAuditEvent,
} from "@/modules/audit/audit.service.js";
import {
  assertCustomerOwnsTask,
} from "@/modules/auth/authorization.js";
import { findEligibleProvidersForTask } from "@/modules/matching/eligibility.service.js";
import { createNotification } from "@/modules/notifications/notifications.service.js";
import { TaskNotFoundError } from "@/modules/tasks/task-drafts.service.js";
import { assertTaskTransition } from "@/modules/tasks/task-state-machine.js";
import {
  OfferNotFoundError,
  toOffer,
} from "./offers.service.js";
import { IdempotencyKeyRequiredError } from "./offers.validation.js";

export const OFFER_ACCEPT_SCOPE = "offer.accept";

export class IdempotencyInProgressError extends Error {
  constructor() {
    super("A request with this Idempotency-Key is still being processed.");
    this.name = "IdempotencyInProgressError";
    this.code = "IDEMPOTENCY_IN_PROGRESS";
    this.status = 409;
  }
}

export class IdempotencyKeyReuseError extends Error {
  constructor() {
    super("This Idempotency-Key was already used with a different request.");
    this.name = "IdempotencyKeyReuseError";
    this.code = "IDEMPOTENCY_KEY_REUSED";
    this.status = 409;
  }
}

export class OfferNotAcceptableError extends Error {
  constructor() {
    super("Only submitted offers can be accepted.");
    this.name = "OfferNotAcceptableError";
    this.code = "OFFER_NOT_ACCEPTABLE";
    this.status = 409;
  }
}

export class OfferNotDeclinableError extends Error {
  constructor() {
    super("Only submitted offers can be declined.");
    this.name = "OfferNotDeclinableError";
    this.code = "OFFER_NOT_DECLINABLE";
    this.status = 409;
  }
}

export class OfferProviderNotEligibleError extends Error {
  constructor() {
    super("The provider is no longer eligible for this task.");
    this.name = "OfferProviderNotEligibleError";
    this.code = "OFFER_PROVIDER_NOT_ELIGIBLE";
    this.status = 409;
  }
}

export class TaskAlreadyAssignedError extends Error {
  constructor() {
    super("Another offer has already been accepted for this task.");
    this.name = "TaskAlreadyAssignedError";
    this.code = "TASK_ALREADY_ASSIGNED";
    this.status = 409;
  }
}

function offerAcceptanceFingerprint(offerId, userId) {
  return createHash("sha256")
    .update(`${OFFER_ACCEPT_SCOPE}:${offerId}:${userId}`)
    .digest("hex");
}

async function claimIdempotency(
  tx,
  { scope, idempotencyKey, requestFingerprint, now },
) {
  const [inserted] = await tx
    .insert(idempotencyRecords)
    .values({
      scope,
      idempotencyKey,
      requestFingerprint,
      status: "in_progress",
      createdAt: now,
    })
    .onConflictDoNothing()
    .returning();

  if (inserted) {
    return { record: inserted, replay: false };
  }

  const [existing] = await tx
    .select()
    .from(idempotencyRecords)
    .where(
      and(
        eq(idempotencyRecords.scope, scope),
        eq(idempotencyRecords.idempotencyKey, idempotencyKey),
      ),
    )
    .limit(1);

  if (!existing) {
    throw new IdempotencyInProgressError();
  }

  if (existing.requestFingerprint !== requestFingerprint) {
    throw new IdempotencyKeyReuseError();
  }

  if (existing.status === "completed") {
    return { record: existing, replay: true, result: existing.result };
  }

  throw new IdempotencyInProgressError();
}

export function toAssignment(assignment) {
  return {
    id: assignment.id,
    taskId: assignment.taskId,
    offerId: assignment.offerId,
    providerProfileId: assignment.providerProfileId,
    status: assignment.status,
    agreedAmountMinorUnits: assignment.agreedAmountMinorUnits,
    currency: assignment.currency,
    agreedTerms: assignment.agreedTerms,
    assignedAt: assignment.assignedAt,
    releasedAt: assignment.releasedAt ?? null,
    completedAt: assignment.completedAt ?? null,
    createdAt: assignment.createdAt,
    updatedAt: assignment.updatedAt,
  };
}

export async function acceptOffer(
  user,
  offerId,
  { idempotencyKey } = {},
  options = {},
) {
  const { database = getDb(), now = new Date() } = options;

  if (!idempotencyKey) {
    throw new IdempotencyKeyRequiredError();
  }

  const requestFingerprint = offerAcceptanceFingerprint(offerId, user.id);

  return database.transaction(async (tx) => {
    const claim = await claimIdempotency(tx, {
      scope: OFFER_ACCEPT_SCOPE,
      idempotencyKey,
      requestFingerprint,
      now,
    });

    if (claim.replay) {
      return claim.result;
    }

    const [offer] = await tx
      .select()
      .from(offers)
      .where(eq(offers.id, offerId))
      .limit(1);

    if (!offer) {
      throw new OfferNotFoundError();
    }

    const [task] = await tx
      .select()
      .from(tasks)
      .where(eq(tasks.id, offer.taskId))
      .limit(1);

    if (!task) {
      throw new TaskNotFoundError();
    }

    assertCustomerOwnsTask(task, user.id);
    assertTaskTransition(task.status, "assigned");

    if (offer.status !== "submitted") {
      throw new OfferNotAcceptableError();
    }

    const eligibility = await findEligibleProvidersForTask(task.id, {
      database: tx,
      now,
    });
    const providerEligible = eligibility.eligible.some(
      (entry) => entry.providerProfileId === offer.providerProfileId,
    );

    if (!providerEligible) {
      throw new OfferProviderNotEligibleError();
    }

    const [assignment] = await tx
      .insert(taskAssignments)
      .values({
        taskId: task.id,
        offerId: offer.id,
        providerProfileId: offer.providerProfileId,
        status: "active",
        agreedAmountMinorUnits: offer.amountMinorUnits,
        currency: offer.currency,
        agreedTerms: offer.terms,
        assignedAt: now,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing()
      .returning();

    if (!assignment) {
      throw new TaskAlreadyAssignedError();
    }

    const [acceptedOffer] = await tx
      .update(offers)
      .set({
        status: "accepted",
        agreedAmountMinorUnits: offer.amountMinorUnits,
        agreedCurrency: offer.currency,
        acceptedAt: now,
        updatedAt: now,
      })
      .where(and(eq(offers.id, offer.id), eq(offers.status, "submitted")))
      .returning();

    if (!acceptedOffer) {
      throw new OfferNotAcceptableError();
    }

    const [assignedTask] = await tx
      .update(tasks)
      .set({ status: "assigned" })
      .where(and(eq(tasks.id, task.id), eq(tasks.status, "offers_received")))
      .returning();

    if (!assignedTask) {
      throw new TaskAlreadyAssignedError();
    }

    await tx
      .update(offers)
      .set({ status: "declined", declinedAt: now, updatedAt: now })
      .where(
        and(
          eq(offers.taskId, task.id),
          eq(offers.status, "submitted"),
          ne(offers.id, offer.id),
        ),
      );

    await recordAuditEvent(
      {
        actorUserId: user.id,
        action: AUDIT_ACTIONS.TASK_ASSIGNED,
        entityType: "task",
        entityId: task.id,
        metadata: {
          offerId: offer.id,
          assignmentId: assignment.id,
          providerProfileId: offer.providerProfileId,
          agreedAmountMinorUnits: offer.amountMinorUnits,
          agreedCurrency: offer.currency,
        },
      },
      { database: tx },
    );

    const [providerProfile] = await tx
      .select({ userId: providerProfiles.userId })
      .from(providerProfiles)
      .where(eq(providerProfiles.id, offer.providerProfileId))
      .limit(1);

    if (providerProfile) {
      await createNotification(
        {
          userId: providerProfile.userId,
          taskId: task.id,
          type: "offer_accepted",
          title: "Offer accepted",
          body: "Your offer was accepted for a task.",
          data: {
            kind: "offer",
            taskId: task.id,
            offerId: offer.id,
            assignmentId: assignment.id,
          },
          email: true,
        },
        { database: tx, now },
      );
    }

    const result = {
      offer: toOffer({ ...offer, ...acceptedOffer }),
      assignment: toAssignment(assignment),
    };

    await tx
      .update(idempotencyRecords)
      .set({
        status: "completed",
        responseCode: 200,
        resourceId: assignment.id,
        result,
        completedAt: now,
      })
      .where(eq(idempotencyRecords.id, claim.record.id));

    return result;
  });
}

export async function declineOffer(user, offerId, options = {}) {
  const { database = getDb(), now = new Date() } = options;

  const [offer] = await database
    .select()
    .from(offers)
    .where(eq(offers.id, offerId))
    .limit(1);

  if (!offer) {
    throw new OfferNotFoundError();
  }

  const [task] = await database
    .select()
    .from(tasks)
    .where(eq(tasks.id, offer.taskId))
    .limit(1);

  if (!task) {
    throw new TaskNotFoundError();
  }

  assertCustomerOwnsTask(task, user.id);

  if (offer.status === "declined") {
    return toOffer(offer);
  }

  if (offer.status !== "submitted") {
    throw new OfferNotDeclinableError();
  }

  const [declined] = await database
    .update(offers)
    .set({ status: "declined", declinedAt: now, updatedAt: now })
    .where(and(eq(offers.id, offer.id), eq(offers.status, "submitted")))
    .returning();

  if (!declined) {
    throw new OfferNotDeclinableError();
  }

  await recordAuditEvent(
    {
      actorUserId: user.id,
      action: AUDIT_ACTIONS.OFFER_DECLINED,
      entityType: "offer",
      entityId: offer.id,
      metadata: {
        taskId: task.id,
        providerProfileId: offer.providerProfileId,
      },
    },
    { database },
  );

  return toOffer({ ...offer, ...declined });
}
