import { and, asc, count, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client.js";
import { serviceCategories, skills } from "@/lib/db/schema/providers.js";
import { taskAttachments, tasks } from "@/lib/db/schema/tasks.js";
import { uploads } from "@/lib/db/schema/uploads.js";

export class TaskNotFoundError extends Error {
  constructor(message = "Task not found.") {
    super(message);
    this.name = "TaskNotFoundError";
    this.code = "TASK_NOT_FOUND";
    this.status = 404;
  }
}

export class TaskNotEditableError extends Error {
  constructor(message = "Only draft tasks can be edited.") {
    super(message);
    this.name = "TaskNotEditableError";
    this.code = "TASK_NOT_EDITABLE";
    this.status = 409;
  }
}

export class TaskReferenceError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "TaskReferenceError";
    this.code = code;
    this.status = 422;
  }
}

export function toCustomerTask(task) {
  return {
    id: task.id,
    title: task.title,
    originalDescription: task.originalDescription,
    interpretedDescription: task.interpretedDescription,
    categoryId: task.categoryId,
    primarySkillId: task.primarySkillId,
    status: task.status,
    mode: task.mode,
    budgetMinorUnits: task.budgetMinorUnits,
    currency: task.currency,
    budgetNegotiable: task.budgetNegotiable,
    scheduledStart: task.scheduledStart,
    scheduledEnd: task.scheduledEnd,
    timezone: task.timezone,
    publishedAt: task.publishedAt,
    completedAt: task.completedAt,
    cancelledAt: task.cancelledAt,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  };
}

async function assertReferences(database, { categoryId, primarySkillId }) {
  if (primarySkillId) {
    const [skill] = await database
      .select({ id: skills.id, categoryId: skills.categoryId })
      .from(skills)
      .where(and(eq(skills.id, primarySkillId), eq(skills.isActive, true)))
      .limit(1);

    if (!skill) {
      throw new TaskReferenceError("INVALID_SKILL", "Primary skill not found.");
    }

    if (categoryId && skill.categoryId !== categoryId) {
      throw new TaskReferenceError(
        "SKILL_CATEGORY_MISMATCH",
        "Primary skill does not belong to the selected category.",
      );
    }
  }

  if (categoryId) {
    const [category] = await database
      .select({ id: serviceCategories.id })
      .from(serviceCategories)
      .where(
        and(
          eq(serviceCategories.id, categoryId),
          eq(serviceCategories.isActive, true),
        ),
      )
      .limit(1);

    if (!category) {
      throw new TaskReferenceError("INVALID_CATEGORY", "Category not found.");
    }
  }
}

export async function findOwnTask(database, userId, taskId) {
  const [task] = await database
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.customerId, userId)))
    .limit(1);

  if (!task) {
    throw new TaskNotFoundError();
  }

  return task;
}

export async function createTask(user, input, options = {}) {
  const { database = getDb() } = options;

  await assertReferences(database, input);

  const [task] = await database
    .insert(tasks)
    .values({
      customerId: user.id,
      originalDescription: input.originalDescription,
      interpretedDescription: input.interpretedDescription ?? null,
      title: input.title ?? null,
      categoryId: input.categoryId ?? null,
      primarySkillId: input.primarySkillId ?? null,
      status: "draft",
      mode: input.mode,
      budgetMinorUnits: input.budgetMinorUnits,
      currency: input.currency,
      budgetNegotiable: input.budgetNegotiable,
    })
    .returning();

  return toCustomerTask(task);
}

export async function getOwnTask(user, taskId, options = {}) {
  const { database = getDb() } = options;
  const task = await findOwnTask(database, user.id, taskId);
  const attachments = await database
    .select({
      id: taskAttachments.id,
      uploadId: uploads.id,
      fileName: taskAttachments.fileName,
      mimeType: taskAttachments.mimeType,
      sizeBytes: taskAttachments.sizeBytes,
      createdAt: taskAttachments.createdAt,
    })
    .from(taskAttachments)
    .innerJoin(uploads, eq(uploads.objectKey, taskAttachments.objectKey))
    .where(eq(taskAttachments.taskId, taskId))
    .orderBy(asc(taskAttachments.createdAt));

  return { ...toCustomerTask(task), attachments };
}

export async function listOwnTasks(
  user,
  { limit = 20, offset = 0, status } = {},
  options = {},
) {
  const { database = getDb() } = options;
  const conditions = [eq(tasks.customerId, user.id)];

  if (status) {
    conditions.push(eq(tasks.status, status));
  }

  const filter = and(...conditions);
  const rows = await database
    .select()
    .from(tasks)
    .where(filter)
    .orderBy(desc(tasks.createdAt))
    .limit(limit)
    .offset(offset);
  const [{ total }] = await database
    .select({ total: count() })
    .from(tasks)
    .where(filter);

  return { items: rows.map(toCustomerTask), total };
}

export async function updateTask(user, taskId, input, options = {}) {
  const { database = getDb() } = options;
  const existing = await findOwnTask(database, user.id, taskId);

  if (existing.status !== "draft") {
    throw new TaskNotEditableError();
  }

  const hasOwn = (key) => Object.prototype.hasOwnProperty.call(input, key);
  await assertReferences(database, {
    categoryId: hasOwn("categoryId") ? input.categoryId : existing.categoryId,
    primarySkillId: hasOwn("primarySkillId")
      ? input.primarySkillId
      : existing.primarySkillId,
  });

  const [task] = await database
    .update(tasks)
    .set(input)
    .where(and(eq(tasks.id, taskId), eq(tasks.customerId, user.id)))
    .returning();

  if (!task) {
    throw new TaskNotFoundError();
  }

  return toCustomerTask(task);
}
