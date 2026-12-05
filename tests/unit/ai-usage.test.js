import { describe, expect, it, vi } from "vitest";
import { RateLimitError } from "@/lib/api/rate-limit.js";
import {
  AiInvalidResponseError,
  AiTimeoutError,
  AiUnavailableError,
} from "@/infrastructure/ai/errors.js";
import {
  AI_OPERATION,
  AI_USAGE_LIMITS,
  AiUsageLimitError,
  classifyAiOutcome,
  enforceAiUsageLimits,
  estimateTokenReservation,
} from "@/modules/tasks/ai-usage.service.js";

const LIMITS = {
  requests: { max: 1, windowMs: 60_000 },
  tokens: { max: 10, windowMs: 60_000 },
  estimatedOutputTokens: 2,
};

function allow() {
  return { allowed: true, remaining: 5, retryAfterSeconds: 60 };
}

describe("AI usage limits", () => {
  it("reserves tokens for both the prompt and expected output", () => {
    expect(
      estimateTokenReservation({
        systemPrompt: "system",
        prompt: "prompt",
        outputTokens: 2,
      }),
    ).toBe(6);
    expect(estimateTokenReservation({ outputTokens: 2 })).toBe(2);
  });

  it("defines positive request and token budgets", () => {
    expect(AI_USAGE_LIMITS.requests.max).toBeGreaterThan(0);
    expect(AI_USAGE_LIMITS.requests.windowMs).toBeGreaterThan(0);
    expect(AI_USAGE_LIMITS.tokens.max).toBeGreaterThan(0);
    expect(AI_USAGE_LIMITS.tokens.windowMs).toBeGreaterThan(0);
    expect(AI_OPERATION).toBe("task_interpret");
  });

  it("consumes separate request and token counters for one user", async () => {
    const rateLimiter = vi.fn(async () => allow());
    const result = await enforceAiUsageLimits({
      userId: "user-1",
      systemPrompt: "system",
      prompt: "prompt",
      rateLimiter,
      database: {},
      limits: LIMITS,
      now: new Date("2026-12-01T10:00:00.000Z"),
    });

    expect(result.estimatedTokens).toBe(6);
    expect(rateLimiter).toHaveBeenCalledTimes(2);
    expect(rateLimiter.mock.calls[0][0]).toMatchObject({
      scope: "ai:task_interpret:requests",
      subject: "user-1",
      max: 1,
      windowMs: 60_000,
    });
    expect(rateLimiter.mock.calls[1][0]).toMatchObject({
      scope: "ai:task_interpret:tokens",
      subject: "user-1",
      max: 10,
      windowMs: 60_000,
      increment: 6,
    });
  });

  it("blocks before the AI call when the request budget is exhausted", async () => {
    const rateLimiter = vi.fn(async () => ({
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 30,
    }));

    await expect(
      enforceAiUsageLimits({
        userId: "user-1",
        rateLimiter,
        database: {},
        limits: LIMITS,
      }),
    ).rejects.toMatchObject({
      name: "AiUsageLimitError",
      code: "RATE_LIMIT_EXCEEDED",
      limitType: "requests",
      retryAfterSeconds: 30,
    });
    expect(rateLimiter).toHaveBeenCalledTimes(1);
  });

  it("blocks before the AI call when the token budget is exhausted", async () => {
    const rateLimiter = vi
      .fn()
      .mockResolvedValueOnce(allow())
      .mockResolvedValueOnce({
        allowed: false,
        remaining: 0,
        retryAfterSeconds: 120,
      });

    await expect(
      enforceAiUsageLimits({
        userId: "user-1",
        systemPrompt: "system",
        prompt: "prompt",
        rateLimiter,
        database: {},
        limits: LIMITS,
      }),
    ).rejects.toMatchObject({
      code: "RATE_LIMIT_EXCEEDED",
      limitType: "tokens",
      retryAfterSeconds: 120,
    });
    expect(rateLimiter).toHaveBeenCalledTimes(2);
  });

  it("maps AI failures to ledger outcomes without exposing details", () => {
    expect(classifyAiOutcome(new RateLimitError(5))).toBe("rate_limited");
    expect(classifyAiOutcome(new AiInvalidResponseError())).toBe(
      "validation_failed",
    );
    expect(classifyAiOutcome(new AiTimeoutError())).toBe("error");
    expect(classifyAiOutcome(new AiUnavailableError())).toBe("error");
    expect(new AiUsageLimitError("tokens", 9).message).not.toContain("9");
  });
});
