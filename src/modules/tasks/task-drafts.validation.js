export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "ValidationError";
    this.code = "VALIDATION_ERROR";
    this.status = 422;
  }
}

export { readJsonBody } from "@/modules/auth/auth.validation.js";
export {
  parsePagination,
  validateUuidParam,
} from "@/modules/categories/catalog.validation.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TASK_MODES = ["on_site", "remote"];
const TASK_CURRENCIES = ["INR"];
const TASK_STATUSES = [
  "draft",
  "published",
  "matching",
  "offers_received",
  "assigned",
  "in_progress",
  "completed",
  "disputed",
  "cancelled",
];
const MAX_BUDGET_MINOR_UNITS = 2_000_000_000;

function requireObject(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ValidationError("Request body must be a JSON object.");
  }

  return body;
}

function requiredText(value, field, maxLength) {
  if (typeof value !== "string") {
    throw new ValidationError(`${field} is required.`);
  }

  const normalized = value.trim();

  if (normalized.length === 0 || normalized.length > maxLength) {
    throw new ValidationError(
      `${field} must be between 1 and ${maxLength} characters.`,
    );
  }

  return normalized;
}

function nullableText(value, field, maxLength) {
  if (value === null) {
    return null;
  }

  return requiredText(value, field, maxLength);
}

function optionalEnum(value, field, allowed) {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== "string" || !allowed.includes(value)) {
    throw new ValidationError(`${field} must be one of: ${allowed.join(", ")}.`);
  }

  return value;
}

function optionalUuid(value, field) {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return null;
  }

  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw new ValidationError(`${field} must be a valid UUID.`);
  }

  return value;
}

function requiredInteger(value, field, { min = 0, max = MAX_BUDGET_MINOR_UNITS } = {}) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new ValidationError(
      `${field} must be an integer between ${min} and ${max}.`,
    );
  }

  return value;
}

function optionalBoolean(value, field) {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== "boolean") {
    throw new ValidationError(`${field} must be a boolean.`);
  }

  return value;
}

export function validateTaskCreate(body) {
  const input = requireObject(body);
  const task = {
    originalDescription: requiredText(
      input.originalDescription,
      "Original description",
      2000,
    ),
    budgetMinorUnits: requiredInteger(
      input.budgetMinorUnits,
      "Budget minor units",
    ),
    mode: optionalEnum(input.mode, "Mode", TASK_MODES) ?? "on_site",
    currency: optionalEnum(input.currency, "Currency", TASK_CURRENCIES) ?? "INR",
    budgetNegotiable: optionalBoolean(input.budgetNegotiable, "Budget negotiable") ?? false,
  };

  if (input.title !== undefined) {
    task.title = nullableText(input.title, "Title", 120);
  }

  if (input.interpretedDescription !== undefined) {
    task.interpretedDescription = nullableText(
      input.interpretedDescription,
      "Interpreted description",
      4000,
    );
  }

  const categoryId = optionalUuid(input.categoryId, "Category ID");
  if (categoryId !== undefined) task.categoryId = categoryId;

  const primarySkillId = optionalUuid(input.primarySkillId, "Primary skill ID");
  if (primarySkillId !== undefined) task.primarySkillId = primarySkillId;

  return task;
}

export function validateTaskUpdate(body) {
  const input = requireObject(body);
  const update = {};

  if (input.originalDescription !== undefined) {
    update.originalDescription = requiredText(
      input.originalDescription,
      "Original description",
      2000,
    );
  }

  if (input.interpretedDescription !== undefined) {
    update.interpretedDescription = nullableText(
      input.interpretedDescription,
      "Interpreted description",
      4000,
    );
  }

  if (input.title !== undefined) {
    update.title = nullableText(input.title, "Title", 120);
  }

  const categoryId = optionalUuid(input.categoryId, "Category ID");
  if (categoryId !== undefined) update.categoryId = categoryId;

  const primarySkillId = optionalUuid(input.primarySkillId, "Primary skill ID");
  if (primarySkillId !== undefined) update.primarySkillId = primarySkillId;

  const mode = optionalEnum(input.mode, "Mode", TASK_MODES);
  if (mode !== undefined) update.mode = mode;

  if (input.budgetMinorUnits !== undefined) {
    update.budgetMinorUnits = requiredInteger(
      input.budgetMinorUnits,
      "Budget minor units",
    );
  }

  const currency = optionalEnum(input.currency, "Currency", TASK_CURRENCIES);
  if (currency !== undefined) update.currency = currency;

  const budgetNegotiable = optionalBoolean(input.budgetNegotiable, "Budget negotiable");
  if (budgetNegotiable !== undefined) update.budgetNegotiable = budgetNegotiable;

  if (Object.keys(update).length === 0) {
    throw new ValidationError("At least one editable field must be provided.");
  }

  return update;
}

export function validateTaskStatusFilter(value) {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (!TASK_STATUSES.includes(value)) {
    throw new ValidationError(
      `Status must be one of: ${TASK_STATUSES.join(", ")}.`,
    );
  }

  return value;
}
