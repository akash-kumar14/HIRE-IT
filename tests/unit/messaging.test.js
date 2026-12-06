import { describe, expect, it } from "vitest";
import { RateLimitError } from "@/lib/api/rate-limit.js";
import {
  conversations,
  messageAttachments,
  messages,
  notifications,
} from "@/lib/db/schema/messaging.js";
import { providerProfiles } from "@/lib/db/schema/providers.js";
import { offers, tasks } from "@/lib/db/schema/tasks.js";
import { uploads } from "@/lib/db/schema/uploads.js";
import { ForbiddenError } from "@/modules/auth/authorization.js";
import {
  ConversationClosedError,
  MessageAttachmentError,
  MessageNotAllowedError,
  listTaskMessages,
  sendTaskMessage,
} from "@/modules/messaging/messaging.service.js";
import {
  ValidationError,
  validateMessageCreate,
} from "@/modules/messaging/messaging.validation.js";
import { TaskNotFoundError } from "@/modules/tasks/task-drafts.service.js";

const CUSTOMER = "11111111-1111-4111-8111-111111111111";
const PROVIDER_USER = "22222222-2222-4222-8222-222222222222";
const OTHER_USER = "33333333-3333-4333-8333-333333333333";
const TASK_ID = "44444444-4444-4444-8444-444444444444";
const PROVIDER_ID = "55555555-5555-4555-8555-555555555555";
const CONVERSATION_ID = "66666666-6666-4666-8666-666666666666";
const MESSAGE_ID = "77777777-7777-4777-8777-777777777777";
const UPLOAD_ID = "88888888-8888-4888-8888-888888888888";
const NOW = new Date("2026-12-06T10:00:00Z");

function buildTask(overrides = {}) {
  return {
    id: TASK_ID,
    customerId: CUSTOMER,
    status: "offers_received",
    ...overrides,
  };
}

function buildProfile(overrides = {}) {
  return {
    id: PROVIDER_ID,
    userId: PROVIDER_USER,
    displayName: "Provider",
    status: "approved",
    ...overrides,
  };
}

