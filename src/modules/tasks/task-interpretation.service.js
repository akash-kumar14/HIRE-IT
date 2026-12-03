import { getAiAdapter } from "@/infrastructure/ai/index.js";
import { getDb } from "@/lib/db/client.js";
import { AuthenticationError } from "@/modules/auth/authorization.js";
import {
  AI_OPERATION,
  classifyAiOutcome,
  enforceAiUsageLimits,
  recordAiUsage,
} from "./ai-usage.service.js";
import {
  TASK_INTERPRETATION_SCHEMA,
  TASK_INTERPRETATION_SYSTEM_PROMPT,
  buildTaskInterpretationPrompt,
  normalizeInterpretation,
} from "./task-interpretation.js";

const INTERPRET_TIMEOUT_MS = 15000;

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
  let result = null;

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

    result = await interpretTask(input, { aiAdapter: adapter });

    await recordAiUsage({
      userId: user.id,
      operation: AI_OPERATION,
      model: result.model,
      promptTokens: result.usage?.inputTokens ?? 0,
      completionTokens: result.usage?.outputTokens ?? 0,
      totalTokens: result.usage?.totalTokens ?? 0,
      outcome: "success",
      latencyMs: Date.now() - now.getTime(),
      metadata: { ...metadata, estimatedTokens: reservation.estimatedTokens },
      database,
      now,
    });

    return result;
  } catch (error) {
    if (!result) {
      await recordAiUsage({
        userId: user.id,
        operation: AI_OPERATION,
        model: adapter.model ?? "unknown",
        outcome: classifyAiOutcome(error),
        latencyMs: Date.now() - now.getTime(),
        error,
        metadata: {
          ...metadata,
          estimatedTokens: reservation?.estimatedTokens ?? null,
          ...(error?.limitType ? { limitType: error.limitType } : {}),
        },
        database,
        now,
      });
    }

    throw error;
  }
}
