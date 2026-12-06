import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/lib/db/client.js";
import { providerProfiles } from "@/lib/db/schema/providers.js";
import { matchCandidates, offers, tasks } from "@/lib/db/schema/tasks.js";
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
import { ValidationError } from "@/modules/tasks/task-drafts.validation.js";

export const OFFER_ELIGIBLE_TASK_STATUSES = Object.freeze([
  "matching",
  "offers_received",
]);

export class OfferNotFoundError extends Error {
  constructor() {
    super("Offer not found.");
    this.name = "OfferNotFoundError";
    this.code = "OFFER_NOT_FOUND";
    this.status = 404;
  }
}

export class ProviderNotApprovedError extends Error {
  constructor() {
    super("Only approved providers can submit offers.");
    this.name = "ProviderNotApprovedError";
    this.code = "PROVIDER_NOT_APPROVED";
    this.status = 403;
  }
}

export class OfferOwnTaskError extends Error {
  constructor() {
    super("You cannot submit an offer on your own task.");
    this.name = "OfferOwnTaskError";
    this.code = "OFFER_ON_OWN_TASK";
    this.status = 403;
  }
}

export class OfferNotAllowedError extends Error {
  constructor(status) {
    super(`Offers cannot be submitted while the task is ${status}.`);
    this.name = "OfferNotAllowedError";
    this.code = "OFFER_NOT_ALLOWED";
    this.status = 409;
  }
}

export class OfferConflictError extends Error {
  constructor() {
    super("You already have a submitted offer for this task.");
    this.name = "OfferConflictError";
    this.code = "OFFER_ALREADY_SUBMITTED";
    this.status = 409;
  }
}

export class OfferNotEditableError extends Error {
  constructor() {
    super("Only submitted offers can be edited.");
    this.name = "OfferNotEditableError";
    this.code = "OFFER_NOT_EDITABLE";
    this.status = 409;
  }
}

export class OfferNotWithdrawableError extends Error {
  constructor() {
    super("Only submitted offers can be withdrawn.");
    this.name = "OfferNotWithdrawableError";
    this.code = "OFFER_NOT_WITHDRAWABLE";
    this.status = 409;
  }
}

function isUniqueViolation(error) {
  let current = error;

  while (current) {
    if (current.code === "23505") return true;
    current = current.cause;
  }

  return false;
}

export function toOffer(offer) {
  return {
    id: offer.id,
    taskId: offer.taskId,
    providerProfileId: offer.providerProfileId,
    providerDisplayName: offer.providerDisplayName ?? null,
    status: offer.status,
    amountMinorUnits: offer.amountMinorUnits,
    currency: offer.currency,
    message: offer.message,
    validUntil: offer.validUntil,
    terms: offer.terms,
    agreedAmountMinorUnits: offer.agreedAmountMinorUnits,
    agreedCurrency: offer.agreedCurrency,
    submittedAt: offer.submittedAt,
    acceptedAt: offer.acceptedAt,
    declinedAt: offer.declinedAt,
    withdrawnAt: offer.withdrawnAt,
    createdAt: offer.createdAt,
    updatedAt: offer.updatedAt,
  };
}

async function requireProviderProfile(database, userId) {
  const profile = await findProviderProfileByUserId(userId, { database });

  if (!profile) {
    throw new ForbiddenError();
  }

  return profile;
}

async function loadTask(database, taskId) {
  const [task] = await database
    .select()
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1);

  if (!task) {
    throw new TaskNotFoundError();
  }

  return task;
}

