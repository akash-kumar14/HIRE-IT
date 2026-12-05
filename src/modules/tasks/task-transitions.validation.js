import { CustomerApprovalRequiredError } from "./task-state-machine.js";

export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "ValidationError";
    this.code = "VALIDATION_ERROR";
    this.status = 422;
  }
}

export { readOptionalJsonBody } from "@/modules/auth/auth.validation.js";
export { validateUuidParam } from "@/modules/categories/catalog.validation.js";

const MAX_REASON_LENGTH = 500;

function requireObject(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ValidationError("Request body must be a JSON object.");
  }

  return body;
}

function assertOnlyFields(body, allowed) {
  for (const key of Object.keys(body)) {
    if (!allowed.includes(key)) {
      throw new ValidationError(`${key} is not an accepted field.`);
    }
  }
}

export function validateTaskPublish(body) {
  const input = requireObject(body);
  assertOnlyFields(input, ["approved"]);

  if (input.approved !== true) {
    throw new CustomerApprovalRequiredError();
  }

  return { approved: true };
}

export function validateTaskCancel(body) {
  const input = requireObject(body);
  assertOnlyFields(input, ["reason"]);
  const cancel = {};

  if (input.reason !== undefined) {
    if (typeof input.reason !== "string") {
      throw new ValidationError("Reason must be a string.");
    }

    const reason = input.reason.trim();

    if (reason.length > MAX_REASON_LENGTH) {
      throw new ValidationError(
        `Reason must be at most ${MAX_REASON_LENGTH} characters.`,
      );
    }

    cancel.reason = reason || null;
  }

  return cancel;
}
