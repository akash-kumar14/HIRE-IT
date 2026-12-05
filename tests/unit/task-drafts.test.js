import { describe, expect, it } from "vitest";
import { toCustomerTask } from "@/modules/tasks/task-drafts.service.js";
import {
  ValidationError,
  validateTaskCreate,
  validateTaskStatusFilter,
  validateTaskUpdate,
} from "@/modules/tasks/task-drafts.validation.js";

const CATEGORY_ID = "5e9c4b17-5a2d-4f68-8b10-7c6d9e2a4f33";
const SKILL_ID = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";

describe("validateTaskCreate", () => {
  it("applies defaults and trims the original description", () => {
    expect(
      validateTaskCreate({
        originalDescription: "  My sink is leaking  ",
        budgetMinorUnits: 50000,
      }),
    ).toEqual({
      originalDescription: "My sink is leaking",
      budgetMinorUnits: 50000,
      mode: "on_site",
      currency: "INR",
      budgetNegotiable: false,
    });
  });

  it("keeps the original and interpreted descriptions separate", () => {
    const task = validateTaskCreate({
      originalDescription: "Nal se paani tapak raha hai",
      interpretedDescription: "A leaking tap requires plumbing repair.",
      title: "Leaking tap",
      categoryId: CATEGORY_ID,
      primarySkillId: SKILL_ID,
      mode: "remote",
      budgetMinorUnits: 0,
      currency: "INR",
      budgetNegotiable: true,
    });

    expect(task.originalDescription).toBe("Nal se paani tapak raha hai");
    expect(task.interpretedDescription).toBe(
      "A leaking tap requires plumbing repair.",
    );
    expect(task.mode).toBe("remote");
  });

  it("rejects a missing description, bad budget, mode, currency, or UUID", () => {
    expect(() => validateTaskCreate({ budgetMinorUnits: 100 })).toThrow(
      ValidationError,
    );
    expect(() =>
      validateTaskCreate({ originalDescription: "x", budgetMinorUnits: -1 }),
    ).toThrow(ValidationError);
    expect(() =>
      validateTaskCreate({
        originalDescription: "x",
        budgetMinorUnits: 1,
        mode: "hybrid",
      }),
    ).toThrow(ValidationError);
    expect(() =>
      validateTaskCreate({
        originalDescription: "x",
        budgetMinorUnits: 1,
        currency: "USD",
      }),
    ).toThrow(ValidationError);
    expect(() =>
      validateTaskCreate({
        originalDescription: "x",
        budgetMinorUnits: 1,
        categoryId: "not-a-uuid",
      }),
    ).toThrow(ValidationError);
  });
});

describe("validateTaskUpdate", () => {
  it("returns only the provided fields", () => {
    expect(validateTaskUpdate({ title: "New title" })).toEqual({
      title: "New title",
    });
  });

  it("allows clearing nullable fields", () => {
    expect(
      validateTaskUpdate({
        title: null,
        interpretedDescription: null,
        categoryId: null,
        primarySkillId: null,
      }),
    ).toEqual({
      title: null,
      interpretedDescription: null,
      categoryId: null,
      primarySkillId: null,
    });
  });

  it("rejects an empty update or invalid values", () => {
    expect(() => validateTaskUpdate({})).toThrow(ValidationError);
    expect(() => validateTaskUpdate({ status: "published" })).toThrow(
      ValidationError,
    );
    expect(() => validateTaskUpdate({ mode: "hybrid" })).toThrow(ValidationError);
    expect(() => validateTaskUpdate({ budgetMinorUnits: 1.5 })).toThrow(
      ValidationError,
    );
  });
});

describe("validateTaskStatusFilter", () => {
  it("accepts known statuses and blanks", () => {
    expect(validateTaskStatusFilter("draft")).toBe("draft");
    expect(validateTaskStatusFilter(undefined)).toBeUndefined();
    expect(validateTaskStatusFilter("")).toBeUndefined();
  });

  it("rejects unknown statuses", () => {
    expect(() => validateTaskStatusFilter("archived")).toThrow(ValidationError);
  });
});

describe("toCustomerTask", () => {
  it("exposes owned task fields without internal metadata", () => {
    const task = toCustomerTask({
      id: "task-id",
      customerId: "customer-id",
      title: "Leaking tap",
      originalDescription: "Nal se paani tapak raha hai",
      interpretedDescription: "Leaking tap repair",
      categoryId: CATEGORY_ID,
      primarySkillId: SKILL_ID,
      status: "draft",
      mode: "on_site",
      budgetMinorUnits: 50000,
      currency: "INR",
      budgetNegotiable: false,
      scheduledStart: null,
      scheduledEnd: null,
      timezone: null,
      metadata: { secret: true },
      publishedAt: null,
      completedAt: null,
      cancelledAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    expect(task.originalDescription).toBe("Nal se paani tapak raha hai");
    expect(task.interpretedDescription).toBe("Leaking tap repair");
    expect(task).not.toHaveProperty("metadata");
    expect(task).not.toHaveProperty("customerId");
  });
});