function buildConversation(overrides = {}) {
  return {
    id: CONVERSATION_ID,
    taskId: TASK_ID,
    customerId: CUSTOMER,
    providerProfileId: PROVIDER_ID,
    status: "open",
    lastMessageAt: NOW,
    closedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function buildMessage(overrides = {}) {
  return {
    id: MESSAGE_ID,
    conversationId: CONVERSATION_ID,
    senderUserId: PROVIDER_USER,
    body: "I can help with that.",
    status: "sent",
    readAt: null,
    editedAt: null,
    createdAt: NOW,
    ...overrides,
  };
}

function buildUpload(overrides = {}) {
  return {
    id: UPLOAD_ID,
    userId: PROVIDER_USER,
    purpose: "message_attachment",
    objectKey: `message-attachments/${TASK_ID}/${PROVIDER_USER}/photo.jpg`,
    fileName: "photo.jpg",
    mimeType: "image/jpeg",
    sizeBytes: 2048,
    status: "completed",
    relatedEntityType: "message_attachment",
    relatedEntityId: TASK_ID,
    createdAt: NOW,
    completedAt: NOW,
    ...overrides,
  };
}

function buildAttachment(overrides = {}) {
  const upload = buildUpload();

  return {
    id: "99999999-9999-4999-8999-999999999999",
    messageId: MESSAGE_ID,
    conversationId: CONVERSATION_ID,
    uploaderUserId: PROVIDER_USER,
    objectKey: upload.objectKey,
    fileName: upload.fileName,
    mimeType: upload.mimeType,
    sizeBytes: upload.sizeBytes,
    createdAt: NOW,
    ...overrides,
  };
}

function createFakeDatabase({
  task = buildTask(),
  profiles = [buildProfile()],
  offerRows = [{ id: "offer-1" }],
  existingConversations = [],
  messageRows = [],
  uploadRows = [],
  attachmentRows = [],
  conflictOnConversationInsert = false,
} = {}) {
  const insertedConversations = [];
  const insertedMessages = [];
  const insertedAttachments = [];
  const insertedNotifications = [];
  const updates = [];

  function rowsFor(table) {
    if (table === tasks) return task ? [task] : [];
    if (table === providerProfiles) return profiles;
    if (table === offers) return offerRows;
    if (table === conversations) return existingConversations;
    if (table === messages) return messageRows;
    if (table === uploads) return uploadRows;
    if (table === messageAttachments) return attachmentRows;
    return [];
  }

  function thenable(rows, extra = {}) {
    return {
      ...extra,
      then: (resolve, reject) => Promise.resolve(rows).then(resolve, reject),
      catch: (reject) => Promise.resolve(rows).catch(reject),
    };
  }

  const database = {
    select: () => ({
      from: (table) => {
        const rows = rowsFor(table);
        const builder = {
          where: () => builder,
          orderBy: () => builder,
          limit: () => builder,
          offset: () => builder,
          then: (resolve, reject) => Promise.resolve(rows).then(resolve, reject),
          catch: (reject) => Promise.resolve(rows).catch(reject),
        };

        return builder;
      },
    }),
    insert: (table) => ({
      values: (values) => {
        if (table === conversations) {
          const shouldConflict =
            conflictOnConversationInsert || existingConversations.length > 0;
          const row = {
            id: CONVERSATION_ID,
            ...values,
            closedAt: null,
          };

          if (!shouldConflict) insertedConversations.push(row);

          return {
            onConflictDoNothing: () => ({
              returning: () =>
                Promise.resolve(shouldConflict ? [] : [row]),
            }),
          };
        }

        if (table === messages) {
          const row = {
            id: MESSAGE_ID,
            readAt: null,
            editedAt: null,
            ...values,
          };
          insertedMessages.push(row);

          return { returning: () => Promise.resolve([row]) };
        }

        if (table === messageAttachments) {
          const rows = values.map((value, index) => ({
            id: `attachment-${index}`,
            ...value,
          }));
          insertedAttachments.push(...rows);

          return { returning: () => Promise.resolve(rows) };
        }

        if (table === notifications) {
          const row = {
            id: "notification-1",
            readAt: null,
            ...values,
          };
          insertedNotifications.push(row);

          return { returning: () => Promise.resolve([row]) };
        }

        throw new Error("Unexpected insert");
      },
    }),
    update: (table) => ({
      set: (values) => {
        updates.push({ table, values });

        return {
          where: () => thenable([{ ...values }]),
        };
      },
    }),
    transaction: async (callback) => callback(database),
  };

  return {
    database,
    insertedConversations,
    insertedMessages,
    insertedAttachments,
    insertedNotifications,
    updates,
  };
}

const allowedRateLimiter = async () => ({
  allowed: true,
  retryAfterSeconds: 0,
});

describe("validateMessageCreate", () => {
  it("trims the body and accepts an optional provider profile ID", () => {
    const input = validateMessageCreate({
      body: "  Hello there  ",
      providerProfileId: PROVIDER_ID,
    });

    expect(input).toEqual({
      body: "Hello there",
      providerProfileId: PROVIDER_ID,
      attachmentUploadIds: [],
    });
  });

  it("rejects an empty body", () => {
    expect(() => validateMessageCreate({ body: "   " })).toThrow(
      "Message body cannot be empty.",
    );
  });

  it("rejects a body over the limit", () => {
    expect(() => validateMessageCreate({ body: "x".repeat(4001) })).toThrow(
      ValidationError,
    );
  });

  it("rejects an invalid provider profile ID", () => {
    expect(() =>
      validateMessageCreate({ body: "Hello", providerProfileId: "not-a-uuid" }),
    ).toThrow("Provider profile ID must be a valid UUID.");
  });

  it("accepts unique attachment upload IDs", () => {
    const input = validateMessageCreate({
      body: "See the photo.",
      attachmentUploadIds: [UPLOAD_ID],
    });

    expect(input.attachmentUploadIds).toEqual([UPLOAD_ID]);
  });

  it("rejects invalid, duplicate, or excessive attachment upload IDs", () => {
    expect(() =>
      validateMessageCreate({ body: "Hello", attachmentUploadIds: ["nope"] }),
    ).toThrow("Attachment upload IDs must be valid UUIDs.");

    expect(() =>
      validateMessageCreate({
        body: "Hello",
        attachmentUploadIds: [UPLOAD_ID, UPLOAD_ID],
      }),
    ).toThrow("Attachment upload IDs must be unique.");

    expect(() =>
      validateMessageCreate({
        body: "Hello",
        attachmentUploadIds: Array.from(
          { length: 6 },
          (_, index) =>
            `88888888-8888-4888-8888-${String(index).padStart(12, "0")}`,
        ),
      }),
    ).toThrow("A message can include at most 5 attachments.");
  });
});

describe("listTaskMessages", () => {
  it("returns customer-visible messages with sender roles", async () => {
    const fake = createFakeDatabase({
      existingConversations: [buildConversation()],
      messageRows: [
        buildMessage({
          id: "customer-message",
          senderUserId: CUSTOMER,
          body: "Can you come tomorrow?",
        }),
        buildMessage(),
      ],
    });

    const result = await listTaskMessages(
      { id: CUSTOMER },
      TASK_ID,
      { limit: 20, offset: 0 },
      { database: fake.database },
    );

    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({
      senderRole: "customer",
      providerProfileId: PROVIDER_ID,
      taskId: TASK_ID,
    });
    expect(result.items[1].senderRole).toBe("provider");
  });

  it("lets a provider read their existing conversation", async () => {
    const fake = createFakeDatabase({
      existingConversations: [buildConversation()],
      messageRows: [buildMessage()],
    });

    const result = await listTaskMessages(
      { id: PROVIDER_USER },
      TASK_ID,
      {},
      { database: fake.database },
    );

    expect(result.items).toHaveLength(1);
  });

  it("lets a provider open an empty thread after submitting an offer", async () => {
    const fake = createFakeDatabase({
      existingConversations: [],
      offerRows: [{ id: "offer-1" }],
    });

    const result = await listTaskMessages(
      { id: PROVIDER_USER },
      TASK_ID,
      {},
      { database: fake.database },
    );

    expect(result.items).toEqual([]);
  });

  it("rejects a provider with no offer or conversation", async () => {
    const fake = createFakeDatabase({
      existingConversations: [],
      offerRows: [],
    });

    await expect(
      listTaskMessages({ id: PROVIDER_USER }, TASK_ID, {}, {
        database: fake.database,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("rejects an unrelated user", async () => {
    const fake = createFakeDatabase({ profiles: [] });

    await expect(
      listTaskMessages({ id: OTHER_USER }, TASK_ID, {}, {
        database: fake.database,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("returns not found for a missing task", async () => {
    const fake = createFakeDatabase({ task: null });

    await expect(
      listTaskMessages({ id: CUSTOMER }, TASK_ID, {}, {
        database: fake.database,
      }),
    ).rejects.toBeInstanceOf(TaskNotFoundError);
  });
});

describe("sendTaskMessage", () => {
  it("creates the conversation and first message for a provider", async () => {
    const fake = createFakeDatabase({ existingConversations: [] });

    const result = await sendTaskMessage(
      { id: PROVIDER_USER },
      TASK_ID,
      { body: "I can help.", providerProfileId: null },
      {
        database: fake.database,
        now: NOW,
        rateLimiter: allowedRateLimiter,
      },
    );

    expect(result).toMatchObject({
      id: MESSAGE_ID,
      conversationId: CONVERSATION_ID,
      taskId: TASK_ID,
      providerProfileId: PROVIDER_ID,
      senderRole: "provider",
      body: "I can help.",
      status: "sent",
    });
    expect(fake.insertedConversations[0]).toMatchObject({
      taskId: TASK_ID,
      customerId: CUSTOMER,
      providerProfileId: PROVIDER_ID,
      status: "open",
    });
    expect(fake.insertedMessages[0]).toMatchObject({
      conversationId: CONVERSATION_ID,
      senderUserId: PROVIDER_USER,
    });
    expect(fake.insertedNotifications[0]).toMatchObject({
      userId: CUSTOMER,
      taskId: TASK_ID,
      type: "message_received",
      data: {
        kind: "message",
        messageId: MESSAGE_ID,
        senderUserId: PROVIDER_USER,
      },
    });
    expect(fake.updates[0].values).toMatchObject({ lastMessageAt: NOW });
  });

  it("lets the customer message a provider with an eligible offer", async () => {
    const fake = createFakeDatabase({
      existingConversations: [buildConversation()],
    });

    const result = await sendTaskMessage(
      { id: CUSTOMER },
      TASK_ID,
      { body: "See you tomorrow.", providerProfileId: PROVIDER_ID },
      {
        database: fake.database,
        now: NOW,
        rateLimiter: allowedRateLimiter,
      },
    );

    expect(result.senderRole).toBe("customer");
    expect(fake.insertedConversations).toHaveLength(0);
    expect(fake.insertedNotifications[0]).toMatchObject({
      userId: PROVIDER_USER,
      taskId: TASK_ID,
      type: "message_received",
      data: {
        kind: "message",
        senderUserId: CUSTOMER,
      },
    });
  });

  it("requires a provider profile ID when the customer sends", async () => {
    const fake = createFakeDatabase();

    await expect(
      sendTaskMessage(
        { id: CUSTOMER },
        TASK_ID,
        { body: "Hello", providerProfileId: null },
        {
          database: fake.database,
          rateLimiter: allowedRateLimiter,
        },
      ),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("rejects a customer message to a provider without an offer", async () => {
    const fake = createFakeDatabase({ offerRows: [] });

    await expect(
      sendTaskMessage(
        { id: CUSTOMER },
        TASK_ID,
        { body: "Hello", providerProfileId: PROVIDER_ID },
        {
          database: fake.database,
          rateLimiter: allowedRateLimiter,
        },
      ),
    ).rejects.toBeInstanceOf(MessageNotAllowedError);
  });

  it("rejects a provider without a profile", async () => {
    const fake = createFakeDatabase({ profiles: [] });

    await expect(
      sendTaskMessage(
        { id: OTHER_USER },
        TASK_ID,
        { body: "Hello", providerProfileId: null },
        {
          database: fake.database,
          rateLimiter: allowedRateLimiter,
        },
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("rejects an unapproved provider", async () => {
    const fake = createFakeDatabase({
      profiles: [buildProfile({ status: "suspended" })],
    });

    await expect(
      sendTaskMessage(
        { id: PROVIDER_USER },
        TASK_ID,
        { body: "Hello", providerProfileId: null },
        {
          database: fake.database,
          rateLimiter: allowedRateLimiter,
        },
      ),
    ).rejects.toBeInstanceOf(MessageNotAllowedError);
  });

  it("rejects a provider without an eligible offer", async () => {
    const fake = createFakeDatabase({ offerRows: [] });

    await expect(
      sendTaskMessage(
        { id: PROVIDER_USER },
        TASK_ID,
        { body: "Hello", providerProfileId: null },
        {
          database: fake.database,
          rateLimiter: allowedRateLimiter,
        },
      ),
    ).rejects.toBeInstanceOf(MessageNotAllowedError);
  });

  it("rejects a closed conversation", async () => {
    const fake = createFakeDatabase({
      existingConversations: [buildConversation({ status: "closed" })],
    });

    await expect(
      sendTaskMessage(
        { id: PROVIDER_USER },
        TASK_ID,
        { body: "Hello", providerProfileId: null },
        {
          database: fake.database,
          rateLimiter: allowedRateLimiter,
        },
      ),
    ).rejects.toBeInstanceOf(ConversationClosedError);
  });

  it("rejects messages on a cancelled task", async () => {
    const fake = createFakeDatabase({
      task: buildTask({ status: "cancelled" }),
    });

    await expect(
      sendTaskMessage(
        { id: PROVIDER_USER },
        TASK_ID,
        { body: "Hello", providerProfileId: null },
        {
          database: fake.database,
          rateLimiter: allowedRateLimiter,
        },
      ),
    ).rejects.toBeInstanceOf(MessageNotAllowedError);
  });

  it("reuses an existing conversation when the insert conflicts", async () => {
    const fake = createFakeDatabase({
      existingConversations: [buildConversation()],
      conflictOnConversationInsert: true,
    });

    const result = await sendTaskMessage(
      { id: PROVIDER_USER },
      TASK_ID,
      { body: "Hello again", providerProfileId: null },
      {
        database: fake.database,
        rateLimiter: allowedRateLimiter,
      },
    );

    expect(result.conversationId).toBe(CONVERSATION_ID);
    expect(fake.insertedConversations).toHaveLength(0);
  });

  it("attaches completed message uploads owned by the sender", async () => {
    const fake = createFakeDatabase({
      uploadRows: [buildUpload()],
    });

    const result = await sendTaskMessage(
      { id: PROVIDER_USER },
      TASK_ID,
      {
        body: "Here is the photo.",
        providerProfileId: null,
        attachmentUploadIds: [UPLOAD_ID],
      },
      {
        database: fake.database,
        now: NOW,
        rateLimiter: allowedRateLimiter,
      },
    );

    expect(result.attachments).toEqual([
      expect.objectContaining({
        uploadId: UPLOAD_ID,
        fileName: "photo.jpg",
        mimeType: "image/jpeg",
        sizeBytes: 2048,
      }),
    ]);
    expect(fake.insertedAttachments[0]).toMatchObject({
      messageId: MESSAGE_ID,
      conversationId: CONVERSATION_ID,
      uploaderUserId: PROVIDER_USER,
      objectKey: buildUpload().objectKey,
    });
  });

  it("includes attachments when listing messages", async () => {
    const fake = createFakeDatabase({
      existingConversations: [buildConversation()],
      messageRows: [buildMessage()],
      uploadRows: [buildUpload()],
      attachmentRows: [buildAttachment()],
    });

    const result = await listTaskMessages(
      { id: CUSTOMER },
      TASK_ID,
      {},
      { database: fake.database },
    );

    expect(result.items[0].attachments).toEqual([
      expect.objectContaining({
        uploadId: UPLOAD_ID,
        fileName: "photo.jpg",
      }),
    ]);
  });

  it("rejects incomplete, foreign, or already-attached uploads", async () => {
    const incomplete = createFakeDatabase({
      uploadRows: [buildUpload({ status: "pending" })],
    });

    await expect(
      sendTaskMessage(
        { id: PROVIDER_USER },
        TASK_ID,
        {
          body: "Here is the photo.",
          providerProfileId: null,
          attachmentUploadIds: [UPLOAD_ID],
        },
        {
          database: incomplete.database,
          rateLimiter: allowedRateLimiter,
        },
      ),
    ).rejects.toBeInstanceOf(MessageAttachmentError);

    const alreadyAttached = createFakeDatabase({
      uploadRows: [buildUpload()],
      attachmentRows: [buildAttachment()],
    });

    await expect(
      sendTaskMessage(
        { id: PROVIDER_USER },
        TASK_ID,
        {
          body: "Here is the photo.",
          providerProfileId: null,
          attachmentUploadIds: [UPLOAD_ID],
        },
        {
          database: alreadyAttached.database,
          rateLimiter: allowedRateLimiter,
        },
      ),
    ).rejects.toBeInstanceOf(MessageAttachmentError);
  });

  it("enforces the messaging rate limit", async () => {
    const fake = createFakeDatabase();

    await expect(
      sendTaskMessage(
        { id: PROVIDER_USER },
        TASK_ID,
        { body: "Hello", providerProfileId: null },
        {
          database: fake.database,
          rateLimiter: async () => ({ allowed: false, retryAfterSeconds: 12 }),
        },
      ),
    ).rejects.toBeInstanceOf(RateLimitError);
  });
});