export async function createOffer(user, taskId, input, options = {}) {
  const { database = getDb(), now = new Date() } = options;

  const profile = await findProviderProfileByUserId(user.id, { database });

  if (!profile) {
    throw new ForbiddenError();
  }

  if (profile.status !== "approved") {
    throw new ProviderNotApprovedError();
  }

  const task = await loadTask(database, taskId);

  if (task.customerId === user.id) {
    throw new OfferOwnTaskError();
  }

  if (!OFFER_ELIGIBLE_TASK_STATUSES.includes(task.status)) {
    throw new OfferNotAllowedError(task.status);
  }

  const [existing] = await database
    .select({ id: offers.id })
    .from(offers)
    .where(
      and(
        eq(offers.taskId, taskId),
        eq(offers.providerProfileId, profile.id),
        eq(offers.status, "submitted"),
      ),
    )
    .limit(1);

  if (existing) {
    throw new OfferConflictError();
  }

  if (input.validUntil && input.validUntil.getTime() <= now.getTime()) {
    throw new ValidationError("Valid until must be in the future.");
  }

  try {
    return await database.transaction(async (tx) => {
      const [offer] = await tx
        .insert(offers)
        .values({
          taskId,
          providerProfileId: profile.id,
          status: "submitted",
          amountMinorUnits: input.amountMinorUnits,
          currency: input.currency,
          message: input.message,
          validUntil: input.validUntil,
          terms: input.terms,
          submittedAt: now,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      let transitioned = false;

      if (task.status === "matching") {
        const [updated] = await tx
          .update(tasks)
          .set({ status: "offers_received" })
          .where(and(eq(tasks.id, taskId), eq(tasks.status, "matching")))
          .returning();

        transitioned = Boolean(updated);
      }

      await recordAuditEvent(
        {
          actorUserId: user.id,
          action: AUDIT_ACTIONS.TASK_OFFERS_RECEIVED,
          entityType: "task",
          entityId: taskId,
          metadata: {
            offerId: offer.id,
            providerProfileId: profile.id,
            fromStatus: task.status,
            toStatus: transitioned ? "offers_received" : task.status,
          },
        },
        { database: tx },
      );

      await tx
        .update(matchCandidates)
        .set({ status: "offered" })
        .where(
          and(
            eq(matchCandidates.taskId, taskId),
            eq(matchCandidates.providerProfileId, profile.id),
            inArray(matchCandidates.status, ["candidate", "notified"]),
          ),
        );

      await createNotification(
        {
          userId: task.customerId,
          taskId,
          type: "offer_received",
          title: "New offer received",
          body: "A provider submitted an offer for your task.",
          data: {
            kind: "offer",
            taskId,
            offerId: offer.id,
            providerProfileId: profile.id,
          },
        },
        { database: tx, now },
      );

      return toOffer({ ...offer, providerDisplayName: profile.displayName });
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new OfferConflictError();
    }

    throw error;
  }
}

export async function listTaskOffers(user, taskId, options = {}) {
  const { database = getDb() } = options;
  const task = await loadTask(database, taskId);
  assertCustomerOwnsTask(task, user.id);

  const rows = await database
    .select({
      id: offers.id,
      taskId: offers.taskId,
      providerProfileId: offers.providerProfileId,
      providerDisplayName: providerProfiles.displayName,
      status: offers.status,
      amountMinorUnits: offers.amountMinorUnits,
      currency: offers.currency,
      message: offers.message,
      validUntil: offers.validUntil,
      terms: offers.terms,
      agreedAmountMinorUnits: offers.agreedAmountMinorUnits,
      agreedCurrency: offers.agreedCurrency,
      submittedAt: offers.submittedAt,
      acceptedAt: offers.acceptedAt,
      declinedAt: offers.declinedAt,
      withdrawnAt: offers.withdrawnAt,
      createdAt: offers.createdAt,
      updatedAt: offers.updatedAt,
    })
    .from(offers)
    .innerJoin(providerProfiles, eq(offers.providerProfileId, providerProfiles.id))
    .where(eq(offers.taskId, taskId))
    .orderBy(desc(offers.submittedAt));

  return rows.map(toOffer);
}

export async function getOffer(user, offerId, options = {}) {
  const { database = getDb() } = options;

  const [offer] = await database
    .select({
      id: offers.id,
      taskId: offers.taskId,
      providerProfileId: offers.providerProfileId,
      providerDisplayName: providerProfiles.displayName,
      status: offers.status,
      amountMinorUnits: offers.amountMinorUnits,
      currency: offers.currency,
      message: offers.message,
      validUntil: offers.validUntil,
      terms: offers.terms,
      agreedAmountMinorUnits: offers.agreedAmountMinorUnits,
      agreedCurrency: offers.agreedCurrency,
      submittedAt: offers.submittedAt,
      acceptedAt: offers.acceptedAt,
      declinedAt: offers.declinedAt,
      withdrawnAt: offers.withdrawnAt,
      createdAt: offers.createdAt,
      updatedAt: offers.updatedAt,
      customerId: tasks.customerId,
    })
    .from(offers)
    .innerJoin(providerProfiles, eq(offers.providerProfileId, providerProfiles.id))
    .innerJoin(tasks, eq(offers.taskId, tasks.id))
    .where(eq(offers.id, offerId))
    .limit(1);

  if (!offer) {
    throw new OfferNotFoundError();
  }

  if (offer.customerId !== user.id) {
    const profile = await findProviderProfileByUserId(user.id, { database });

    if (!profile || profile.id !== offer.providerProfileId) {
      throw new ForbiddenError();
    }
  }

  const { customerId, ...rest } = offer;
  return toOffer(rest);
}

async function loadOwnOffer(database, user, offerId) {
  const profile = await requireProviderProfile(database, user.id);
  const [offer] = await database
    .select()
    .from(offers)
    .where(eq(offers.id, offerId))
    .limit(1);

  if (!offer) {
    throw new OfferNotFoundError();
  }

  if (offer.providerProfileId !== profile.id) {
    throw new ForbiddenError();
  }

  return { profile, offer };
}

export async function updateOffer(user, offerId, input, options = {}) {
  const { database = getDb(), now = new Date() } = options;
  const { profile, offer } = await loadOwnOffer(database, user, offerId);

  if (offer.status !== "submitted") {
    throw new OfferNotEditableError();
  }

  if (input.validUntil && input.validUntil.getTime() <= now.getTime()) {
    throw new ValidationError("Valid until must be in the future.");
  }

  const [updated] = await database
    .update(offers)
    .set({ ...input, updatedAt: now })
    .where(and(eq(offers.id, offerId), eq(offers.status, "submitted")))
    .returning();

  if (!updated) {
    throw new OfferNotEditableError();
  }

  return toOffer({ ...updated, providerDisplayName: profile.displayName });
}

export async function withdrawOffer(user, offerId, options = {}) {
  const { database = getDb(), now = new Date() } = options;
  const { profile, offer } = await loadOwnOffer(database, user, offerId);

  if (offer.status === "withdrawn") {
    return toOffer({ ...offer, providerDisplayName: profile.displayName });
  }

  if (offer.status !== "submitted") {
    throw new OfferNotWithdrawableError();
  }

  const [withdrawn] = await database
    .update(offers)
    .set({ status: "withdrawn", withdrawnAt: now, updatedAt: now })
    .where(and(eq(offers.id, offerId), eq(offers.status, "submitted")))
    .returning();

  if (!withdrawn) {
    throw new OfferNotWithdrawableError();
  }

  return toOffer({ ...withdrawn, providerDisplayName: profile.displayName });
}
