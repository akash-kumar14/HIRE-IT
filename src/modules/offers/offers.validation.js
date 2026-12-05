import { ValidationError } from "@/modules/tasks/task-drafts.validation.js";

export { ValidationError };
export { readJsonBody } from "@/modules/auth/auth.validation.js";
export {
  parsePagination,
  validateUuidParam,
} from "@/modules/categories/catalog.validation.js";

const OFFER_CURRENCIES = ["INR"];
const MAX_AMOUNT_MINOR_UNITS = 2_000_000_000;
const MAX_MESSAGE_LENGTH = 2000;
const MAX_TERMS_JSON_LENGTH = 5000;
const MAX_IDEMPOTENCY_KEY_LENGTH = 255;

export class IdempotencyKeyRequiredError extends Error {
  constructor(message = "The Idempotency-Key header is required.") {
    super(message);
    this.name = "IdempotencyKeyRequiredError";
    this.code = "IDEMPOTENCY_KEY_REQUIRED";
    this.status = 400;
  }
}

export function requireIdempotencyKey(request) {
  const raw = request?.headers?.get?.("idempotency-key");

  if (typeof raw !== "string" || raw.trim().length === 0) {
    throw new IdempotencyKeyRequiredError();
  }

  const key = raw.trim();

  if (key.length > MAX_IDEMPOTENCY_KEY_LENGTH) {
    throw new IdempotencyKeyRequiredError(
      `The Idempotency-Key header must be at most ${MAX_IDEMPOTENCY_KEY_LENGTH} characters.`,
    );
  }

  return key;
}

function requireObject(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ValidationError("Request body must be a JSON object.");
  }

  return body;
}

function requiredInteger(value, field, { min = 1, max = MAX_AMOUNT_MINOR_UNITS } = {}) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new ValidationError(
      `${field} must be an integer between ${min} and ${max}.`,
    );
  }

  return value;
}

function optionalCurrency(value) {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== "string" || !OFFER_CURRENCIES.includes(value)) {
    throw new ValidationError(
      `Currency must be one of: ${OFFER_CURRENCIES.join(", ")}.`,
    );
  }

  return value;
}

function optionalMessage(value, field) {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return null;
  }

  if (typeof value !== "string") {
    throw new ValidationError(`${field} must be a string.`);
  }

  const normalized = value.trim();

  if (normalized.length === 0) {
    return null;
  }

  if (normalized.length > MAX_MESSAGE_LENGTH) {
    throw new ValidationError(
      `${field} must be at most ${MAX_MESSAGE_LENGTH} characters.`,
    );
  }

  return normalized;
}

function optionalValidUntil(value) {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return null;
  }

  if (typeof value !== "string") {
    throw new ValidationError("Valid until must be an ISO date-time string.");
  }

  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    throw new ValidationError("Valid until must be a valid ISO date-time.");
  }

  return parsed;
}

function optionalTerms(value) {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return {};
  }

  if (typeof value !== "object" || Array.isArray(value)) {
    throw new ValidationError("Terms must be a JSON object.");
  }

  if (JSON.stringify(value).length > MAX_TERMS_JSON_LENGTH) {
    throw new ValidationError(
      `Terms must be at most ${MAX_TERMS_JSON_LENGTH} characters when serialized.`,
    );
  }

  return value;
}

export function validateOfferCreate(body) {
  const input = requireObject(body);
  const offer = {
    amountMinorUnits: requiredInteger(
      input.amountMinorUnits,
      "Amount minor units",
    ),
    currency: optionalCurrency(input.currency) ?? "INR",
    message: optionalMessage(input.message, "Message") ?? null,
    validUntil: optionalValidUntil(input.validUntil) ?? null,
    terms: optionalTerms(input.terms) ?? {},
  };

  return offer;
}

export function validateOfferUpdate(body) {
  const input = requireObject(body);
  const update = {};

  if (input.amountMinorUnits !== undefined) {
    update.amountMinorUnits = requiredInteger(
      input.amountMinorUnits,
      "Amount minor units",
    );
  }

  const currency = optionalCurrency(input.currency);
  if (currency !== undefined) {
    update.currency = currency;
  }

  const message = optionalMessage(input.message, "Message");
  if (message !== undefined) update.message = message;

  const validUntil = optionalValidUntil(input.validUntil);
  if (validUntil !== undefined) update.validUntil = validUntil;

  const terms = optionalTerms(input.terms);
  if (terms !== undefined) update.terms = terms;

  if (Object.keys(update).length === 0) {
    throw new ValidationError("At least one editable field must be provided.");
  }

  return update;
}
