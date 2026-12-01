import { getAiAdapter } from "@/infrastructure/ai/index.js";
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
