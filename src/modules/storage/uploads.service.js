import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { consumeRateLimit, RateLimitError } from "@/lib/api/rate-limit.js";
import { getDb } from "@/lib/db/client.js";
import { conversations, messageAttachments } from "@/lib/db/schema/messaging.js";
import { providerVerifications } from "@/lib/db/schema/providers.js";
import { offers, taskAttachments, tasks } from "@/lib/db/schema/tasks.js";
import { uploads } from "@/lib/db/schema/uploads.js";
import { requireMfaAdminProfile } from "@/modules/admin/admin-authorization.js";
import { ForbiddenError } from "@/modules/auth/authorization.js";
import {
  findProviderProfileByUserId,
  ProviderProfileNotFoundError,
} from "@/modules/providers/provider-applications.service.js";
import { getStorageAdapter } from "@/infrastructure/storage/index.js";
import {
  ValidationError,
  extensionForMimeType,
} from "./uploads.validation.js";

const PRESIGN_TTL_SECONDS = 15 * 60;
const DOWNLOAD_TTL_SECONDS = 10 * 60;
const PRESIGN_RATE_LIMIT = { max: 20, windowMs: 15 * 60 * 1000 };
const MESSAGE_OFFER_STATUSES = ["submitted", "accepted"];

export class UploadNotFoundError extends Error {
  constructor(message = "Upload not found.") {
    super(message);
    this.name = "UploadNotFoundError";
    this.code = "UPLOAD_NOT_FOUND";
    this.status = 404;
  }
}

export class UploadTargetNotFoundError extends Error {
  constructor(message = "Upload target not found.") {
    super(message);
    this.name = "UploadTargetNotFoundError";
    this.code = "UPLOAD_TARGET_NOT_FOUND";
    this.status = 404;
  }
}

export class UploadConflictError extends Error {
  constructor(message = "Upload cannot be changed in its current state.") {
    super(message);
    this.name = "UploadConflictError";
    this.code = "UPLOAD_CONFLICT";
    this.status = 409;
  }
}

export function toPublicUpload(upload) {
  return {
    id: upload.id,
    purpose: upload.purpose,
    fileName: upload.fileName,
    mimeType: upload.mimeType,
    sizeBytes: upload.sizeBytes,
    status: upload.status,
    relatedEntityType: upload.relatedEntityType,
    relatedEntityId: upload.relatedEntityId,
    createdAt: upload.createdAt,
    completedAt: upload.completedAt,
  };
}

async function loadTask(database, taskId) {
  const [task] = await database
    .select()
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1);

  return task;
}

async function assertMessageUploadTarget(database, user, task) {
  if (task.customerId === user.id) {
    return;
  }

  const profile = await findProviderProfileByUserId(user.id, { database });

  if (!profile || profile.status !== "approved") {
    throw new ForbiddenError();
  }

  const [conversation] = await database
    .select({ id: conversations.id })
    .from(conversations)
    .where(
      and(
        eq(conversations.taskId, task.id),
        eq(conversations.providerProfileId, profile.id),
      ),
    )
    .limit(1);

  if (conversation) {
    return;
  }

  const [offer] = await database
    .select({ id: offers.id })
    .from(offers)
    .where(
      and(
        eq(offers.taskId, task.id),
        eq(offers.providerProfileId, profile.id),
        inArray(offers.status, MESSAGE_OFFER_STATUSES),
      ),
    )
    .limit(1);

  if (!offer) {
    throw new ForbiddenError();
  }
}

async function resolveUploadTarget(database, user, input) {
  if (input.purpose === "verification_document") {
    const profile = await findProviderProfileByUserId(user.id, { database });

    if (!profile) {
      throw new ProviderProfileNotFoundError();
    }

    const [verification] = await database
      .select()
      .from(providerVerifications)
      .where(
        and(
          eq(providerVerifications.id, input.relatedEntityId),
          eq(providerVerifications.providerProfileId, profile.id),
        ),
      )
      .limit(1);

    if (!verification) {
      throw new UploadTargetNotFoundError();
    }

    return {
      objectKeyPrefix: `verification-documents/${profile.id}/${verification.id}`,
      relatedEntityType: "verification_document",
      relatedEntityId: verification.id,
    };
  }

  if (
    input.purpose !== "message_attachment" &&
    input.purpose !== "task_attachment"
  ) {
    throw new ValidationError("Unsupported upload purpose.");
  }

  const task = await loadTask(database, input.relatedEntityId);

  if (!task) {
    throw new UploadTargetNotFoundError();
  }

  if (input.purpose === "task_attachment") {
    if (task.customerId !== user.id) {
      throw new UploadTargetNotFoundError();
    }
  } else {
    await assertMessageUploadTarget(database, user, task);
  }

  return {
    objectKeyPrefix:
      input.purpose === "message_attachment"
        ? `message-attachments/${task.id}/${user.id}`
        : `task-attachments/${task.id}/${user.id}`,
    relatedEntityType: input.purpose,
    relatedEntityId: task.id,
  };
}

