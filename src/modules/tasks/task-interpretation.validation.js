export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "ValidationError";
    this.code = "VALIDATION_ERROR";
    this.status = 422;
  }
}

export { readJsonBody } from "@/modules/auth/auth.validation.js";

const MAX_DESCRIPTION_LENGTH = 2000;

function requireObject(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ValidationError("Request body must be a JSON object.");
  }

  return body;
}

export function validateInterpretRequest(body) {
  const input = requireObject(body);

  if (typeof input.description !== "string") {
    throw new ValidationError("Description is required.");
  }

  const description = input.description.trim();

  if (description.length === 0) {
    throw new ValidationError("Description is required.");
  }

  if (description.length > MAX_DESCRIPTION_LENGTH) {
    throw new ValidationError(
      `Description must be at most ${MAX_DESCRIPTION_LENGTH} characters.`,
    );
  }

  return { description };
}
