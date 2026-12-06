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
const MAX_MESSAGE_LENGTH = 4000;
const MAX_ATTACHMENTS_PER_MESSAGE = 5;

function requireObject(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ValidationError("Request body must be a JSON object.");
  }

  return body;
}

function requireBody(value) {
  if (typeof value !== "string") {
    throw new ValidationError("Message body is required.");
  }

  const body = value.trim();

  if (body.length === 0) {
    throw new ValidationError("Message body cannot be empty.");
  }

  if (body.length > MAX_MESSAGE_LENGTH) {
    throw new ValidationError(
      `Message body must be at most ${MAX_MESSAGE_LENGTH} characters.`,
    );
  }

  return body;
}

function optionalProviderProfileId(value) {
  if (value === undefined || value === null) return null;

  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw new ValidationError("Provider profile ID must be a valid UUID.");
  }

  return value;
}

function optionalAttachmentUploadIds(value) {
  if (value === undefined || value === null) return [];

  if (!Array.isArray(value)) {
    throw new ValidationError("Attachment upload IDs must be an array.");
  }

  if (value.length > MAX_ATTACHMENTS_PER_MESSAGE) {
    throw new ValidationError(
      `A message can include at most ${MAX_ATTACHMENTS_PER_MESSAGE} attachments.`,
    );
  }

  const ids = value.map((id) => {
    if (typeof id !== "string" || !UUID_PATTERN.test(id)) {
      throw new ValidationError("Attachment upload IDs must be valid UUIDs.");
    }

    return id;
  });

  if (new Set(ids).size !== ids.length) {
    throw new ValidationError("Attachment upload IDs must be unique.");
  }

  return ids;
}

export function validateMessageCreate(body) {
  const input = requireObject(body);

  return {
    body: requireBody(input.body),
    providerProfileId: optionalProviderProfileId(input.providerProfileId),
    attachmentUploadIds: optionalAttachmentUploadIds(input.attachmentUploadIds),
  };
}