export async function createUpload(user, input, options = {}) {
  const {
    database = getDb(),
    storage = getStorageAdapter({ env: options.env }),
    rateLimiter = consumeRateLimit,
    now = new Date(),
  } = options;

  const limit = await rateLimiter({
    scope: "upload_presign",
    subject: user.id,
    ...PRESIGN_RATE_LIMIT,
    database,
    now,
  });

  if (!limit.allowed) {
    throw new RateLimitError(limit.retryAfterSeconds);
  }

  const target = await resolveUploadTarget(database, user, input);
  const objectKey =
    `${target.objectKeyPrefix}/${randomUUID()}.` +
    `${extensionForMimeType(input.mimeType)}`;
  const signed = await storage.presignUpload({
    objectKey,
    contentType: input.mimeType,
    expiresInSeconds: PRESIGN_TTL_SECONDS,
    now,
  });
  const [upload] = await database
    .insert(uploads)
    .values({
      userId: user.id,
      purpose: input.purpose,
      objectKey,
      fileName: input.fileName,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      status: "pending",
      relatedEntityType: target.relatedEntityType,
      relatedEntityId: target.relatedEntityId,
      createdAt: now,
    })
    .returning();

  return { ...toPublicUpload(upload), ...signed };
}

export async function completeUpload(user, uploadId, options = {}) {
  const { database = getDb(), storage = getStorageAdapter({ env: options.env }), now = new Date() } = options;
  const [upload] = await database
    .select()
    .from(uploads)
    .where(and(eq(uploads.id, uploadId), eq(uploads.userId, user.id)))
    .limit(1);

  if (!upload) {
    throw new UploadNotFoundError();
  }

  if (upload.status !== "pending") {
    throw new UploadConflictError("Upload is already complete.");
  }

  const exists = await storage.objectExists({ objectKey: upload.objectKey, now });

  if (!exists) {
    throw new UploadConflictError("Uploaded object was not found.");
  }

  return database.transaction(async (tx) => {
    const [completed] = await tx
      .update(uploads)
      .set({ status: "completed", completedAt: now })
      .where(and(eq(uploads.id, upload.id), eq(uploads.status, "pending")))
      .returning();

    if (!completed) {
      throw new UploadConflictError("Upload is already complete.");
    }

    if (upload.purpose === "verification_document") {
      const profile = await findProviderProfileByUserId(user.id, { database: tx });

      if (!profile) {
        throw new ProviderProfileNotFoundError();
      }

      await tx
        .update(providerVerifications)
        .set({ documentObjectKey: upload.objectKey, updatedAt: now })
        .where(
          and(
            eq(providerVerifications.id, upload.relatedEntityId),
            eq(providerVerifications.providerProfileId, profile.id),
          ),
        );
    }

    if (upload.purpose === "task_attachment") {
      await tx.insert(taskAttachments).values({
        taskId: upload.relatedEntityId,
        uploaderUserId: upload.userId,
        objectKey: upload.objectKey,
        fileName: upload.fileName,
        mimeType: upload.mimeType,
        sizeBytes: upload.sizeBytes,
        createdAt: now,
      });
    }

    return toPublicUpload(completed);
  });
}

async function assertMessageAttachmentAccess(database, user, upload) {
  const [attachment] = await database
    .select()
    .from(messageAttachments)
    .where(eq(messageAttachments.objectKey, upload.objectKey))
    .limit(1);

  if (!attachment) {
    throw new ForbiddenError();
  }

  const [conversation] = await database
    .select()
    .from(conversations)
    .where(eq(conversations.id, attachment.conversationId))
    .limit(1);

  if (!conversation) {
    throw new ForbiddenError();
  }

  if (conversation.customerId === user.id) {
    return;
  }

  const profile = await findProviderProfileByUserId(user.id, { database });

  if (!profile || profile.id !== conversation.providerProfileId) {
    throw new ForbiddenError();
  }
}

async function assertTaskAttachmentAccess(database, user, upload) {
  const [attachment] = await database
    .select()
    .from(taskAttachments)
    .where(eq(taskAttachments.objectKey, upload.objectKey))
    .limit(1);

  if (!attachment) {
    throw new ForbiddenError();
  }

  const task = await loadTask(database, attachment.taskId);

  if (!task || task.customerId !== user.id) {
    throw new ForbiddenError();
  }
}

export async function getUploadDownloadUrl(
  request,
  user,
  uploadId,
  options = {},
) {
  const { database = getDb(), storage = getStorageAdapter({ env: options.env }), now = new Date() } = options;
  const [upload] = await database
    .select()
    .from(uploads)
    .where(eq(uploads.id, uploadId))
    .limit(1);

  if (!upload) {
    throw new UploadNotFoundError();
  }

  if (upload.userId !== user.id) {
    if (upload.purpose === "verification_document") {
      await requireMfaAdminProfile(request);
    } else if (upload.purpose === "message_attachment") {
      await assertMessageAttachmentAccess(database, user, upload);
    } else if (upload.purpose === "task_attachment") {
      await assertTaskAttachmentAccess(database, user, upload);
    } else {
      throw new ForbiddenError();
    }
  }

  if (upload.status !== "completed") {
    throw new UploadConflictError("Upload is not complete.");
  }

  const signed = await storage.createDownloadUrl({
    objectKey: upload.objectKey,
    expiresInSeconds: DOWNLOAD_TTL_SECONDS,
    now,
  });

  return { uploadId: upload.id, ...signed };
}
