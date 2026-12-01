import { describe, expect, it } from "vitest";
import {
  assertCustomerApproval,
  assertTaskTransition,
  canTransitionTask,
  CustomerApprovalRequiredError,
  TASK_TRANSITIONS,
  TaskStateTransitionError,
} from "@/modules/tasks/task-state-machine.js";
import {
  validateTaskCancel,
  validateTaskPublish,
  ValidationError,
} from "@/modules/tasks/task-transitions.validation.js";

function captureError(fn) {
  try {
    fn();
  } catch (error) {
    return error;
  }

  throw new Error("Expected an error to be thrown.");
}

describe("task state machine", () => {
  it("allows only canonical transitions", () => {
    expect(canTransitionTask("draft", "published")).toBe(true);
    expect(canTransitionTask("published", "matching")).toBe(true);
    expect(canTransitionTask("matching", "offers_received")).toBe(true);
    expect(canTransitionTask("offers_received", "assigned")).toBe(true);
    expect(canTransitionTask("assigned", "in_progress")).toBe(true);
    expect(canTransitionTask("in_progress", "completed")).toBe(true);
    expect(canTransitionTask("in_progress", "disputed")).toBe(true);
    expect(canTransitionTask("disputed", "cancelled")).toBe(true);
    expect(canTransitionTask("in_progress", "cancelled")).toBe(false);
    expect(canTransitionTask("completed", "disputed")).toBe(false);
    expect(canTransitionTask("cancelled", "published")).toBe(false);
  });

  it("exposes terminal states without outgoing transitions", () => {
    expect(TASK_TRANSITIONS.completed).toEqual([]);
    expect(TASK_TRANSITIONS.cancelled).toEqual([]);
  });

  it("reports invalid transitions as HTTP 409 conflicts", () => {
    const error = captureError(() =>
      assertTaskTransition("completed", "published"),
    );

    expect(error).toBeInstanceOf(TaskStateTransitionError);
    expect(error.code).toBe("INVALID_STATE_TRANSITION");
    expect(error.status).toBe(409);
  });

  it("requires explicit customer approval for publication", () => {
    expect(() => assertCustomerApproval({ approved: true })).not.toThrow();

    for (const input of [undefined, {}, { approved: false }, { approved: "yes" }]) {
      const error = captureError(() => assertCustomerApproval(input));
      expect(error).toBeInstanceOf(CustomerApprovalRequiredError);
      expect(error.code).toBe("CUSTOMER_APPROVAL_REQUIRED");
      expect(error.status).toBe(409);
    }
  });
});

describe("validateTaskPublish", () => {
  it("accepts an explicit approval", () => {
    expect(validateTaskPublish({ approved: true })).toEqual({ approved: true });
  });

  it("rejects missing approval and direct status writes", () => {
    expect(() => validateTaskPublish({})).toThrow(CustomerApprovalRequiredError);
    expect(() => validateTaskPublish({ status: "published" })).toThrow(
      ValidationError,
    );
  });
});

describe("validateTaskCancel", () => {
  it("accepts an empty body and trims an optional reason", () => {
    expect(validateTaskCancel({})).toEqual({});
    expect(validateTaskCancel({ reason: "  Not needed  " })).toEqual({
      reason: "Not needed",
    });
  });

  it("rejects invalid reasons and unexpected fields", () => {
    expect(() => validateTaskCancel({ reason: 5 })).toThrow(ValidationError);
    expect(() =>
      validateTaskCancel({ reason: "x".repeat(501) }),
    ).toThrow(ValidationError);
    expect(() => validateTaskCancel({ status: "cancelled" })).toThrow(
      ValidationError,
    );
  });
});
