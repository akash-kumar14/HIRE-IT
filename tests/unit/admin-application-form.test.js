import { describe, expect, it } from "vitest";
import {
  MAX_REVIEW_TEXT_LENGTH,
  buildApprovePayload,
  buildRejectPayload,
} from "@/lib/ui/admin-application-form.js";

describe("buildApprovePayload", () => {
  it("trims the optional note", () => {
    expect(buildApprovePayload({ note: "  Documents checked  " })).toEqual({
      note: "Documents checked",
    });
  });

  it("treats a blank note as null", () => {
    expect(buildApprovePayload({})).toEqual({ note: null });
    expect(buildApprovePayload({ note: "   " })).toEqual({ note: null });
  });

  it("rejects an overlong note", () => {
    expect(() =>
      buildApprovePayload({ note: "a".repeat(MAX_REVIEW_TEXT_LENGTH + 1) }),
    ).toThrow(
      `Note must be at most ${MAX_REVIEW_TEXT_LENGTH} characters.`,
    );
  });
});

describe("buildRejectPayload", () => {
  it("trims and returns the reason", () => {
    expect(buildRejectPayload({ reason: "  Verification missing  " })).toEqual({
      reason: "Verification missing",
    });
  });

  it("requires a non-empty reason", () => {
    expect(() => buildRejectPayload({})).toThrow("Reason is required.");
    expect(() => buildRejectPayload({ reason: "   " })).toThrow(
      "Reason is required.",
    );
  });

  it("rejects an overlong reason", () => {
    expect(() =>
      buildRejectPayload({ reason: "a".repeat(MAX_REVIEW_TEXT_LENGTH + 1) }),
    ).toThrow(
      `Reason must be at most ${MAX_REVIEW_TEXT_LENGTH} characters.`,
    );
  });
});
