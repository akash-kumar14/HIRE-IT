export const MAX_REVIEW_TEXT_LENGTH = 500;

function optionalText(value, field, maxLength = MAX_REVIEW_TEXT_LENGTH) {
  if (value === undefined || value === null || value === "") return null;

  if (typeof value !== "string" || value.trim().length > maxLength) {
    throw new Error(`${field} must be at most ${maxLength} characters.`);
  }

  return value.trim() || null;
}

function requiredText(value, field, maxLength = MAX_REVIEW_TEXT_LENGTH) {
  const normalized = optionalText(value, field, maxLength);

  if (!normalized) {
    throw new Error(`${field} is required.`);
  }

  return normalized;
}

export function buildApprovePayload({ note } = {}) {
  return { note: optionalText(note, "Note") };
}

export function buildRejectPayload({ reason } = {}) {
  return { reason: requiredText(reason, "Reason") };
}
