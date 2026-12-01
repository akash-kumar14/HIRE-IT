export const TASK_STATES = Object.freeze([
  "draft",
  "published",
  "matching",
  "offers_received",
  "assigned",
  "in_progress",
  "completed",
  "disputed",
  "cancelled",
]);

export const TASK_TRANSITIONS = Object.freeze({
  draft: Object.freeze(["published", "cancelled"]),
  published: Object.freeze(["matching", "cancelled"]),
  matching: Object.freeze(["offers_received", "cancelled"]),
  offers_received: Object.freeze(["assigned", "cancelled"]),
  assigned: Object.freeze(["in_progress", "cancelled"]),
  in_progress: Object.freeze(["completed", "disputed"]),
  disputed: Object.freeze(["completed", "cancelled"]),
  completed: Object.freeze([]),
  cancelled: Object.freeze([]),
});

export class TaskStateTransitionError extends Error {
  constructor(from, to) {
    super(`Cannot transition a task from ${from} to ${to}.`);
    this.name = "TaskStateTransitionError";
    this.code = "INVALID_STATE_TRANSITION";
    this.status = 409;
  }
}

export class CustomerApprovalRequiredError extends Error {
  constructor() {
    super("Customer approval is required before publication.");
    this.name = "CustomerApprovalRequiredError";
    this.code = "CUSTOMER_APPROVAL_REQUIRED";
    this.status = 409;
  }
}

export function canTransitionTask(from, to) {
  return Boolean(TASK_TRANSITIONS[from]?.includes(to));
}

export function assertTaskTransition(from, to) {
  if (!canTransitionTask(from, to)) {
    throw new TaskStateTransitionError(from, to);
  }
}

export function assertCustomerApproval(input) {
  if (input?.approved !== true) {
    throw new CustomerApprovalRequiredError();
  }
}
