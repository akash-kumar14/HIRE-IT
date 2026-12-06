import { and, asc, eq, inArray } from "drizzle-orm";
import { consumeRateLimit, RateLimitError } from "@/lib/api/rate-limit.js";
import { getDb } from "@/lib/db/client.js";
import {
  conversations,
  messageAttachments,
  messages,
} from "@/lib/db/schema/messaging.js";
import { providerProfiles } from "@/lib/db/schema/providers.js";
import { offers, tasks } from "@/lib/db/schema/tasks.js";
import { uploads } from "@/lib/db/schema/uploads.js";
import { ForbiddenError } from "@/modules/auth/authorization.js";
import { createNotification } from "@/modules/notifications/notifications.service.js";
import { findProviderProfileByUserId } from "@/modules/providers/provider-applications.service.js";
import { TaskNotFoundError } from "@/modules/tasks/task-drafts.service.js";
import { ValidationError } from "./messaging.validation.js";

export const MESSAGE_ELIGIBLE_OFFER_STATUSES = Object.freeze([
  "submitted",
  "accepted",
]);

export const MESSAGE_RATE_LIMIT = Object.freeze({
  max: 30,
  windowMs: 60 * 1000,
});

export class MessageNotAllowedError extends Error {
  constructor(
    message = "Messaging is available after a provider submits an offer.",
  ) {
    super(message);
    this.name = "MessageNotAllowedError";
    this.code = "MESSAGE_NOT_ALLOWED";
    this.status = 403;
  }
}

export class ConversationClosedError extends Error {
  constructor(message = "This conversation is closed.") {
    super(message);
    this.name = "ConversationClosedError";
    this.code = "CONVERSATION_CLOSED";
    this.status = 409;
  }
}

export class MessageAttachmentError extends Error {
  constructor(message = "Attachment is not available for this message.") {
    super(message);
    this.name = "MessageAttachmentError";
    this.code = "INVALID_MESSAGE_ATTACHMENT";
    this.status = 422;
  }
}

function toAttachment(attachment, uploadId) {
  return {
    id: attachment.id,
    uploadId,
    fileName: attachment.fileName,
    mimeType: attachment.mimeType,
    sizeBytes: attachment.sizeBytes,
    createdAt: attachment.createdAt,
  };
}

