const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const MAX_NAME_LENGTH = 120;
export const MAX_DESCRIPTION_LENGTH = 500;
export const MAX_DOCUMENT_TYPE_LENGTH = 120;
export const MAX_SLUG_LENGTH = 120;

function requiredText(value, field, maxLength = MAX_NAME_LENGTH) {
  const normalized = typeof value === "string" ? value.trim() : "";

  if (normalized.length === 0 || normalized.length > maxLength) {
    throw new Error(`${field} must be between 1 and ${maxLength} characters.`);
  }

  return normalized;
}

function optionalText(value, field, maxLength = MAX_DESCRIPTION_LENGTH) {
  if (value === undefined || value === null || value === "") return null;

  if (typeof value !== "string" || value.trim().length > maxLength) {
    throw new Error(`${field} must be at most ${maxLength} characters.`);
  }

  return value.trim() || null;
}

function requiredSlug(value) {
  const slug = requiredText(value, "Slug", MAX_SLUG_LENGTH).toLowerCase();

  if (!SLUG_PATTERN.test(slug)) {
    throw new Error("Slug must contain lowercase letters, numbers, and hyphens.");
  }

  return slug;
}

function requiredUuid(value, field) {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw new Error(`A valid ${field} is required.`);
  }

  return value;
}

function optionalInteger(value, field, min, max) {
  if (value === undefined || value === null || value === "") return null;

  const raw = typeof value === "string" ? value.trim() : value;

  if (typeof raw !== "string" || !/^\d+$/.test(raw)) {
    throw new Error(`${field} must be an integer between ${min} and ${max}.`);
  }

  const parsed = Number(raw);

  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${field} must be an integer between ${min} and ${max}.`);
  }

  return parsed;
}

export function buildCategoryPayload({
  name,
  slug,
  description,
  sortOrder,
  isActive,
} = {}) {
  return {
    name: requiredText(name, "Name"),
    slug: requiredSlug(slug),
    description: optionalText(description, "Description"),
    sortOrder: optionalInteger(sortOrder, "Sort order", 0, 10000) ?? 0,
    isActive: isActive !== false,
  };
}

export function buildSkillPayload({
  categoryId,
  name,
  slug,
  description,
  isActive,
} = {}) {
  return {
    categoryId: requiredUuid(categoryId, "category"),
    name: requiredText(name, "Name"),
    slug: requiredSlug(slug),
    description: optionalText(description, "Description"),
    isActive: isActive !== false,
  };
}

export function buildVerificationRequirementPayload({
  categoryId,
  name,
  description,
  documentType,
  isRequired,
  validityMonths,
} = {}) {
  return {
    categoryId: requiredUuid(categoryId, "category"),
    name: requiredText(name, "Name"),
    description: optionalText(description, "Description"),
    documentType: optionalText(documentType, "Document type", MAX_DOCUMENT_TYPE_LENGTH),
    isRequired: isRequired !== false,
    validityMonths: optionalInteger(validityMonths, "Validity months", 1, 600),
  };
}
