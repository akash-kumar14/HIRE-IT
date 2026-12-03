import { getAiAdapter, AiInvalidResponseError } from "@/infrastructure/ai/index.js";
import { getDb } from "@/lib/db/client.js";
import { AuthenticationError } from "@/modules/auth/authorization.js";
import {
  AI_OPERATION,
  classifyAiOutcome,
  enforceAiTokenBudget,
  enforceAiUsageLimits,
  recordAiUsage,
} from "./ai-usage.service.js";
import {
  TASK_INTERPRETATION_SCHEMA,
  TASK_INTERPRETATION_SYSTEM_PROMPT,
  buildTaskInterpretationCorrectionPrompt,
  buildTaskInterpretationPrompt,
  normalizeInterpretation,
} from "./task-interpretation.js";

const INTERPRET_TIMEOUT_MS = 15000;
const MAX_CORRECTION_ATTEMPTS = 1;
const MANUAL_FALLBACK_REASON =
  "AI output could not be validated after a correction attempt.";

function tokenValue(value) {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

function sumUsage(attempts) {
  return attempts.reduce(
    (totals, attempt) => {
      const usage = attempt.usage;

      if (!usage) {
        return totals;
      }

      return {
        inputTokens: totals.inputTokens + tokenValue(usage.inputTokens),
        outputTokens: totals.outputTokens + tokenValue(usage.outputTokens),
        totalTokens: totals.totalTokens + tokenValue(usage.totalTokens),
      };
    },
    { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
  );
}

function attachAttempts(error, attempts) {
  if (error && typeof error === "object") {
    error.attempts = attempts;
  }

  return error;
}

export async function interpretTask(input, { aiAdapter } = {}) {
  const adapter = aiAdapter ?? getAiAdapter();
  const result = await adapter.generateStructured({
    systemPrompt: TASK_INTERPRETATION_SYSTEM_PROMPT,
    prompt: buildTaskInterpretationPrompt(input.description),
    schema: TASK_INTERPRETATION_SCHEMA,
    timeoutMs: INTERPRET_TIMEOUT_MS,
  });

  return {
    interpretation: normalizeInterpretation(result.data),
    provider: result.provider,
    model: result.model,
    usage: result.usage,
  };
}

export async function interpretTaskWithCorrection(
  input,
  {
    aiAdapter,
    maxCorrections = MAX_CORRECTION_ATTEMPTS,
    beforeCorrection,
  } = {},
) {
  const adapter = aiAdapter ?? getAiAdapter();
  const attempts = [];
  let prompt = buildTaskInterpretationPrompt(input.description);
  let provider = adapter.provider ?? null;
  let model = adapter.model ?? null;

  for (let attempt = 1; attempt <= maxCorrections + 1; attempt += 1) {
    let result;

    try {
      result = await adapter.generateStructured({
        systemPrompt: TASK_INTERPRETATION_SYSTEM_PROMPT,
        prompt,
        schema: TASK_INTERPRETATION_SCHEMA,
        timeoutMs: INTERPRET_TIMEOUT_MS,
      });
    } catch (error) {
      const correctable = error instanceof AiInvalidResponseError;

      attempts.push({
        attempt,
        outcome: correctable ? "validation_failed" : "error",
        usage: null,
      });

      if (!correctable) {
        throw attachAttempts(error, attempts);
      }

      if (attempt > maxCorrections) {
        return {
          interpretation: null,
          fallback: "manual",
          reason: MANUAL_FALLBACK_REASON,
          provider,
          model,
          usage: sumUsage(attempts),
          attempts,
          correctionAttempted: maxCorrections > 0,
        };
      }

      const correctionPrompt = buildTaskInterpretationCorrectionPrompt(
        input.description,
        error.message,
      );

      try {
        await beforeCorrection?.({ attempt, error, prompt: correctionPrompt });
      } catch (limitError) {
        throw attachAttempts(limitError, attempts);
      }

      prompt = correctionPrompt;
      continue;
    }

    provider = result.provider ?? provider;
    model = result.model ?? model;
    attempts.push({ attempt, outcome: "success", usage: result.usage ?? null });

    return {
      interpretation: normalizeInterpretation(result.data),
      fallback: null,
      provider,
      model,
      usage: sumUsage(attempts),
      attempts,
      correctionAttempted: attempt > 1,
    };
  }
}

export async function interpretTaskWithUsage(user, input, options = {}) {
  if (!user?.id) {
    throw new AuthenticationError();
  }

  const adapter = options.aiAdapter ?? getAiAdapter();
  const database = options.database ?? getDb();
  const now = options.now ?? new Date();
  const systemPrompt = TASK_INTERPRETATION_SYSTEM_PROMPT;
  const prompt = buildTaskInterpretationPrompt(input.description);
  const metadata = {
    requestId: options.requestId ?? null,
    operation: AI_OPERATION,
  };
  let reservation = null;

  try {
    reservation = await enforceAiUsageLimits({
      userId: user.id,
      systemPrompt,
      prompt,
      database,
      rateLimiter: options.rateLimiter,
      now,
      limits: options.limits,
    });

    const result = await interpretTaskWithCorrection(input, {
      aiAdapter: adapter,
      maxCorrections: options.maxCorrections,
      beforeCorrection: async ({ prompt: correctionPrompt }) => {
        await enforceAiTokenBudget({
          userId: user.id,
          systemPrompt,
          prompt: correctionPrompt,
          database,
          rateLimiter: options.rateLimiter,
          now,
          limits: options.limits,
        });
      },
    });

    await recordAiUsage({
      userId: user.id,
      operation: AI_OPERATION,
      model: result.model,
      promptTokens: result.usage?.inputTokens ?? 0,
      completionTokens: result.usage?.outputTokens ?? 0,
      totalTokens: result.usage?.totalTokens ?? 0,
      outcome: result.fallback ? "fallback" : "success",
      latencyMs: Date.now() - now.getTime(),
      metadata: {
        ...metadata,
        estimatedTokens: reservation.estimatedTokens,
        attempts: result.attempts.length,
        correctionAttempted: result.correctionAttempted,
      },
      database,
      now,
    });

    return result;
  } catch (error) {
    const attempts = Array.isArray(error?.attempts) ? error.attempts : [];
    const usage = sumUsage(attempts);

    await recordAiUsage({
      userId: user.id,
      operation: AI_OPERATION,
      model: adapter.model ?? "unknown",
      promptTokens: usage.inputTokens,
      completionTokens: usage.outputTokens,
      totalTokens: usage.totalTokens,
      outcome: classifyAiOutcome(error),
      latencyMs: Date.now() - now.getTime(),
      error,
      metadata: {
        ...metadata,
        estimatedTokens: reservation?.estimatedTokens ?? null,
        attempts: attempts.length,
        ...(error?.limitType ? { limitType: error.limitType } : {}),
      },
      database,
      now,
    });

    throw error;
  }
}
