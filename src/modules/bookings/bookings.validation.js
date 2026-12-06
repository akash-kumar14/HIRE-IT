export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "ValidationError";
    this.code = "VALIDATION_ERROR";
    this.status = 422;
  }
}

export { readJsonBody } from "@/modules/auth/auth.validation.js";
export { validateUuidParam } from "@/modules/categories/catalog.validation.js";

const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
const MAX_NOTES_LENGTH = 1000;

function requireObject(value, message = "Request body must be a JSON object.") {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ValidationError(message);
  }

  return value;
}

function requireTimestamp(value, field) {
  if (typeof value !== "string" || !ISO_TIMESTAMP_PATTERN.test(value.trim())) {
    throw new ValidationError(`${field} must be an ISO timestamp with a timezone.`);
  }

  const parsed = new Date(value.trim());

  if (Number.isNaN(parsed.getTime())) {
    throw new ValidationError(`${field} must be an ISO timestamp with a timezone.`);
  }

  return parsed;
}

function requireTimezone(value) {
  if (typeof value !== "string") {
    throw new ValidationError("Timezone is required.");
  }

  const timezone = value.trim();

  if (timezone.length === 0 || timezone.length > 64) {
    throw new ValidationError("Timezone must be between 1 and 64 characters.");
  }

  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
  } catch {
    throw new ValidationError("Timezone must be a valid IANA timezone.");
  }

  return timezone;
}

function optionalNotes(value) {
  if (value === undefined || value === null) return null;

  if (typeof value !== "string") {
    throw new ValidationError("Notes must be a string.");
  }

  const notes = value.trim();

  if (notes.length > MAX_NOTES_LENGTH) {
    throw new ValidationError(
      `Notes must be at most ${MAX_NOTES_LENGTH} characters.`,
    );
  }

  return notes || null;
}

export function validateBookingCreate(body) {
  const input = requireObject(body);
  const scheduledStart = requireTimestamp(input.scheduledStart, "Scheduled start");
  const scheduledEnd = requireTimestamp(input.scheduledEnd, "Scheduled end");

  if (scheduledEnd <= scheduledStart) {
    throw new ValidationError("Scheduled end must be after scheduled start.");
  }

  return {
    scheduledStart,
    scheduledEnd,
    timezone: requireTimezone(input.timezone),
    notes: optionalNotes(input.notes),
  };
}
