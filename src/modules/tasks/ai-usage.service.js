import { consumeRateLimit, RateLimitError } from "@/lib/api/rate-limit.js";
import { getDb } from "@/lib/db/client.js";
import { aiUsageRecords } from "@/lib/db/schema/jobs.js";
import {
  AiInvalidResponseError,
  AiTimeoutError,
  AiUnavailableError,
} from "@/infrastructure/ai/errors.js";

export const AI_OPERATION = "task_interpret";

export const AI_USAGE_LIMITS = Object.freeze({
  requests: { max: 20, windowMs: 15 * 60 * 1000 },
  tokens: { max: 100000, windowMs: 24 * 60 * 60 * 1000 },
  estimatedOutputTokens: 1000,
});

export class AiUsageLimitError extends RateLimitError {
  constructor(limitType, retryAfterSeconds) {
    super(retryAfterSeconds);
    this.name = "AiUsageLimitError";
    this.limitType = limitType;
  }
}

export function estimateTokenReservation({
  systemPrompt = "",
  prompt = "",
  outputTokens = AI_USAGE_LIMITS.estimatedOutputTokens,
} = {}) {
  return Math.max(1, Math.ceil((systemPrompt.length + prompt.length) / 3) + outputTokens);
}

export function classifyAiOutcome(error) {
  if (error instanceof RateLimitError) return "rate_limited";
  if (error instanceof AiInvalidResponseError) return "validation_failed";
  if (error instanceof AiTimeoutError || error instanceof AiUnavailableError) {
    return "error";
  }
  return "error";
}

function tokenCount(value) {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

async function consumeRequestBudget({ userId, database, rateLimiter, now, limits }) {
  return rateLimiter({
    scope: `ai:${AI_OPERATION}:requests`,
    subject: userId,
    max: limits.requests.max,
    windowMs: limits.requests.windowMs,
    database,
    now,
  });
}

async function consumeTokenBudget({
  userId,
  systemPrompt,
  prompt,
  database,
  rateLimiter,
  now,
  limits,
}) {
  const estimatedTokens = estimateTokenReservation({
    systemPrompt,
    prompt,
    outputTokens: limits.estimatedOutputTokens,
  });
  const tokenLimit = await rateLimiter({
    scope: `ai:${AI_OPERATION}:tokens`,
    subject: userId,
    max: limits.tokens.max,
    windowMs: limits.tokens.windowMs,
    increment: estimatedTokens,
    database,
    now,
  });

  return { estimatedTokens, tokenLimit };
}

export async function enforceAiUsageLimits({
  userId,
  systemPrompt = "",
  prompt = "",
  database,
  rateLimiter = consumeRateLimit,
  now = new Date(),
  limits = AI_USAGE_LIMITS,
}) {
  const db = database ?? getDb();
  const requestLimit = await consumeRequestBudget({
    userId,
    database: db,
    rateLimiter,
    now,
    limits,
  });

  if (!requestLimit.allowed) {
    throw new AiUsageLimitError("requests", requestLimit.retryAfterSeconds);
  }

  const { estimatedTokens, tokenLimit } = await consumeTokenBudget({
    userId,
    systemPrompt,
    prompt,
    database: db,
    rateLimiter,
    now,
    limits,
  });

  if (!tokenLimit.allowed) {
    throw new AiUsageLimitError("tokens", tokenLimit.retryAfterSeconds);
  }

  return { estimatedTokens, requestLimit, tokenLimit };
}

export async function enforceAiTokenBudget({
  userId,
  systemPrompt = "",
  prompt = "",
  database,
  rateLimiter = consumeRateLimit,
  now = new Date(),
  limits = AI_USAGE_LIMITS,
}) {
  const db = database ?? getDb();
  const { estimatedTokens, tokenLimit } = await consumeTokenBudget({
    userId,
    systemPrompt,
    prompt,
    database: db,
    rateLimiter,
    now,
    limits,
  });

  if (!tokenLimit.allowed) {
    throw new AiUsageLimitError("tokens", tokenLimit.retryAfterSeconds);
  }

  return { estimatedTokens, tokenLimit };
}

export async function recordAiUsage({
  userId,
  taskId = null,
  operation = AI_OPERATION,
  model,
  promptTokens = 0,
  completionTokens = 0,
  totalTokens = 0,
  outcome,
  latencyMs = null,
  error = null,
  metadata = {},
  database,
  now = new Date(),
}) {
  const db = database ?? getDb();
  const [record] = await db
    .insert(aiUsageRecords)
    .values({
      userId,
      taskId,
      operation,
      model: model ?? "unknown",
      promptTokens: tokenCount(promptTokens),
      completionTokens: tokenCount(completionTokens),
      totalTokens: tokenCount(totalTokens),
      outcome,
      latencyMs: Number.isFinite(latencyMs) && latencyMs >= 0 ? Math.floor(latencyMs) : null,
      error: error ? String(error.message ?? error).slice(0, 500) : null,
      metadata,
      createdAt: now,
    })
    .returning();

  return record;
}