function toMessage(message, conversation, attachments = []) {
  return {
    id: message.id,
    conversationId: message.conversationId,
    taskId: conversation.taskId,
    providerProfileId: conversation.providerProfileId,
    senderUserId: message.senderUserId,
    senderRole:
      message.senderUserId === conversation.customerId ? "customer" : "provider",
    body: message.body,
    status: message.status,
    readAt: message.readAt,
    createdAt: message.createdAt,
    attachments,
  };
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

async function hasEligibleOffer(database, taskId, providerProfileId) {
  const [offer] = await database
    .select({ id: offers.id })
    .from(offers)
    .where(
      and(
        eq(offers.taskId, taskId),
        eq(offers.providerProfileId, providerProfileId),
        inArray(offers.status, MESSAGE_ELIGIBLE_OFFER_STATUSES),
      ),
    )
    .limit(1);

  return Boolean(offer);
}

async function loadAttachmentsByMessage(database, messageRows) {
  const attachmentsByMessage = new Map();

  if (messageRows.length === 0) {
    return attachmentsByMessage;
  }

  const attachmentRows = await database
    .select()
    .from(messageAttachments)
    .where(
      inArray(
        messageAttachments.messageId,
        messageRows.map((message) => message.id),
      ),
    )
    .orderBy(asc(messageAttachments.createdAt));

  if (attachmentRows.length === 0) {
    return attachmentsByMessage;
  }

  const objectKeys = [...new Set(attachmentRows.map((row) => row.objectKey))];
  const uploadRows = await database
    .select({ id: uploads.id, objectKey: uploads.objectKey })
    .from(uploads)
    .where(inArray(uploads.objectKey, objectKeys));
  const uploadIdByKey = new Map(
    uploadRows.map((row) => [row.objectKey, row.id]),
  );

  for (const attachment of attachmentRows) {
    const items = attachmentsByMessage.get(attachment.messageId) ?? [];
    items.push(
      toAttachment(attachment, uploadIdByKey.get(attachment.objectKey) ?? null),
    );
    attachmentsByMessage.set(attachment.messageId, items);
  }

  return attachmentsByMessage;
}

async function loadMessageAttachmentUploads(
  database,
  user,
  taskId,
  uploadIds,
) {
  if (uploadIds.length === 0) {
    return [];
  }

  const rows = await database
    .select()
    .from(uploads)
    .where(
      and(eq(uploads.userId, user.id), inArray(uploads.id, uploadIds)),
    );

  if (rows.length !== uploadIds.length) {
    throw new MessageAttachmentError();
  }

  const uploadById = new Map(rows.map((upload) => [upload.id, upload]));
  const ordered = uploadIds.map((uploadId) => uploadById.get(uploadId));

  for (const upload of ordered) {
    if (
      !upload ||
      upload.status !== "completed" ||
      upload.purpose !== "message_attachment" ||
      upload.relatedEntityType !== "message_attachment" ||
      upload.relatedEntityId !== taskId
    ) {
      throw new MessageAttachmentError();
    }
  }

  const alreadyAttached = await database
    .select({ objectKey: messageAttachments.objectKey })
    .from(messageAttachments)
    .where(
      inArray(
        messageAttachments.objectKey,
        ordered.map((upload) => upload.objectKey),
      ),
    );

  if (alreadyAttached.length > 0) {
    throw new MessageAttachmentError();
  }

  return ordered;
}

async function loadConversations(database, taskId, providerProfileId) {
  const filter = providerProfileId
    ? and(
        eq(conversations.taskId, taskId),
        eq(conversations.providerProfileId, providerProfileId),
      )
    : eq(conversations.taskId, taskId);

  return database.select().from(conversations).where(filter);
}

export async function listTaskMessages(
  user,
  taskId,
  { limit = 20, offset = 0 } = {},
  options = {},
) {
  const { database = getDb() } = options;
  const task = await loadTask(database, taskId);
  const isCustomer = task.customerId === user.id;
  let providerProfile = null;

  if (!isCustomer) {
    providerProfile = await findProviderProfileByUserId(user.id, { database });

    if (!providerProfile) {
      throw new ForbiddenError();
    }

    const [conversation] = await loadConversations(
      database,
      taskId,
      providerProfile.id,
    );

    if (
      !conversation &&
      !(await hasEligibleOffer(database, taskId, providerProfile.id))
    ) {
      throw new ForbiddenError();
    }
  }

  const rows = await loadConversations(
    database,
    taskId,
    providerProfile?.id ?? null,
  );

  if (rows.length === 0) {
    return { taskId, items: [], pagination: { limit, offset } };
  }

  const conversationsById = new Map(rows.map((row) => [row.id, row]));
  const conversationIds = rows.map((row) => row.id);
  const messageRows = await database
    .select()
    .from(messages)
    .where(inArray(messages.conversationId, conversationIds))
    .orderBy(asc(messages.createdAt), asc(messages.id))
    .limit(limit)
    .offset(offset);

  const attachmentsByMessage = await loadAttachmentsByMessage(
    database,
    messageRows,
  );

  return {
    taskId,
    items: messageRows.map((message) =>
      toMessage(
        message,
        conversationsById.get(message.conversationId),
        attachmentsByMessage.get(message.id) ?? [],
      ),
    ),
    pagination: { limit, offset },
  };
}

export async function sendTaskMessage(user, taskId, input, options = {}) {
  const {
    database = getDb(),
    now = new Date(),
    rateLimiter = consumeRateLimit,
  } = options;

  const limit = await rateLimiter({
    scope: "message_send",
    subject: user.id,
    ...MESSAGE_RATE_LIMIT,
    database,
    now,
  });

  if (!limit.allowed) {
    throw new RateLimitError(limit.retryAfterSeconds);
  }

  const task = await loadTask(database, taskId);
  const isCustomer = task.customerId === user.id;
  let providerProfile;

  if (isCustomer) {
    if (!input.providerProfileId) {
      throw new ValidationError("Provider profile ID is required.");
    }

    [providerProfile] = await database
      .select()
      .from(providerProfiles)
      .where(eq(providerProfiles.id, input.providerProfileId))
      .limit(1);

    if (!providerProfile || providerProfile.status !== "approved") {
      throw new MessageNotAllowedError("The provider is not available for messaging.");
    }
  } else {
    providerProfile = await findProviderProfileByUserId(user.id, { database });

    if (!providerProfile) {
      throw new ForbiddenError();
    }

    if (providerProfile.status !== "approved") {
      throw new MessageNotAllowedError("Only approved providers can send messages.");
    }
  }

  if (
    !(await hasEligibleOffer(database, taskId, providerProfile.id))
  ) {
    throw new MessageNotAllowedError();
  }

  if (task.status === "cancelled") {
    throw new MessageNotAllowedError(
      "Messaging is not available for a cancelled task.",
    );
  }

  return database.transaction(async (tx) => {
    let [conversation] = await tx
      .insert(conversations)
      .values({
        taskId,
        customerId: task.customerId,
        providerProfileId: providerProfile.id,
        status: "open",
        lastMessageAt: now,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing({
        target: [conversations.taskId, conversations.providerProfileId],
      })
      .returning();

    if (!conversation) {
      [conversation] = await tx
        .select()
        .from(conversations)
        .where(
          and(
            eq(conversations.taskId, taskId),
            eq(conversations.providerProfileId, providerProfile.id),
          ),
        )
        .limit(1);
    }

    if (!conversation) {
      throw new Error("Conversation was not created.");
    }

    if (conversation.status === "closed") {
      throw new ConversationClosedError();
    }

    const attachmentUploads = await loadMessageAttachmentUploads(
      tx,
      user,
      taskId,
      input.attachmentUploadIds ?? [],
    );

    const [message] = await tx
      .insert(messages)
      .values({
        conversationId: conversation.id,
        senderUserId: user.id,
        body: input.body,
        status: "sent",
        createdAt: now,
      })
      .returning();

    const attachmentRows =
      attachmentUploads.length === 0
        ? []
        : await tx
            .insert(messageAttachments)
            .values(
              attachmentUploads.map((upload) => ({
                messageId: message.id,
                conversationId: conversation.id,
                uploaderUserId: user.id,
                objectKey: upload.objectKey,
                fileName: upload.fileName,
                mimeType: upload.mimeType,
                sizeBytes: upload.sizeBytes,
                createdAt: now,
              })),
            )
            .returning();

    await tx
      .update(conversations)
      .set({ lastMessageAt: now, updatedAt: now })
      .where(eq(conversations.id, conversation.id));

    const recipientUserId =
      user.id === conversation.customerId
        ? providerProfile.userId
        : conversation.customerId;

    await createNotification(
      {
        userId: recipientUserId,
        taskId,
        type: "message_received",
        title: "New message",
        body: "You received a new message about your task.",
        data: {
          kind: "message",
          taskId,
          messageId: message.id,
          conversationId: conversation.id,
          providerProfileId: providerProfile.id,
          senderUserId: user.id,
        },
      },
      { database: tx, now },
    );

    const uploadIdByKey = new Map(
      attachmentUploads.map((upload) => [upload.objectKey, upload.id]),
    );

    return toMessage(
      message,
      conversation,
      attachmentRows.map((attachment) =>
        toAttachment(
          attachment,
          uploadIdByKey.get(attachment.objectKey) ?? null,
        ),
      ),
    );
  });
}
