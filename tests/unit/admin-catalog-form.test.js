import { describe, expect, it } from "vitest";
import {
  MAX_DESCRIPTION_LENGTH,
  MAX_NAME_LENGTH,
  buildCategoryPayload,
  buildSkillPayload,
  buildVerificationRequirementPayload,
} from "@/lib/ui/admin-catalog-form.js";

const categoryId = "11111111-1111-1111-1111-111111111111";

describe("buildCategoryPayload", () => {
  it("normalizes fields and applies create defaults", () => {
    expect(
      buildCategoryPayload({
        name: "  Home Repair  ",
        slug: "  Home-Repair ",
        description: "  ",
        sortOrder: " 4 ",
        isActive: true,
      }),
    ).toEqual({
      name: "Home Repair",
      slug: "home-repair",
      description: null,
      sortOrder: 4,
      isActive: true,
    });
  });

  it("uses zero sort order when the field is blank", () => {
    expect(buildCategoryPayload({ name: "Plumbing", slug: "plumbing" })).toMatchObject({
      sortOrder: 0,
      isActive: true,
    });
  });

  it("rejects blank names and malformed slugs", () => {
    expect(() => buildCategoryPayload({ name: "  ", slug: "plumbing" })).toThrow(
      `Name must be between 1 and ${MAX_NAME_LENGTH} characters.`,
    );
    expect(() => buildCategoryPayload({ name: "Plumbing", slug: "Bad Slug" })).toThrow(
      "Slug must contain lowercase letters, numbers, and hyphens.",
    );
  });

  it("rejects overlong descriptions and out-of-range sort orders", () => {
    expect(() =>
      buildCategoryPayload({
        name: "Plumbing",
        slug: "plumbing",
        description: "a".repeat(MAX_DESCRIPTION_LENGTH + 1),
      }),
    ).toThrow(`Description must be at most ${MAX_DESCRIPTION_LENGTH} characters.`);

    expect(() =>
      buildCategoryPayload({ name: "Plumbing", slug: "plumbing", sortOrder: "10001" }),
    ).toThrow("Sort order must be an integer between 0 and 10000.");
  });
});

describe("buildSkillPayload", () => {
  it("builds a payload tied to an active category", () => {
    expect(
      buildSkillPayload({
        categoryId,
        name: " Pipe Fitting ",
        slug: "Pipe-Fitting",
        description: "  Emergency repairs  ",
      }),
    ).toEqual({
      categoryId,
      name: "Pipe Fitting",
      slug: "pipe-fitting",
      description: "Emergency repairs",
      isActive: true,
    });
  });

  it("rejects a missing or invalid category ID", () => {
    expect(() => buildSkillPayload({ name: "Pipe Fitting", slug: "pipe-fitting" })).toThrow(
      "A valid category is required.",
    );
    expect(() =>
      buildSkillPayload({ categoryId: "not-a-uuid", name: "Pipe Fitting", slug: "pipe-fitting" }),
    ).toThrow("A valid category is required.");
  });
});

describe("buildVerificationRequirementPayload", () => {
  it("parses validity months and applies create defaults", () => {
    expect(
      buildVerificationRequirementPayload({
        categoryId,
        name: "  Electrician license  ",
        description: "  ",
        documentType: "  License  ",
        validityMonths: " 24 ",
      }),
    ).toEqual({
      categoryId,
      name: "Electrician license",
      description: null,
      documentType: "License",
      isRequired: true,
      validityMonths: 24,
    });
  });

  it("sends null validity months when blank and allows optional requirements", () => {
    expect(
      buildVerificationRequirementPayload({
        categoryId,
        name: "ID proof",
        validityMonths: "",
        isRequired: false,
      }),
    ).toMatchObject({ validityMonths: null, isRequired: false });
  });

  it("rejects invalid validity months and overlong document types", () => {
    expect(() =>
      buildVerificationRequirementPayload({
        categoryId,
        name: "ID proof",
        validityMonths: "0",
      }),
    ).toThrow("Validity months must be an integer between 1 and 600.");

    expect(() =>
      buildVerificationRequirementPayload({
        categoryId,
        name: "ID proof",
        documentType: "a".repeat(121),
      }),
    ).toThrow("Document type must be at most 120 characters.");
  });
});
